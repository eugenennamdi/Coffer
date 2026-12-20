// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {console2} from "forge-std/console2.sol";
import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {FhevmHCUMeter} from "@fhevm/forge/IFhevm.sol";
import {EncryptedInput} from "@fhevm/forge/LibEncryptedInput.sol";
import {externalEuint64} from "encrypted-types/EncryptedTypes.sol";
import {CofferVault} from "../src/CofferVault.sol";
import {CofferRFQ} from "../src/CofferRFQ.sol";
import {MockCUSDC} from "./mocks/MockCUSDC.sol";

contract CofferFuzzAndHCUTest is TestFhevm {
    uint64 internal constant USDC = 1_000_000;

    MockCUSDC internal cusdc;
    CofferVault internal vault;
    CofferRFQ internal rfq;

    address internal owner;
    uint256 internal ownerKey;
    address internal agent;
    address internal vendor;

    function setUp() public override {
        super.setUp();
        (owner, ownerKey) = makeAddrAndKey("owner");
        agent = makeAddr("agent");
        vendor = makeAddr("vendor");

        cusdc = new MockCUSDC();
        vault = new CofferVault(address(cusdc));
        rfq = new CofferRFQ(address(vault));
    }

    // -------------------------------------------------------------------------
    // Exact HCU Budget Metering (Zama Caps: 20M tx / 5M depth)
    // -------------------------------------------------------------------------

    function test_hcuBudgetsAllOperationsWithinTargets() public {
        cusdc.mint(owner, 1_000 * USDC);
        vm.startPrank(owner);
        cusdc.setOperator(address(vault), type(uint48).max);
        uint64 vaultId = vault.createVaultWithOperator("HCU Benchmark Vault", address(rfq));
        vm.stopPrank();

        // 1. deposit() — Target: < 1.2M tx HCU
        {
            (externalEuint64 depAmt, bytes memory depProof) = encryptUint64(500 * USDC, address(vault), owner);
            resetHCU();
            vm.prank(owner);
            vault.deposit(vaultId, depAmt, depProof);
            FhevmHCUMeter memory hcu = lastHCU();
            console2.log("HCU deposit()           tx:", hcu.transaction, "depth:", hcu.maxHandle);
            assertLt(hcu.transaction, 1_200_000);
            assertLt(hcu.maxHandle, 5_000_000);
        }

        // 2. withdraw() — Target: < 1.2M tx HCU
        {
            (externalEuint64 wAmt, bytes memory wProof) = encryptUint64(50 * USDC, address(vault), owner);
            resetHCU();
            vm.prank(owner);
            vault.withdraw(vaultId, wAmt, wProof);
            FhevmHCUMeter memory hcu = lastHCU();
            console2.log("HCU withdraw()          tx:", hcu.transaction, "depth:", hcu.maxHandle);
            assertLt(hcu.transaction, 1_200_000);
            assertLt(hcu.maxHandle, 5_000_000);
        }

        // 3. setAgentPolicy() — Target: < 800k tx HCU
        {
            EncryptedInput memory pol = encryptValues(
                tvUint64(50 * USDC),
                tvUint64(100 * USDC),
                tvUint64(250 * USDC),
                tvUint64(100 * USDC),
                address(vault),
                owner
            );
            resetHCU();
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
            FhevmHCUMeter memory hcu = lastHCU();
            console2.log("HCU setAgentPolicy()    tx:", hcu.transaction, "depth:", hcu.maxHandle);
            assertLt(hcu.transaction, 800_000);
        }

        // 4. agentSpend() — Target: < 2.5M tx HCU / < 1.5M depth
        {
            (externalEuint64 spendAmt, bytes memory spendProof) = encryptUint64(20 * USDC, address(vault), agent);
            resetHCU();
            vm.prank(agent);
            vault.agentSpend(vaultId, vendor, spendAmt, spendProof, keccak256("hcu-spend"));
            FhevmHCUMeter memory hcu = lastHCU();
            console2.log("HCU agentSpend()        tx:", hcu.transaction, "depth:", hcu.maxHandle);
            assertLt(hcu.transaction, 2_500_000);
            assertLt(hcu.maxHandle, 1_500_000);
        }

        // 5. fillQuote() (RFQ midpoint + 4-rule firewall + ERC-7984) — Target: < 4.0M tx / < 2.5M depth
        {
            (externalEuint64 askAmt, bytes memory askProof) = encryptUint64(18 * USDC, address(rfq), vendor);
            vm.prank(vendor);
            uint64 qId = rfq.createQuote(vaultId, 1 hours, "GPU Block", "Compute", keccak256("spec"), askAmt, askProof);

            (externalEuint64 bidAmt, bytes memory bidProof) = encryptUint64(30 * USDC, address(rfq), agent);
            resetHCU();
            vm.prank(agent);
            rfq.fillQuote(qId, vaultId, bidAmt, bidProof);
            FhevmHCUMeter memory hcu = lastHCU();
            console2.log("HCU fillQuote()         tx:", hcu.transaction, "depth:", hcu.maxHandle);
            assertLt(hcu.transaction, 4_000_000);
            assertLt(hcu.maxHandle, 2_500_000);
        }

        // 6. requestSolvencyProof() — Target: < 500k tx HCU
        {
            resetHCU();
            vm.prank(owner);
            vault.requestSolvencyProof(vaultId, 100 * USDC);
            FhevmHCUMeter memory hcu = lastHCU();
            console2.log("HCU requestSolvency()   tx:", hcu.transaction, "depth:", hcu.maxHandle);
            assertLt(hcu.transaction, 500_000);
        }
    }

    // -------------------------------------------------------------------------
    // Fuzz Test 1: Two-Sided Midpoint RFQ + Policy Firewall Invariants
    // -------------------------------------------------------------------------

    struct RfqFuzzInput {
        uint64 balance;
        uint64 perTxLim;
        uint64 floorLim;
        uint64 askPrice;
        uint64 maxBid;
    }

    function testFuzz_sealedRfqMidpointClearing(RfqFuzzInput memory inp) public {
        disableHCULimits();

        cusdc.mint(owner, inp.balance);

        vm.startPrank(owner);
        cusdc.setOperator(address(vault), type(uint48).max);
        uint64 vaultId = vault.createVaultWithOperator("Fuzz RFQ Vault", address(rfq));
        vm.stopPrank();

        {
            (externalEuint64 dep, bytes memory depProof) = encryptUint64(inp.balance, address(vault), owner);
            vm.prank(owner);
            vault.deposit(vaultId, dep, depProof);

            EncryptedInput memory pol = encryptValues(
                tvUint64(inp.perTxLim),
                tvUint64(type(uint64).max),
                tvUint64(type(uint64).max),
                tvUint64(inp.floorLim),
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

        uint64 qId;
        {
            (externalEuint64 extAsk, bytes memory askProof) = encryptUint64(inp.askPrice, address(rfq), vendor);
            vm.prank(vendor);
            qId = rfq.createQuote(vaultId, 1 hours, "Fuzz", "Spec", bytes32(0), extAsk, askProof);

            (externalEuint64 extBid, bytes memory bidProof) = encryptUint64(inp.maxBid, address(rfq), agent);
            vm.prank(agent);
            rfq.fillQuote(qId, vaultId, extBid, bidProof);
        }

        // Exact mathematical reference specification over arbitrary-precision integers (uint256)
        bool expectedMatch = inp.maxBid >= inp.askPrice;
        uint64 expectedMidpoint = uint64((uint256(inp.maxBid) + uint256(inp.askPrice)) / 2);
        bool expectedCleared = expectedMatch
            && expectedMidpoint <= inp.perTxLim
            && uint256(inp.floorLim) + uint256(expectedMidpoint) <= uint256(inp.balance);
        uint64 expectedPaid = expectedCleared ? expectedMidpoint : 0;

        CofferRFQ.SealedQuote memory q = rfq.getQuote(qId);
        assertEq(plaintextOf(q.encCleared), expectedCleared);
        assertEq(plaintextOf(q.encClearedPrice), expectedPaid);
        assertEq(plaintextOf(cusdc.confidentialBalanceOf(vendor)), expectedPaid);
        assertEq(plaintextOf(vault.getVault(vaultId).encBalance), inp.balance - expectedPaid);
    }

    // -------------------------------------------------------------------------
    // Fuzz Test 2: Blind 4-Rule Policy Firewall Across 2 Consecutive Spends
    // -------------------------------------------------------------------------

    struct FirewallFuzzInput {
        uint64 balance;
        uint64 perTxLim;
        uint64 epochLim;
        uint64 totalLim;
        uint64 floorLim;
        uint64 req1;
        uint64 req2;
        bool rollEpoch;
    }

    function testFuzz_blindPolicyFirewallTwoSpends(FirewallFuzzInput memory inp) public {
        // Lift cumulative test-tx HCU limit since this single fuzz test runs deposit + policy + 2 spends
        disableHCULimits();

        cusdc.mint(owner, inp.balance);
        vm.startPrank(owner);
        cusdc.setOperator(address(vault), type(uint48).max);
        uint64 vaultId = vault.createVault("Fuzz Firewall Vault");
        vm.stopPrank();

        {
            (externalEuint64 dep, bytes memory depProof) = encryptUint64(inp.balance, address(vault), owner);
            vm.prank(owner);
            vault.deposit(vaultId, dep, depProof);

            EncryptedInput memory pol = encryptValues(
                tvUint64(inp.perTxLim),
                tvUint64(inp.epochLim),
                tvUint64(inp.totalLim),
                tvUint64(inp.floorLim),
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

        // Spend 1
        uint64 paid1;
        {
            (externalEuint64 ext1, bytes memory p1) = encryptUint64(inp.req1, address(vault), agent);
            vm.prank(agent);
            uint64 r1 = vault.agentSpend(vaultId, vendor, ext1, p1, bytes32(uint256(1)));

            bool ok1 = inp.req1 <= inp.perTxLim
                && uint256(inp.req1) <= uint256(inp.epochLim)
                && uint256(inp.req1) <= uint256(inp.totalLim)
                && uint256(inp.floorLim) + uint256(inp.req1) <= uint256(inp.balance);
            paid1 = ok1 ? inp.req1 : 0;

            assertEq(plaintextOf(vault.getReceipt(r1).encApproved), ok1);
            assertEq(plaintextOf(vault.getReceipt(r1).encExecuted), paid1);
        }

        uint64 remBal = inp.balance - paid1;
        uint64 spentEpoch = paid1;
        uint64 spentTotal = paid1;

        if (inp.rollEpoch) {
            vm.warp(block.timestamp + 1 hours);
            spentEpoch = 0;
        }

        // Spend 2
        (externalEuint64 ext2, bytes memory p2) = encryptUint64(inp.req2, address(vault), agent);
        vm.prank(agent);
        uint64 r2 = vault.agentSpend(vaultId, vendor, ext2, p2, bytes32(uint256(2)));

        bool ok2 = inp.req2 <= inp.perTxLim
            && uint256(spentEpoch) + uint256(inp.req2) <= uint256(inp.epochLim)
            && uint256(spentTotal) + uint256(inp.req2) <= uint256(inp.totalLim)
            && uint256(inp.floorLim) + uint256(inp.req2) <= uint256(remBal);
        uint64 paid2 = ok2 ? inp.req2 : 0;

        assertEq(plaintextOf(vault.getReceipt(r2).encApproved), ok2);
        assertEq(plaintextOf(vault.getReceipt(r2).encExecuted), paid2);
        assertEq(plaintextOf(vault.getVault(vaultId).encBalance), remBal - paid2);
        assertEq(plaintextOf(cusdc.confidentialBalanceOf(vendor)), uint64(uint256(paid1) + uint256(paid2)));
    }
}
