// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {Impl} from "@fhevm/solidity/lib/Impl.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice Minimal interface for CofferVault used by CofferRFQ.
interface ICofferVault {
    function executePolicySpendFromOperator(
        uint64 vaultId,
        address agent,
        address recipient,
        euint64 encAmount,
        bytes32 memoHash
    ) external returns (euint64 executed, ebool approved, uint64 receiptId);

    function getVaultOwnerAndReveal(uint64 vaultId, address agent)
        external
        view
        returns (address owner, bool revealToAgent);
}

/// @title CofferRFQ
/// @notice Homomorphic two-sided sealed RFQ & agent settlement desk.
/// @dev Computes `dealClears = (maxBid >= askPrice) && vaultPolicyApproved` and settles at the
///      overflow-free encrypted midpoint `floor((maxBid + askPrice) / 2)` atomically through
///      CofferVault's blind FHE firewall, leaving non-clearing reservation prices encrypted forever.
contract CofferRFQ is ZamaBscConfig, ReentrancyGuard {
    // -------------------------------------------------------------------------
    // Errors
    // -------------------------------------------------------------------------

    error ZeroAddress();
    error InvalidTtl();
    error InvalidVendor();
    error InvalidQuote();
    error NotVendor();
    error QuoteAlreadySettled();
    error QuoteAlreadyCancelled();
    error QuoteExpired();
    error VaultMismatch();
    error InvalidVaultId();
    error QuoteNotSettled();
    error UnauthorizedAuditorGrant();

    // -------------------------------------------------------------------------
    // Types
    // -------------------------------------------------------------------------

    struct SealedQuote {
        uint64 quoteId;
        uint64 vaultId;
        uint64 filledVaultId;
        uint64 receiptId;
        address vendor;
        address filledBy;
        uint64 createdAt;
        uint64 expiresAt;
        uint64 settledAt;
        bool settled;
        bool cancelled;
        string title;
        string summary;
        bytes32 specHash;
        euint64 encAskPrice;
        euint64 encMaxBid;
        euint64 encClearedPrice;
        ebool encCleared;
    }

    // -------------------------------------------------------------------------
    // Events
    // -------------------------------------------------------------------------

    event QuoteCreated(
        uint64 indexed quoteId,
        uint64 indexed vaultId,
        address indexed vendor,
        uint64 expiresAt,
        string title,
        bytes32 specHash
    );
    event QuoteCancelled(uint64 indexed quoteId, address indexed vendor);
    event QuoteSettled(
        uint64 indexed quoteId,
        uint64 indexed vaultId,
        address indexed agent,
        address vendor,
        uint64 receiptId,
        bytes32 encClearedHandle,
        bytes32 encClearedPriceHandle
    );
    event QuoteAuditorGranted(uint64 indexed quoteId, address indexed auditor, address indexed grantedBy);

    // -------------------------------------------------------------------------
    // Storage
    // -------------------------------------------------------------------------

    uint64 public constant MAX_TTL = 365 days;

    ICofferVault public immutable VAULT;
    uint64 public quoteCount;

    mapping(uint64 quoteId => SealedQuote) private _quotes;
    mapping(address vendor => uint64[]) private _vendorQuoteIds;

    // -------------------------------------------------------------------------
    // Constructor
    // -------------------------------------------------------------------------

    constructor(address vault) {
        if (vault == address(0)) revert ZeroAddress();
        VAULT = ICofferVault(vault);
    }

    // -------------------------------------------------------------------------
    // Sealed Quote Lifecycle
    // -------------------------------------------------------------------------

    /// @notice Vendor posts an encrypted ask price (`euint64`) targeting a specific vault or open RFQ (`vaultId = 0`).
    function createQuote(
        uint64 vaultId,
        uint64 ttlSeconds,
        string calldata title,
        string calldata summary,
        bytes32 specHash,
        externalEuint64 encAskPrice,
        bytes calldata inputProof
    ) external returns (uint64 quoteId) {
        if (ttlSeconds == 0 || ttlSeconds > MAX_TTL) revert InvalidTtl();
        if (msg.sender == address(VAULT)) revert InvalidVendor();

        quoteId = ++quoteCount;
        SealedQuote storage q = _quotes[quoteId];
        q.quoteId = quoteId;
        q.vaultId = vaultId;
        q.vendor = msg.sender;
        q.createdAt = uint64(block.timestamp);
        q.expiresAt = uint64(block.timestamp) + ttlSeconds;
        q.title = title;
        q.summary = summary;
        q.specHash = specHash;
        {
            euint64 ask = FHE.fromExternal(encAskPrice, inputProof);
            Impl.allow(euint64.unwrap(ask), address(this));
            Impl.allow(euint64.unwrap(ask), msg.sender);
            q.encAskPrice = ask;
        }

        _vendorQuoteIds[msg.sender].push(quoteId);
        emit QuoteCreated(quoteId, vaultId, msg.sender, q.expiresAt, title, specHash);
    }

    /// @notice Vendor cancels an open, unsettled sealed quote.
    function cancelQuote(uint64 quoteId) external {
        SealedQuote storage q = _quotes[quoteId];
        if (q.vendor == address(0)) revert InvalidQuote();
        if (q.vendor != msg.sender) revert NotVendor();
        if (q.settled) revert QuoteAlreadySettled();
        if (q.cancelled) revert QuoteAlreadyCancelled();

        q.cancelled = true;
        emit QuoteCancelled(quoteId, msg.sender);
    }

    /// @notice Agent submits an encrypted max bid (`euint64`); settles atomically at the overflow-free
    ///         encrypted midpoint iff `maxBid >= askPrice` AND the vault's 4-rule blind FHE policy approves.
    /// @dev One-shot settlement marks `q.settled = true` unconditionally to prevent repeated probing
    ///      (binary-search oracle attacks) on the vendor's encrypted ask price.
    function fillQuote(uint64 quoteId, uint64 vaultId, externalEuint64 encMaxBid, bytes calldata inputProof)
        external
        nonReentrant
        returns (uint64 receiptId)
    {
        SealedQuote storage q = _quotes[quoteId];
        if (q.vendor == address(0)) revert InvalidQuote();
        if (q.settled) revert QuoteAlreadySettled();
        if (q.cancelled) revert QuoteAlreadyCancelled();
        if (block.timestamp > q.expiresAt) revert QuoteExpired();
        if (vaultId == 0) revert InvalidVaultId();
        if (q.vaultId != 0 && q.vaultId != vaultId) revert VaultMismatch();

        euint64 maxBid = FHE.fromExternal(encMaxBid, inputProof);
        ebool priceMatch;
        euint64 candidateSpend;
        {
            euint64 ask = q.encAskPrice;
            // Homomorphic two-sided match + overflow-free floor((maxBid + ask) / 2)
            // Identity: floor((a + b) / 2) = (a & b) + ((a ^ b) >> 1) for all uint64 a, b
            priceMatch = FHE.ge(maxBid, ask);
            euint64 midpoint = FHE.add(FHE.and(maxBid, ask), FHE.shr(FHE.xor(maxBid, ask), 1));
            candidateSpend = FHE.select(priceMatch, midpoint, FHE.asEuint64(0));
        }

        // Mark settled before external call (CEI + one-shot anti-oracle guarantee)
        q.settled = true;
        q.filledVaultId = vaultId;
        q.filledBy = msg.sender;
        q.settledAt = uint64(block.timestamp);

        Impl.allowTransient(euint64.unwrap(candidateSpend), address(VAULT));
        (euint64 executed, ebool policyApproved, uint64 rId) =
            VAULT.executePolicySpendFromOperator(vaultId, msg.sender, q.vendor, candidateSpend, q.specHash);

        ebool cleared = FHE.and(priceMatch, policyApproved);
        q.receiptId = rId;
        q.encMaxBid = maxBid;
        q.encClearedPrice = executed;
        q.encCleared = cleared;

        _grantSettlementAcl(q, vaultId, msg.sender);

        receiptId = rId;
        emit QuoteSettled(
            quoteId, vaultId, msg.sender, q.vendor, rId, ebool.unwrap(cleared), euint64.unwrap(executed)
        );
    }

    function _grantSettlementAcl(SealedQuote storage q, uint64 vaultId, address agent) private {
        (address vaultOwner, bool revealToAgent) = VAULT.getVaultOwnerAndReveal(vaultId, agent);

        bytes32 maxBidHandle = euint64.unwrap(q.encMaxBid);
        bytes32 clearedHandle = ebool.unwrap(q.encCleared);
        bytes32 clearedPriceHandle = euint64.unwrap(q.encClearedPrice);

        // Max bid stays private to buyer side (agent + vault owner), NEVER disclosed to vendor
        Impl.allow(maxBidHandle, address(this));
        Impl.allow(maxBidHandle, agent);
        if (vaultOwner != agent) {
            Impl.allow(maxBidHandle, vaultOwner);
        }

        // Clearing outcome & midpoint price disclosed to vault owner + vendor, and agent only if policy allows
        Impl.allow(clearedHandle, address(this));
        Impl.allow(clearedPriceHandle, address(this));
        Impl.allow(clearedHandle, vaultOwner);
        Impl.allow(clearedPriceHandle, vaultOwner);

        address vendor = q.vendor;
        if (vendor != vaultOwner) {
            Impl.allow(clearedHandle, vendor);
            Impl.allow(clearedPriceHandle, vendor);
        }
        if (revealToAgent && agent != vaultOwner && agent != vendor) {
            Impl.allow(clearedHandle, agent);
            Impl.allow(clearedPriceHandle, agent);
        }
    }

    /// @notice Grants an auditor read access to the settled clearing outcome (`encCleared`, `encClearedPrice`)
    ///         without exposing either party's underlying reservation price (`encAskPrice` or `encMaxBid`).
    function grantClearedQuoteAuditor(uint64 quoteId, address auditor) external {
        if (auditor == address(0)) revert ZeroAddress();
        SealedQuote storage q = _quotes[quoteId];
        if (q.vendor == address(0)) revert InvalidQuote();
        if (!q.settled) revert QuoteNotSettled();

        (address vaultOwner,) = VAULT.getVaultOwnerAndReveal(q.filledVaultId, q.filledBy);
        if (msg.sender != vaultOwner && msg.sender != q.vendor) revert UnauthorizedAuditorGrant();

        Impl.allow(ebool.unwrap(q.encCleared), auditor);
        Impl.allow(euint64.unwrap(q.encClearedPrice), auditor);
        emit QuoteAuditorGranted(quoteId, auditor, msg.sender);
    }

    // -------------------------------------------------------------------------
    // View Functions
    // -------------------------------------------------------------------------

    function getQuote(uint64 quoteId) external view returns (SealedQuote memory) {
        return _quotes[quoteId];
    }

    function getVendorQuoteIds(address vendor) external view returns (uint64[] memory) {
        return _vendorQuoteIds[vendor];
    }
}
