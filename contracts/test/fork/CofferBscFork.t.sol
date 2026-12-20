// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {EncryptedInput} from "@fhevm/forge/LibEncryptedInput.sol";
import {ebool, euint64, externalEuint64} from "encrypted-types/EncryptedTypes.sol";
import {IERC7984} from "../../src/IERC7984.sol";
import {CofferVault} from "../../src/CofferVault.sol";
import {CofferRFQ} from "../../src/CofferRFQ.sol";

interface IUSDCMock {
    function mint(address to, uint256 amount) external;
    function approve(address spender, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
}

interface ICUSDCMock is IERC7984 {
    function wrap(address to, uint256 amount) external;
    function underlying() external view returns (address);
}

/// @title CofferBscForkTest
/// @notice End-to-end fork tests against live BNB Smart Chain Testnet (chainId 97):
///         real USDCMock, real ERC-7984 cUSDCMock, and real Zama FHEVM protocol contracts.
contract CofferBscForkTest is TestFhevm {
    address internal constant REAL_USDC = 0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC;
    address internal constant REAL_CUSDC = 0xbD875FBC6048461f703691793049Da082CeF9e78;
    uint256 internal constant DEFAULT_FORK_BLOCK = 149_601_350;
    uint64 internal constant USDC = 1_000_000;

    IUSDCMock internal usdc;
    ICUSDCMock internal cusdc;
    CofferVault internal vault;
    CofferRFQ internal rfq;

    address internal owner;
    uint256 internal ownerKey;
    address internal agent;
    uint256 internal agentKey;
    address internal vendor;
    uint256 internal vendorKey;
    address internal auditor;
    uint256 internal auditorKey;

    function setUp() public override {
        super.setUp();
        uint256 forkBlock = vm.envOr("BSC_TESTNET_FORK_BLOCK", DEFAULT_FORK_BLOCK);
        fhevm.createSelectFork(getFhevmChain("testnet", "bnb_smart_chain_testnet"), forkBlock);

        assertEq(block.chainid, 97);

        (owner, ownerKey) = makeAddrAndKey("fork-owner");
        (agent, agentKey) = makeAddrAndKey("fork-agent");
        (vendor, vendorKey) = makeAddrAndKey("fork-vendor");
        (auditor, auditorKey) = makeAddrAndKey("fork-auditor");

        usdc = IUSDCMock(REAL_USDC);
        cusdc = ICUSDCMock(REAL_CUSDC);
        assertEq(cusdc.underlying(), REAL_USDC);

        // Seed pre-fork encrypted totalSupply handle so cUSDCMock.wrap() works cleanly on fork
        euint64 preForkSupply = cusdc.confidentialTotalSupply();
        if (euint64.unwrap(preForkSupply) != bytes32(0) && !hasPlaintext(preForkSupply)) {
            forkUnknown(preForkSupply, uint64(1_000_000_000 * USDC));
        }

        vault = new CofferVault(REAL_CUSDC);
        rfq = new CofferRFQ(address(vault));

        assertEq(vault.confidentialProtocolId(), 10001);
        assertEq(rfq.confidentialProtocolId(), 10001);

        // Mint real USDCMock and wrap 1:1 into real ERC-7984 cUSDCMock
        vm.startPrank(owner);
        usdc.mint(owner, 500 * USDC);
        usdc.approve(REAL_CUSDC, 500 * USDC);
        cusdc.wrap(owner, 500 * USDC);
        cusdc.setOperator(address(vault), type(uint48).max);
        vm.stopPrank();
    }

    function extDecryptUint64(euint64 handle, address target, uint256 key) external returns (uint64) {
        return decrypt(handle, target, key);
    }

    function test_fork_endToEndVaultFirewallRfqSolvencyAndAuditorOnRealBscTestnet() public {
        disableHCULimits();

        // 1. Create Vault + authorize CofferRFQ + deposit 300 real cUSDC
        vm.prank(owner);
        uint64 vaultId = vault.createVaultWithOperator("BSC Testnet AI Treasury", address(rfq));

        {
            (externalEuint64 depAmt, bytes memory depProof) = encryptUint64(300 * USDC, address(vault), owner);
            vm.prank(owner);
            vault.deposit(vaultId, depAmt, depProof);

            assertEq(decrypt(vault.getVault(vaultId).encBalance, address(vault), ownerKey), 300 * USDC);
            assertEq(decrypt(cusdc.confidentialBalanceOf(owner), REAL_CUSDC, ownerKey), 200 * USDC);
        }

        // 2. Real ERC-7984 silent-zero deposit inflation test:
        //    Owner only holds 200 cUSDC left, tries to deposit 999 cUSDC -> real cUSDCMock transfers silent 0!
        {
            (externalEuint64 fakeDep, bytes memory fakeProof) = encryptUint64(999 * USDC, address(vault), owner);
            vm.prank(owner);
            vault.deposit(vaultId, fakeDep, fakeProof);
            assertEq(decrypt(vault.getVault(vaultId).encBalance, address(vault), ownerKey), 300 * USDC);
        }

        // 3. Configure 4-rule blind policy: perTx=$25, epoch=$60, total=$150, reserveFloor=$150
        {
            EncryptedInput memory pol = encryptValues(
                tvUint64(25 * USDC),
                tvUint64(60 * USDC),
                tvUint64(150 * USDC),
                tvUint64(150 * USDC),
                address(vault),
                owner
            );
            vm.prank(owner);
            vault.setAgentPolicy(
                vaultId,
                agent,
                1 hours,
                false,
                pol.externalEuint64At(0),
                pol.externalEuint64At(1),
                pol.externalEuint64At(2),
                pol.externalEuint64At(3),
                pol.inputProof()
            );
        }

        // 4. Prompt-injection attack ($250 drain attempt) -> zero revert, zero transfer!
        {
            (externalEuint64 attackAmt, bytes memory attackProof) = encryptUint64(250 * USDC, address(vault), agent);
            vm.prank(agent);
            uint64 rAttack = vault.agentSpend(vaultId, vendor, attackAmt, attackProof, keccak256("prompt-injection"));
            assertFalse(decrypt(vault.getReceipt(rAttack).encApproved, address(vault), ownerKey));
            assertEq(decrypt(vault.getReceipt(rAttack).encExecuted, address(vault), ownerKey), 0);
        }

        // 5. Normal agent spend ($14) -> real cUSDCMock transferred atomically to vendor
        {
            (externalEuint64 okAmt, bytes memory okProof) = encryptUint64(14 * USDC, address(vault), agent);
            vm.prank(agent);
            uint64 rOk = vault.agentSpend(vaultId, vendor, okAmt, okProof, keccak256("inference-batch"));
            assertTrue(decrypt(vault.getReceipt(rOk).encApproved, address(vault), ownerKey));
            assertEq(decrypt(cusdc.confidentialBalanceOf(vendor), REAL_CUSDC, vendorKey), 14 * USDC);
            assertEq(decrypt(vault.getVault(vaultId).encBalance, address(vault), ownerKey), 286 * USDC);
        }

        // 6. Two-sided Sealed RFQ on real cUSDCMock: ask=$16, maxBid=$24 -> clears at midpoint=$20!
        {
            (externalEuint64 askAmt, bytes memory askProof) = encryptUint64(16 * USDC, address(rfq), vendor);
            vm.prank(vendor);
            uint64 qId = rfq.createQuote(
                vaultId, 1 hours, "Real Fork H100 Block", "Dedicated GPU cluster", keccak256("rfq-1"), askAmt, askProof
            );

            (externalEuint64 bidAmt, bytes memory bidProof) = encryptUint64(24 * USDC, address(rfq), agent);
            vm.prank(agent);
            rfq.fillQuote(qId, vaultId, bidAmt, bidProof);

            CofferRFQ.SealedQuote memory q = rfq.getQuote(qId);
            assertTrue(decrypt(q.encCleared, address(rfq), ownerKey));
            assertEq(decrypt(q.encClearedPrice, address(rfq), ownerKey), 20 * USDC);
            assertEq(decrypt(cusdc.confidentialBalanceOf(vendor), REAL_CUSDC, vendorKey), 34 * USDC);
            assertEq(decrypt(vault.getVault(vaultId).encBalance, address(vault), ownerKey), 266 * USDC);
        }

        // 7. Selective Disclosure Dial 1: 1-Bit KMS Solvency Certificate (266 >= 200 -> true)
        {
            vm.prank(owner);
            ebool solvHandle = vault.requestSolvencyProof(vaultId, 200 * USDC);
            (bool clearSolvent, bytes memory kmsProof) = decryptPublicWithSignatures(solvHandle);
            assertTrue(clearSolvent);

            vault.finalizeSolvencyProof(vaultId, clearSolvent, kmsProof);
            CofferVault.Vault memory v = vault.getVault(vaultId);
            assertTrue(v.certifiedSolvent);
            assertEq(v.certifiedThreshold, 200 * USDC);

            // 8. Selective Disclosure Dial 2: Scoped Auditor View Key (denied before, granted after)
            vm.expectRevert();
            this.extDecryptUint64(v.encBalance, address(vault), auditorKey);

            vm.prank(owner);
            vault.grantBalanceAuditor(vaultId, auditor);
            assertEq(decrypt(v.encBalance, address(vault), auditorKey), 266 * USDC);
        }
    }
}
