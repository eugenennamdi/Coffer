// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {EncryptedInput} from "@fhevm/forge/LibEncryptedInput.sol";
import {ebool, euint64, externalEuint64} from "encrypted-types/EncryptedTypes.sol";
import {CofferVault} from "../src/CofferVault.sol";
import {CofferRFQ} from "../src/CofferRFQ.sol";
import {MockCUSDC} from "./mocks/MockCUSDC.sol";

contract CofferRFQTest is TestFhevm {
    uint64 internal constant USDC = 1_000_000;

    MockCUSDC internal cusdc;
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

    uint64 internal vaultId;

    function setUp() public override {
        super.setUp();
        (owner, ownerKey) = makeAddrAndKey("owner");
        (agent, agentKey) = makeAddrAndKey("agent");
        (vendor, vendorKey) = makeAddrAndKey("vendor");
        (auditor, auditorKey) = makeAddrAndKey("auditor");

        cusdc = new MockCUSDC();
        vault = new CofferVault(address(cusdc));
        rfq = new CofferRFQ(address(vault));

        cusdc.mint(owner, 1_000 * USDC);
        vm.startPrank(owner);
        cusdc.setOperator(address(vault), type(uint48).max);
        vaultId = vault.createVaultWithOperator("RFQ Treasury", address(rfq));
        vm.stopPrank();

        (externalEuint64 dep, bytes memory depProof) = encryptUint64(500 * USDC, address(vault), owner);
        vm.prank(owner);
        vault.deposit(vaultId, dep, depProof);

        // Policy: perTx=$50, epoch=$100, total=$300, floor=$200, revealStatusToAgent=false
        EncryptedInput memory enc = encryptValues(
            tvUint64(50 * USDC), tvUint64(100 * USDC), tvUint64(300 * USDC), tvUint64(200 * USDC), address(vault), owner
        );
        vm.prank(owner);
        vault.setAgentPolicy(
            vaultId,
            agent,
            1 hours,
            false,
            enc.externalEuint64At(0),
            enc.externalEuint64At(1),
            enc.externalEuint64At(2),
            enc.externalEuint64At(3),
            enc.inputProof()
        );
    }

    function _postQuote(uint64 targetVaultId, uint64 ttl, uint64 askPrice) internal returns (uint64 quoteId) {
        (externalEuint64 extAsk, bytes memory proof) = encryptUint64(askPrice, address(rfq), vendor);
        vm.prank(vendor);
        quoteId = rfq.createQuote(
            targetVaultId,
            ttl,
            "H100 GPU Inference Block",
            "10M tokens dedicated burst",
            keccak256("spec-v1"),
            extAsk,
            proof
        );
    }

    function _fillQuote(uint64 quoteId, uint64 vId, address caller, uint64 maxBid) internal returns (uint64 receiptId) {
        (externalEuint64 extBid, bytes memory proof) = encryptUint64(maxBid, address(rfq), caller);
        vm.prank(caller);
        receiptId = rfq.fillQuote(quoteId, vId, extBid, proof);
    }

    function extDecryptUint64(euint64 handle, address target, uint256 key) external returns (uint64) {
        return decrypt(handle, target, key);
    }

    function extDecryptBool(ebool handle, address target, uint256 key) external returns (bool) {
        return decrypt(handle, target, key);
    }

    function test_sealedRfqClearsAtExactMidpointWithMutualPrivacy() public {
        // Vendor asks $30, agent bids up to $42 -> midpoint = $36 (<= $50 perTx policy)
        uint64 qId = _postQuote(vaultId, 1 hours, 30 * USDC);

        // Before settlement: owner/agent CANNOT decrypt vendor's ask
        CofferRFQ.SealedQuote memory qBefore = rfq.getQuote(qId);
        assertEq(decrypt(qBefore.encAskPrice, address(rfq), vendorKey), 30 * USDC);
        vm.expectRevert();
        this.extDecryptUint64(qBefore.encAskPrice, address(rfq), ownerKey);
        vm.expectRevert();
        this.extDecryptUint64(qBefore.encAskPrice, address(rfq), agentKey);

        // Agent fills quote
        uint64 receiptId = _fillQuote(qId, vaultId, agent, 42 * USDC);
        CofferRFQ.SealedQuote memory q = rfq.getQuote(qId);
        assertTrue(q.settled);
        assertEq(q.receiptId, receiptId);

        // Both owner and vendor see cleared=true and midpoint=$36
        assertTrue(decrypt(q.encCleared, address(rfq), ownerKey));
        assertEq(decrypt(q.encClearedPrice, address(rfq), ownerKey), 36 * USDC);
        assertTrue(decrypt(q.encCleared, address(rfq), vendorKey));
        assertEq(decrypt(q.encClearedPrice, address(rfq), vendorKey), 36 * USDC);

        // Atomic ERC-7984 settlement occurred
        assertEq(decrypt(cusdc.confidentialBalanceOf(vendor), address(cusdc), vendorKey), 36 * USDC);
        assertEq(decrypt(vault.getVault(vaultId).encBalance, address(vault), ownerKey), 464 * USDC);

        // Mutual reservation-price privacy preserved:
        // Vendor CANNOT decrypt buyer's maxBid ($42)
        vm.expectRevert();
        this.extDecryptUint64(q.encMaxBid, address(rfq), vendorKey);
        // Owner CANNOT decrypt vendor's raw encAskPrice handle directly
        vm.expectRevert();
        this.extDecryptUint64(q.encAskPrice, address(rfq), ownerKey);
        // Blind agent (revealStatusToAgent == false) CANNOT decrypt encCleared or encClearedPrice
        vm.expectRevert();
        this.extDecryptBool(q.encCleared, address(rfq), agentKey);
        vm.expectRevert();
        this.extDecryptUint64(q.encClearedPrice, address(rfq), agentKey);
    }

    function test_sealedRfqNonClearingBidBelowAskLeavesAskHiddenAndOneShot() public {
        // Vendor asks $45, agent bids $35 -> no match
        uint64 qId = _postQuote(0, 1 hours, 45 * USDC); // Open RFQ (vaultId = 0)
        _fillQuote(qId, vaultId, agent, 35 * USDC);

        CofferRFQ.SealedQuote memory q = rfq.getQuote(qId);
        assertFalse(decrypt(q.encCleared, address(rfq), ownerKey));
        assertEq(decrypt(q.encClearedPrice, address(rfq), ownerKey), 0);
        assertFalse(decrypt(q.encCleared, address(rfq), vendorKey));
        assertEq(decrypt(q.encClearedPrice, address(rfq), vendorKey), 0);

        // Zero funds moved
        assertEq(decrypt(cusdc.confidentialBalanceOf(vendor), address(cusdc), vendorKey), 0);
        assertEq(decrypt(vault.getVault(vaultId).encBalance, address(vault), ownerKey), 500 * USDC);

        // One-shot anti-oracle protection: agent CANNOT re-probe the same quote!
        (externalEuint64 bid2, bytes memory proof2) = encryptUint64(48 * USDC, address(rfq), agent);
        vm.prank(agent);
        vm.expectRevert(CofferRFQ.QuoteAlreadySettled.selector);
        rfq.fillQuote(qId, vaultId, bid2, proof2);
    }

    function test_sealedRfqRejectedByHiddenVaultPolicyProtectsVendorAsk() public {
        // Vendor asks $55, agent bids $65 -> priceMatch=true, midpoint=$60,
        // BUT vault's hidden perTxLimit is $50 -> policy firewall rejects!
        uint64 qId = _postQuote(vaultId, 1 hours, 55 * USDC);
        uint64 receiptId = _fillQuote(qId, vaultId, agent, 65 * USDC);

        CofferRFQ.SealedQuote memory q = rfq.getQuote(qId);
        assertFalse(decrypt(q.encCleared, address(rfq), ownerKey));
        assertEq(decrypt(q.encClearedPrice, address(rfq), ownerKey), 0);
        assertEq(decrypt(cusdc.confidentialBalanceOf(vendor), address(cusdc), vendorKey), 0);

        // Vault SpendReceipt MUST NOT leak midpoint ($60) to vault owner when policy rejected!
        CofferVault.SpendReceipt memory rec = vault.getReceipt(receiptId);
        assertEq(decrypt(rec.encRequested, address(vault), ownerKey), 0);
        assertEq(decrypt(rec.encExecuted, address(vault), ownerKey), 0);
        assertFalse(decrypt(rec.encApproved, address(vault), ownerKey));
    }

    function test_quoteCancellationExpiryVaultMismatchAndAuditor() public {
        uint64 qCancel = _postQuote(vaultId, 1 hours, 20 * USDC);
        vm.prank(vendor);
        rfq.cancelQuote(qCancel);

        (externalEuint64 bid, bytes memory proof) = encryptUint64(30 * USDC, address(rfq), agent);
        vm.prank(agent);
        vm.expectRevert(CofferRFQ.QuoteAlreadyCancelled.selector);
        rfq.fillQuote(qCancel, vaultId, bid, proof);

        // Expiry check
        uint64 qExp = _postQuote(vaultId, 60, 20 * USDC);
        vm.warp(block.timestamp + 61);
        (externalEuint64 bidExp, bytes memory proofExp) = encryptUint64(30 * USDC, address(rfq), agent);
        vm.prank(agent);
        vm.expectRevert(CofferRFQ.QuoteExpired.selector);
        rfq.fillQuote(qExp, vaultId, bidExp, proofExp);

        // Targeted vault mismatch
        uint64 qTargeted = _postQuote(99, 1 hours, 20 * USDC);
        (externalEuint64 bidMis, bytes memory proofMis) = encryptUint64(30 * USDC, address(rfq), agent);
        vm.prank(agent);
        vm.expectRevert(CofferRFQ.VaultMismatch.selector);
        rfq.fillQuote(qTargeted, vaultId, bidMis, proofMis);

        // Cleared quote auditor grant exposes outcome without exposing ask/bid
        uint64 qAudit = _postQuote(vaultId, 1 hours, 20 * USDC);
        _fillQuote(qAudit, vaultId, agent, 40 * USDC);

        CofferRFQ.SealedQuote memory qa = rfq.getQuote(qAudit);
        vm.expectRevert();
        this.extDecryptUint64(qa.encClearedPrice, address(rfq), auditorKey);

        vm.prank(owner);
        rfq.grantClearedQuoteAuditor(qAudit, auditor);

        assertTrue(decrypt(qa.encCleared, address(rfq), auditorKey));
        assertEq(decrypt(qa.encClearedPrice, address(rfq), auditorKey), 30 * USDC);
        // Auditor STILL cannot decrypt vendor ask or buyer max bid!
        vm.expectRevert();
        this.extDecryptUint64(qa.encAskPrice, address(rfq), auditorKey);
        vm.expectRevert();
        this.extDecryptUint64(qa.encMaxBid, address(rfq), auditorKey);
    }

    function test_unauthorizedOperatorAndCiphertextRejected() public {
        // Revoke RFQ operator on vault
        vm.prank(owner);
        vault.setRfqOperator(vaultId, address(rfq), false);

        uint64 qId = _postQuote(vaultId, 1 hours, 10 * USDC);
        (externalEuint64 bid, bytes memory proof) = encryptUint64(20 * USDC, address(rfq), agent);
        vm.prank(agent);
        vm.expectRevert(CofferVault.UnauthorizedOperator.selector);
        rfq.fillQuote(qId, vaultId, bid, proof);

        // Re-authorize a rogue address as operator, try feeding foreign ciphertext handle (vault balance!)
        vm.prank(owner);
        vault.setRfqOperator(vaultId, auditor, true);

        euint64 foreignHandle = vault.getVault(vaultId).encBalance;
        vm.prank(auditor);
        vm.expectRevert(CofferVault.UnauthorizedCiphertext.selector);
        vault.executePolicySpendFromOperator(vaultId, agent, vendor, foreignHandle, bytes32(0));
    }
}
