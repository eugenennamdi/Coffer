// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {EncryptedInput} from "@fhevm/forge/LibEncryptedInput.sol";
import {ebool, euint64, externalEuint64} from "encrypted-types/EncryptedTypes.sol";
import {CofferVault} from "../src/CofferVault.sol";
import {MockCUSDC} from "./mocks/MockCUSDC.sol";

contract CofferVaultTest is TestFhevm {
    uint64 internal constant USDC = 1_000_000;

    MockCUSDC internal cusdc;
    CofferVault internal vault;

    address internal owner;
    uint256 internal ownerKey;
    address internal agent;
    uint256 internal agentKey;
    address internal vendor;
    uint256 internal vendorKey;
    address internal auditor;
    uint256 internal auditorKey;
    address internal attacker;
    uint256 internal attackerKey;

    function setUp() public override {
        super.setUp();
        (owner, ownerKey) = makeAddrAndKey("owner");
        (agent, agentKey) = makeAddrAndKey("agent");
        (vendor, vendorKey) = makeAddrAndKey("vendor");
        (auditor, auditorKey) = makeAddrAndKey("auditor");
        (attacker, attackerKey) = makeAddrAndKey("attacker");

        cusdc = new MockCUSDC();
        vault = new CofferVault(address(cusdc));

        cusdc.mint(owner, 1_000 * USDC);
        vm.prank(owner);
        cusdc.setOperator(address(vault), type(uint48).max);
    }

    // -------------------------------------------------------------------------
    // Helpers
    // -------------------------------------------------------------------------

    function _createAndFundVault(uint64 depositAmt) internal returns (uint64 vaultId) {
        vm.prank(owner);
        vaultId = vault.createVault("Ops Agent Treasury");

        (externalEuint64 extAmt, bytes memory proof) = encryptUint64(depositAmt, address(vault), owner);
        vm.prank(owner);
        vault.deposit(vaultId, extAmt, proof);
    }

    function _setPolicy(
        uint64 vaultId,
        address targetAgent,
        uint64 epochDuration,
        bool revealToAgent,
        uint64 perTx,
        uint64 epochLim,
        uint64 totalLim,
        uint64 floorLim
    ) internal {
        EncryptedInput memory enc = encryptValues(
            tvUint64(perTx), tvUint64(epochLim), tvUint64(totalLim), tvUint64(floorLim), address(vault), owner
        );
        vm.prank(owner);
        vault.setAgentPolicy(
            vaultId,
            targetAgent,
            epochDuration,
            revealToAgent,
            enc.externalEuint64At(0),
            enc.externalEuint64At(1),
            enc.externalEuint64At(2),
            enc.externalEuint64At(3),
            enc.inputProof()
        );
    }

    function _agentSpend(uint64 vaultId, address caller, address recipient, uint64 amount, bytes32 memo)
        internal
        returns (uint64 receiptId)
    {
        (externalEuint64 extAmt, bytes memory proof) = encryptUint64(amount, address(vault), caller);
        vm.prank(caller);
        receiptId = vault.agentSpend(vaultId, recipient, extAmt, proof, memo);
    }

    // External wrappers so `vm.expectRevert()` covers the full multi-call FHEVM SDK decrypt flow
    function extDecryptUint64(euint64 handle, address target, uint256 key) external returns (uint64) {
        return decrypt(handle, target, key);
    }

    function extDecryptBool(ebool handle, address target, uint256 key) external returns (bool) {
        return decrypt(handle, target, key);
    }

    function extDecryptPublicUint64(euint64 handle) external returns (uint64) {
        return decryptPublic(handle);
    }

    // -------------------------------------------------------------------------
    // Vault Lifecycle & ERC-7984 Silent-Zero Attack Defense
    // -------------------------------------------------------------------------

    function test_createDepositAndWithdraw() public {
        uint64 vaultId = _createAndFundVault(300 * USDC);

        CofferVault.Vault memory v = vault.getVault(vaultId);
        assertEq(v.owner, owner);
        assertTrue(v.active);
        assertEq(v.label, "Ops Agent Treasury");
        assertEq(decrypt(v.encBalance, address(vault), ownerKey), 300 * USDC);
        assertEq(decrypt(v.encTotalSpent, address(vault), ownerKey), 0);
        assertEq(decrypt(cusdc.confidentialBalanceOf(owner), address(cusdc), ownerKey), 700 * USDC);

        // Partial withdrawal
        (externalEuint64 extW1, bytes memory pW1) = encryptUint64(50 * USDC, address(vault), owner);
        vm.prank(owner);
        vault.withdraw(vaultId, extW1, pW1);

        v = vault.getVault(vaultId);
        assertEq(decrypt(v.encBalance, address(vault), ownerKey), 250 * USDC);
        assertEq(decrypt(cusdc.confidentialBalanceOf(owner), address(cusdc), ownerKey), 750 * USDC);

        // Over-withdrawal resolves obliviously to 0 without reverting
        (externalEuint64 extW2, bytes memory pW2) = encryptUint64(999 * USDC, address(vault), owner);
        vm.prank(owner);
        vault.withdraw(vaultId, extW2, pW2);

        v = vault.getVault(vaultId);
        assertEq(decrypt(v.encBalance, address(vault), ownerKey), 250 * USDC);
        assertEq(decrypt(cusdc.confidentialBalanceOf(owner), address(cusdc), ownerKey), 750 * USDC);
    }

    function test_silentZeroDepositInflationAttackDefeated() public {
        // Honest owner funds vault #1 with 500 cUSDC
        _createAndFundVault(500 * USDC);

        // Attacker holds only 10 cUSDC, creates vault #2, and tries to deposit 500 cUSDC
        cusdc.mint(attacker, 10 * USDC);
        vm.startPrank(attacker);
        cusdc.setOperator(address(vault), type(uint48).max);
        uint64 attackerVaultId = vault.createVault("Attacker Vault");
        vm.stopPrank();

        (externalEuint64 fakeAmt, bytes memory proof) = encryptUint64(500 * USDC, address(vault), attacker);
        vm.prank(attacker);
        vault.deposit(attackerVaultId, fakeAmt, proof);

        // Vault strictly tracks actual `received` from ERC-7984 (0), NOT requested 500!
        CofferVault.Vault memory av = vault.getVault(attackerVaultId);
        assertEq(decrypt(av.encBalance, address(vault), attackerKey), 0);

        // Attacker tries to withdraw 500 cUSDC (attempting to drain honest vault #1's backing)
        (externalEuint64 drainAmt, bytes memory drainProof) = encryptUint64(500 * USDC, address(vault), attacker);
        vm.prank(attacker);
        vault.withdraw(attackerVaultId, drainAmt, drainProof);

        // Attacker still has only their original 10 cUSDC; honest vault #1 intact!
        assertEq(decrypt(cusdc.confidentialBalanceOf(attacker), address(cusdc), attackerKey), 10 * USDC);
        assertEq(decrypt(vault.getVault(1).encBalance, address(vault), ownerKey), 500 * USDC);
    }

    function test_withdrawRevertsForNonOwner() public {
        uint64 vaultId = _createAndFundVault(100 * USDC);
        (externalEuint64 extAmt, bytes memory proof) = encryptUint64(10 * USDC, address(vault), attacker);
        vm.prank(attacker);
        vm.expectRevert(CofferVault.NotVaultOwner.selector);
        vault.withdraw(vaultId, extAmt, proof);
    }

    // -------------------------------------------------------------------------
    // Blind FHE 4-Rule Policy Firewall & Prompt-Injection Defense
    // -------------------------------------------------------------------------

    function test_promptInjectionDrainBlockedObliviously() public {
        uint64 vaultId = _createAndFundVault(300 * USDC);
        // Hidden policy: perTx=$20, epoch=$50, total=$120, reserveFloor=$200
        _setPolicy(vaultId, agent, 1 hours, false, 20 * USDC, 50 * USDC, 120 * USDC, 200 * USDC);

        // 1. Valid agent spend ($15 <= $20 perTx)
        uint64 r1 = _agentSpend(vaultId, agent, vendor, 15 * USDC, keccak256("gpu-inference"));
        CofferVault.SpendReceipt memory rec1 = vault.getReceipt(r1);
        assertEq(decrypt(rec1.encRequested, address(vault), ownerKey), 15 * USDC);
        assertEq(decrypt(rec1.encExecuted, address(vault), ownerKey), 15 * USDC);
        assertTrue(decrypt(rec1.encApproved, address(vault), ownerKey));
        assertEq(decrypt(cusdc.confidentialBalanceOf(vendor), address(cusdc), vendorKey), 15 * USDC);

        // 2. Prompt-injection attack ($500 drain attempt): NO REVERT, transfers encrypted 0!
        uint64 r2 = _agentSpend(vaultId, agent, vendor, 500 * USDC, keccak256("prompt-injection-drain"));
        CofferVault.SpendReceipt memory rec2 = vault.getReceipt(r2);
        assertEq(decrypt(rec2.encRequested, address(vault), ownerKey), 500 * USDC);
        assertEq(decrypt(rec2.encExecuted, address(vault), ownerKey), 0);
        assertFalse(decrypt(rec2.encApproved, address(vault), ownerKey));

        // Vault balance & vendor balance completely unchanged after attack!
        assertEq(decrypt(vault.getVault(vaultId).encBalance, address(vault), ownerKey), 285 * USDC);
        assertEq(decrypt(cusdc.confidentialBalanceOf(vendor), address(cusdc), vendorKey), 15 * USDC);
    }

    function test_allFourGuardrailsAndEpochRollover() public {
        uint64 vaultId = _createAndFundVault(260 * USDC);
        // perTx=$20, epoch=$30 (1h), total=$45, floor=$225 (max spendable before floor = $35)
        _setPolicy(vaultId, agent, 1 hours, false, 20 * USDC, 30 * USDC, 45 * USDC, 225 * USDC);

        // Spend #1: $20 -> OK (spentEpoch=20, spentTotal=20, bal=240)
        uint64 r1 = _agentSpend(vaultId, agent, vendor, 20 * USDC, bytes32(uint256(1)));
        assertTrue(decrypt(vault.getReceipt(r1).encApproved, address(vault), ownerKey));

        // Spend #2: $15 -> exceeds epochLimit (20 + 15 = 35 > 30) -> BLOCKED
        uint64 r2 = _agentSpend(vaultId, agent, vendor, 15 * USDC, bytes32(uint256(2)));
        assertFalse(decrypt(vault.getReceipt(r2).encApproved, address(vault), ownerKey));
        assertEq(decrypt(vault.getReceipt(r2).encExecuted, address(vault), ownerKey), 0);

        // Spend #3: $10 -> hits epochLimit exactly (20 + 10 = 30 <= 30) -> OK (bal=230, total=30)
        uint64 r3 = _agentSpend(vaultId, agent, vendor, 10 * USDC, bytes32(uint256(3)));
        assertTrue(decrypt(vault.getReceipt(r3).encApproved, address(vault), ownerKey));

        // Advance to next epoch -> spentEpoch resets lazily to 0
        vm.warp(block.timestamp + 1 hours);

        // Spend #4: $10 -> within perTx ($20), epoch ($30), total (30+10=40 <= 45),
        // BUT breaches reserve floor (230 - 10 = 220 < 225) -> BLOCKED by Rule 4!
        uint64 r4 = _agentSpend(vaultId, agent, vendor, 10 * USDC, bytes32(uint256(4)));
        assertFalse(decrypt(vault.getReceipt(r4).encApproved, address(vault), ownerKey));

        // Top up vault by +$50 (bal = 280), now floor allows more
        (externalEuint64 topUp, bytes memory topUpProof) = encryptUint64(50 * USDC, address(vault), owner);
        vm.prank(owner);
        vault.deposit(vaultId, topUp, topUpProof);

        // Spend #5: $20 -> within perTx ($20), epoch ($30), floor (280-20=260 >= 225),
        // BUT exceeds totalAllowance (30 + 20 = 50 > 45) -> BLOCKED by Rule 3!
        uint64 r5 = _agentSpend(vaultId, agent, vendor, 20 * USDC, bytes32(uint256(5)));
        assertFalse(decrypt(vault.getReceipt(r5).encApproved, address(vault), ownerKey));

        // Spend #6: $15 -> exact remaining totalAllowance (30 + 15 = 45) -> OK!
        uint64 r6 = _agentSpend(vaultId, agent, vendor, 15 * USDC, bytes32(uint256(6)));
        assertTrue(decrypt(vault.getReceipt(r6).encApproved, address(vault), ownerKey));
        assertEq(decrypt(cusdc.confidentialBalanceOf(vendor), address(cusdc), vendorKey), 45 * USDC);
        assertEq(decrypt(vault.getVault(vaultId).encBalance, address(vault), ownerKey), 265 * USDC);
    }

    function test_uint64OverflowWrapAttackBlocked() public {
        uint64 vaultId = _createAndFundVault(100 * USDC);
        // Owner sets unbounded perTxLimit = type(uint64).max, but tight epochLimit = $20
        _setPolicy(vaultId, agent, 1 hours, false, type(uint64).max, 20 * USDC, 20 * USDC, 0);

        // First spend $10 so spentEpoch = 10_000_000
        uint64 r1 = _agentSpend(vaultId, agent, vendor, 10 * USDC, bytes32(uint256(1)));
        assertTrue(decrypt(vault.getReceipt(r1).encApproved, address(vault), ownerKey));

        // Attacker agent crafts req = (2^64 - 10_000_000) so `spentEpoch + req == 0 (mod 2^64) <= epochLimit`!
        uint64 wrapReq = type(uint64).max - (10 * USDC) + 1;
        uint64 r2 = _agentSpend(vaultId, agent, vendor, wrapReq, bytes32(uint256(2)));
        assertFalse(decrypt(vault.getReceipt(r2).encApproved, address(vault), ownerKey));
        assertEq(decrypt(vault.getReceipt(r2).encExecuted, address(vault), ownerKey), 0);
        assertEq(decrypt(vault.getVault(vaultId).encBalance, address(vault), ownerKey), 90 * USDC);
    }

    function test_blindAgentAndRecipientAclIsolation() public {
        uint64 vaultId = _createAndFundVault(200 * USDC);
        // revealStatusToAgent = false (completely blind agent)
        _setPolicy(vaultId, agent, 1 hours, false, 20 * USDC, 50 * USDC, 100 * USDC, 50 * USDC);

        uint64 r1 = _agentSpend(vaultId, agent, vendor, 25 * USDC, keccak256("over-limit"));
        CofferVault.AgentPolicy memory p = vault.getAgentPolicy(vaultId, agent);
        CofferVault.SpendReceipt memory r = vault.getReceipt(r1);
        CofferVault.Vault memory v = vault.getVault(vaultId);

        // Agent CANNOT decrypt policy limits, vault balance, or encApproved/encExecuted
        vm.expectRevert();
        this.extDecryptUint64(p.encPerTxLimit, address(vault), agentKey);

        vm.expectRevert();
        this.extDecryptUint64(p.encEpochLimit, address(vault), agentKey);

        vm.expectRevert();
        this.extDecryptUint64(v.encBalance, address(vault), agentKey);

        vm.expectRevert();
        this.extDecryptBool(r.encApproved, address(vault), agentKey);

        vm.expectRevert();
        this.extDecryptUint64(r.encExecuted, address(vault), agentKey);

        // Vendor CAN decrypt encExecuted (0), CANNOT decrypt encRequested (25) or encApproved
        assertEq(decrypt(r.encExecuted, address(vault), vendorKey), 0);
        vm.expectRevert();
        this.extDecryptUint64(r.encRequested, address(vault), vendorKey);
        vm.expectRevert();
        this.extDecryptBool(r.encApproved, address(vault), vendorKey);

        // Now owner enables revealStatusToAgent = true
        _setPolicy(vaultId, agent, 1 hours, true, 20 * USDC, 50 * USDC, 100 * USDC, 50 * USDC);
        uint64 r2 = _agentSpend(vaultId, agent, vendor, 10 * USDC, keccak256("allowed"));
        CofferVault.SpendReceipt memory rec2 = vault.getReceipt(r2);

        // Agent CAN decrypt encApproved, STILL CANNOT decrypt policy caps!
        assertTrue(decrypt(rec2.encApproved, address(vault), agentKey));
        euint64 updatedPerTx = vault.getAgentPolicy(vaultId, agent).encPerTxLimit;
        vm.expectRevert();
        this.extDecryptUint64(updatedPerTx, address(vault), agentKey);
    }

    function test_ownerSelfDelegationAndRevocation() public {
        uint64 vaultId = _createAndFundVault(100 * USDC);
        // Owner delegates themselves as agent (1-wallet judge demo mode)
        _setPolicy(vaultId, owner, 1 hours, true, 20 * USDC, 50 * USDC, 100 * USDC, 50 * USDC);

        // Over-limit still blocked even when owner is acting as agent!
        uint64 rBad = _agentSpend(vaultId, owner, vendor, 30 * USDC, bytes32(0));
        assertFalse(decrypt(vault.getReceipt(rBad).encApproved, address(vault), ownerKey));

        // Within-limit passes
        uint64 rOk = _agentSpend(vaultId, owner, vendor, 15 * USDC, bytes32(0));
        assertTrue(decrypt(vault.getReceipt(rOk).encApproved, address(vault), ownerKey));

        // Revoke agent
        vm.prank(owner);
        vault.revokeAgent(vaultId, owner);

        (externalEuint64 extAmt, bytes memory proof) = encryptUint64(5 * USDC, address(vault), owner);
        vm.prank(owner);
        vm.expectRevert(CofferVault.AgentNotEnabled.selector);
        vault.agentSpend(vaultId, vendor, extAmt, proof, bytes32(0));
    }

    function test_cannotSpendToVaultItself() public {
        uint64 vaultId = _createAndFundVault(100 * USDC);
        _setPolicy(vaultId, agent, 1 hours, true, 20 * USDC, 50 * USDC, 100 * USDC, 0);

        (externalEuint64 extAmt, bytes memory proof) = encryptUint64(10 * USDC, address(vault), agent);
        vm.prank(agent);
        vm.expectRevert(CofferVault.InvalidRecipient.selector);
        vault.agentSpend(vaultId, address(vault), extAmt, proof, bytes32(0));
    }

    // -------------------------------------------------------------------------
    // Selective Disclosure Dial 1: 1-Bit KMS Solvency Certificate
    // -------------------------------------------------------------------------

    function test_oneBitKmsSolvencyCertificateTrueAndFalse() public {
        uint64 vaultId = _createAndFundVault(250 * USDC);

        // Request 1-bit solvency proof for threshold $100 (250 >= 100 -> true)
        vm.prank(owner);
        ebool handle = vault.requestSolvencyProof(vaultId, 100 * USDC);

        // Raw vault balance is STILL NOT publicly decryptable!
        euint64 balHandle = vault.getVault(vaultId).encBalance;
        vm.expectRevert();
        this.extDecryptPublicUint64(balHandle);

        // KMS public decrypt + permissionless on-chain verification
        (bool clearSolvent, bytes memory proof) = decryptPublicWithSignatures(handle);
        assertTrue(clearSolvent);

        // Tampered clear value MUST revert
        vm.expectRevert();
        vault.finalizeSolvencyProof(vaultId, false, proof);

        // Genuine proof finalizes permissionlessly (called by random third party `vendor`)
        vm.prank(vendor);
        vault.finalizeSolvencyProof(vaultId, clearSolvent, proof);

        CofferVault.Vault memory v = vault.getVault(vaultId);
        assertFalse(v.solvencyPending);
        assertEq(v.certifiedThreshold, 100 * USDC);
        assertTrue(v.certifiedSolvent);
        assertGt(v.certifiedAt, 0);

        // Now request solvency proof for threshold $500 (250 < 500 -> false)
        vm.prank(owner);
        ebool handle2 = vault.requestSolvencyProof(vaultId, 500 * USDC);
        (bool clearSolvent2, bytes memory proof2) = decryptPublicWithSignatures(handle2);
        assertFalse(clearSolvent2);

        vault.finalizeSolvencyProof(vaultId, clearSolvent2, proof2);
        v = vault.getVault(vaultId);
        assertEq(v.certifiedThreshold, 500 * USDC);
        assertFalse(v.certifiedSolvent);
    }

    function test_solvencyPendingInvalidatedOnWithdrawal() public {
        uint64 vaultId = _createAndFundVault(200 * USDC);

        vm.prank(owner);
        ebool handle = vault.requestSolvencyProof(vaultId, 150 * USDC);
        (bool clearSolvent, bytes memory proof) = decryptPublicWithSignatures(handle);
        assertTrue(clearSolvent);

        // Owner tries to withdraw $180 BEFORE finalizing the $150 solvency proof!
        (externalEuint64 extW, bytes memory wProof) = encryptUint64(180 * USDC, address(vault), owner);
        vm.prank(owner);
        vault.withdraw(vaultId, extW, wProof);

        // Finalizing stale proof MUST revert!
        vm.expectRevert(CofferVault.NoPendingSolvencyProof.selector);
        vault.finalizeSolvencyProof(vaultId, clearSolvent, proof);
    }

    // -------------------------------------------------------------------------
    // Selective Disclosure Dial 2: Scoped Auditor / CFO View Keys
    // -------------------------------------------------------------------------

    function test_scopedAuditorViewKeysNegativeAndPositive() public {
        uint64 vaultId = _createAndFundVault(300 * USDC);
        _setPolicy(vaultId, agent, 1 hours, false, 20 * USDC, 50 * USDC, 150 * USDC, 100 * USDC);
        uint64 r1 = _agentSpend(vaultId, agent, vendor, 12 * USDC, keccak256("audit-me"));

        CofferVault.Vault memory v = vault.getVault(vaultId);
        CofferVault.SpendReceipt memory rec = vault.getReceipt(r1);
        CofferVault.AgentPolicy memory p = vault.getAgentPolicy(vaultId, agent);

        // BEFORE grant: auditor is cryptographically denied on all scopes
        vm.expectRevert();
        this.extDecryptUint64(v.encBalance, address(vault), auditorKey);
        vm.expectRevert();
        this.extDecryptUint64(rec.encExecuted, address(vault), auditorKey);
        vm.expectRevert();
        this.extDecryptUint64(p.encPerTxLimit, address(vault), auditorKey);

        // Scope 1: Grant BALANCE only
        vm.prank(owner);
        vault.grantBalanceAuditor(vaultId, auditor);

        assertEq(decrypt(v.encBalance, address(vault), auditorKey), 288 * USDC);
        assertEq(decrypt(v.encTotalSpent, address(vault), auditorKey), 12 * USDC);
        // Receipts & policies STILL denied!
        vm.expectRevert();
        this.extDecryptUint64(rec.encExecuted, address(vault), auditorKey);
        vm.expectRevert();
        this.extDecryptUint64(p.encPerTxLimit, address(vault), auditorKey);

        // Scope 2: Grant RECEIPT only
        vm.prank(owner);
        vault.grantReceiptAuditor(r1, auditor);

        assertEq(decrypt(rec.encRequested, address(vault), auditorKey), 12 * USDC);
        assertEq(decrypt(rec.encExecuted, address(vault), auditorKey), 12 * USDC);
        assertTrue(decrypt(rec.encApproved, address(vault), auditorKey));
        // Policy STILL denied!
        vm.expectRevert();
        this.extDecryptUint64(p.encPerTxLimit, address(vault), auditorKey);

        // Scope 3: Grant POLICY
        vm.prank(owner);
        vault.grantPolicyAuditor(vaultId, agent, auditor);

        assertEq(decrypt(p.encPerTxLimit, address(vault), auditorKey), 20 * USDC);
        assertEq(decrypt(p.encEpochLimit, address(vault), auditorKey), 50 * USDC);
        assertEq(decrypt(p.encTotalAllowance, address(vault), auditorKey), 150 * USDC);
        assertEq(decrypt(p.encMinTreasuryFloor, address(vault), auditorKey), 100 * USDC);
        assertEq(decrypt(p.encSpentInEpoch, address(vault), auditorKey), 12 * USDC);
        assertEq(decrypt(p.encSpentTotal, address(vault), auditorKey), 12 * USDC);
    }
}
