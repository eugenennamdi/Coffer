// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {Impl} from "@fhevm/solidity/lib/Impl.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC7984} from "./IERC7984.sol";

/// @title CofferVault
/// @notice Confidential AI Agent Treasury with a 4-rule blind FHE policy firewall,
///         1-bit KMS solvency certificates, and scoped auditor view keys over ERC-7984 cUSDC.
/// @dev Ownerless, immutable, zero-fee protocol. Over-limit agent spends resolve obliviously
///      to encrypted 0 via FHE.select without reverting or leaking which guardrail triggered.
contract CofferVault is ZamaBscConfig, ReentrancyGuard {
    // -------------------------------------------------------------------------
    // Errors
    // -------------------------------------------------------------------------

    error ZeroAddress();
    error InvalidVault();
    error NotVaultOwner();
    error InvalidAgent();
    error InvalidRecipient();
    error InvalidEpochDuration();
    error AgentNotEnabled();
    error PolicyNotInitialized();
    error UnauthorizedOperator();
    error UnauthorizedCiphertext();
    error UnauthorizedSolvencyRequester();
    error NoPendingSolvencyProof();
    error InvalidReceipt();

    // -------------------------------------------------------------------------
    // Types
    // -------------------------------------------------------------------------

    struct Vault {
        address owner;
        bool active;
        uint32 receiptCount;
        uint64 createdAt;
        string label;
        euint64 encBalance;
        euint64 encTotalSpent;
        // 1-Bit KMS Solvency Certificate state
        bool solvencyPending;
        uint64 pendingThreshold;
        ebool pendingSolventHandle;
        uint64 certifiedThreshold;
        bool certifiedSolvent;
        uint64 certifiedAt;
    }

    struct AgentPolicy {
        bool enabled;
        bool revealStatusToAgent;
        uint64 epochDuration;
        uint64 currentEpochId;
        euint64 encPerTxLimit;
        euint64 encEpochLimit;
        euint64 encTotalAllowance;
        euint64 encMinTreasuryFloor;
        euint64 encSpentInEpoch;
        euint64 encSpentTotal;
    }

    struct SpendReceipt {
        uint64 receiptId;
        uint64 vaultId;
        address agent;
        address recipient;
        uint64 timestamp;
        bytes32 memoHash;
        euint64 encRequested;
        euint64 encExecuted;
        ebool encApproved;
    }

    // -------------------------------------------------------------------------
    // Events
    // -------------------------------------------------------------------------

    event VaultCreated(uint64 indexed vaultId, address indexed owner, string label);
    event Deposited(uint64 indexed vaultId, address indexed depositor, bytes32 encReceivedHandle);
    event Withdrawn(uint64 indexed vaultId, address indexed owner, bytes32 encActualHandle);
    event AgentPolicySet(
        uint64 indexed vaultId,
        address indexed agent,
        uint64 epochDuration,
        bool revealStatusToAgent
    );
    event AgentRevoked(uint64 indexed vaultId, address indexed agent);
    event AgentSpendReset(uint64 indexed vaultId, address indexed agent);
    event RfqOperatorSet(uint64 indexed vaultId, address indexed operator, bool approved);
    event AgentSpendExecuted(
        uint64 indexed receiptId,
        uint64 indexed vaultId,
        address indexed agent,
        address recipient,
        bytes32 memoHash,
        bool viaOperator
    );
    event SolvencyProofRequested(
        uint64 indexed vaultId,
        uint64 thresholdAtomic,
        bytes32 solventHandle,
        address indexed requester
    );
    event SolvencyProofFinalized(
        uint64 indexed vaultId,
        uint64 certifiedThreshold,
        bool certifiedSolvent,
        uint64 certifiedAt
    );
    event BalanceAuditorGranted(
        uint64 indexed vaultId,
        address indexed auditor,
        bytes32 balanceHandle,
        bytes32 totalSpentHandle
    );
    event ReceiptAuditorGranted(uint64 indexed vaultId, uint64 indexed receiptId, address indexed auditor);
    event PolicyAuditorGranted(uint64 indexed vaultId, address indexed agent, address indexed auditor);

    // -------------------------------------------------------------------------
    // Storage
    // -------------------------------------------------------------------------

    IERC7984 public immutable CUSDC;

    uint64 public vaultCount;
    uint64 public receiptCount;

    mapping(uint64 vaultId => Vault) private _vaults;
    mapping(uint64 vaultId => mapping(address agent => AgentPolicy)) private _policies;
    mapping(uint64 receiptId => SpendReceipt) private _receipts;
    mapping(uint64 vaultId => mapping(address operator => bool)) public rfqOperators;

    mapping(address owner => uint64[]) private _ownerVaultIds;
    mapping(uint64 vaultId => uint64[]) private _vaultReceiptIds;
    mapping(uint64 vaultId => address[]) private _vaultAgents;
    mapping(uint64 vaultId => mapping(address agent => bool)) private _agentKnown;

    // -------------------------------------------------------------------------
    // Constructor
    // -------------------------------------------------------------------------

    constructor(address cusdc) {
        if (cusdc == address(0)) revert ZeroAddress();
        CUSDC = IERC7984(cusdc);
    }

    // -------------------------------------------------------------------------
    // Vault Lifecycle
    // -------------------------------------------------------------------------

    /// @notice Creates a new confidential treasury vault owned by `msg.sender`.
    function createVault(string calldata label) external returns (uint64 vaultId) {
        vaultId = _createVault(label);
    }

    /// @notice Creates a vault and authorizes an RFQ operator in a single transaction.
    function createVaultWithOperator(string calldata label, address operator) external returns (uint64 vaultId) {
        if (operator == address(0)) revert ZeroAddress();
        vaultId = _createVault(label);
        rfqOperators[vaultId][operator] = true;
        emit RfqOperatorSet(vaultId, operator, true);
    }

    function _createVault(string calldata label) private returns (uint64 vaultId) {
        vaultId = ++vaultCount;
        euint64 zero = FHE.asEuint64(0);
        bytes32 zeroHandle = euint64.unwrap(zero);
        _allowOwner(zeroHandle, msg.sender);

        Vault storage v = _vaults[vaultId];
        v.owner = msg.sender;
        v.active = true;
        v.createdAt = uint64(block.timestamp);
        v.label = label;
        v.encBalance = zero;
        v.encTotalSpent = zero;

        _ownerVaultIds[msg.sender].push(vaultId);
        emit VaultCreated(vaultId, msg.sender, label);
    }

    /// @notice Deposits encrypted ERC-7984 cUSDC into an active vault.
    /// @dev Credits strictly the actual `received` handle returned by `CUSDC.confidentialTransferFrom`,
    ///      defeating ERC-7984 silent-zero deposit inflation attacks.
    function deposit(uint64 vaultId, externalEuint64 encAmount, bytes calldata inputProof) external nonReentrant {
        Vault storage v = _requireActiveVault(vaultId);
        euint64 amt = FHE.fromExternal(encAmount, inputProof);
        Impl.allowTransient(euint64.unwrap(amt), address(CUSDC));

        euint64 received = CUSDC.confidentialTransferFrom(msg.sender, address(this), amt);
        euint64 nextBalance = FHE.add(v.encBalance, received);
        v.encBalance = nextBalance;
        if (v.solvencyPending) v.solvencyPending = false;

        _allowOwner(euint64.unwrap(nextBalance), v.owner);
        emit Deposited(vaultId, msg.sender, euint64.unwrap(received));
    }

    /// @notice Owner withdraws encrypted cUSDC from the vault; over-withdrawals resolve obliviously to 0.
    function withdraw(uint64 vaultId, externalEuint64 encAmount, bytes calldata inputProof) external nonReentrant {
        Vault storage v = _requireVaultOwner(vaultId);
        euint64 amt = FHE.fromExternal(encAmount, inputProof);

        ebool enough = FHE.ge(v.encBalance, amt);
        euint64 actual = FHE.select(enough, amt, FHE.asEuint64(0));
        euint64 nextBalance = FHE.sub(v.encBalance, actual);

        v.encBalance = nextBalance;
        if (v.solvencyPending) v.solvencyPending = false;

        _allowOwner(euint64.unwrap(nextBalance), v.owner);
        Impl.allowTransient(euint64.unwrap(actual), address(CUSDC));
        CUSDC.confidentialTransfer(v.owner, actual);

        emit Withdrawn(vaultId, v.owner, euint64.unwrap(actual));
    }

    // -------------------------------------------------------------------------
    // Blind FHE Agent Policy Firewall
    // -------------------------------------------------------------------------

    /// @notice Configures all 4 encrypted spending guardrails for an agent in one batched input proof.
    /// @dev Owner may self-delegate (`agent == msg.sender`) for 1-wallet testing without bypassing the firewall.
    ///      The agent NEVER receives ACL permissions on the policy limits or spent counters.
    function setAgentPolicy(
        uint64 vaultId,
        address agent,
        uint64 epochDuration,
        bool revealStatusToAgent,
        externalEuint64 perTx,
        externalEuint64 epochLim,
        externalEuint64 totalLim,
        externalEuint64 floorLim,
        bytes calldata inputProof
    ) external {
        Vault storage v = _requireVaultOwner(vaultId);
        if (agent == address(0) || agent == address(this)) revert InvalidAgent();
        if (epochDuration == 0) revert InvalidEpochDuration();

        {
            AgentPolicy storage p = _policies[vaultId][agent];
            address owner = v.owner;
            p.enabled = true;
            p.revealStatusToAgent = revealStatusToAgent;
            p.encPerTxLimit = _importAndAllow(perTx, inputProof, owner);
            p.encEpochLimit = _importAndAllow(epochLim, inputProof, owner);
            p.encTotalAllowance = _importAndAllow(totalLim, inputProof, owner);
            p.encMinTreasuryFloor = _importAndAllow(floorLim, inputProof, owner);
            _syncPolicyEpoch(p, owner, epochDuration);
        }

        if (!_agentKnown[vaultId][agent]) {
            _agentKnown[vaultId][agent] = true;
            _vaultAgents[vaultId].push(agent);
        }

        emit AgentPolicySet(vaultId, agent, epochDuration, revealStatusToAgent);
    }

    function _syncPolicyEpoch(AgentPolicy storage p, address owner, uint64 epochDuration) private {
        uint64 nowEpoch = uint64(block.timestamp / epochDuration);
        if (!FHE.isInitialized(p.encSpentTotal)) {
            euint64 zero = FHE.asEuint64(0);
            _allowOwner(euint64.unwrap(zero), owner);
            p.encSpentTotal = zero;
            p.encSpentInEpoch = zero;
            p.currentEpochId = nowEpoch;
        } else if (p.epochDuration != epochDuration || nowEpoch > p.currentEpochId) {
            euint64 zero = FHE.asEuint64(0);
            _allowOwner(euint64.unwrap(zero), owner);
            p.encSpentInEpoch = zero;
            p.currentEpochId = nowEpoch;
        }
        p.epochDuration = epochDuration;
    }

    /// @notice Immediately disables an agent from spending or settling RFQs on this vault.
    function revokeAgent(uint64 vaultId, address agent) external {
        _requireVaultOwner(vaultId);
        _policies[vaultId][agent].enabled = false;
        emit AgentRevoked(vaultId, agent);
    }

    /// @notice Resets an agent's encrypted epoch and lifetime spent counters back to encrypted 0.
    function resetAgentSpend(uint64 vaultId, address agent) external {
        Vault storage v = _requireVaultOwner(vaultId);
        AgentPolicy storage p = _policies[vaultId][agent];
        if (!FHE.isInitialized(p.encSpentTotal)) revert PolicyNotInitialized();

        euint64 zero = FHE.asEuint64(0);
        _allowOwner(euint64.unwrap(zero), v.owner);
        p.encSpentInEpoch = zero;
        p.encSpentTotal = zero;
        if (p.epochDuration > 0) {
            p.currentEpochId = uint64(block.timestamp / p.epochDuration);
        }

        emit AgentSpendReset(vaultId, agent);
    }

    /// @notice Authorizes or revokes an external operator contract (e.g., CofferRFQ) for a vault.
    function setRfqOperator(uint64 vaultId, address operator, bool approved) external {
        _requireVaultOwner(vaultId);
        if (operator == address(0)) revert ZeroAddress();
        rfqOperators[vaultId][operator] = approved;
        emit RfqOperatorSet(vaultId, operator, approved);
    }

    // -------------------------------------------------------------------------
    // Oblivious Agent Spend & Composable RFQ Hook
    // -------------------------------------------------------------------------

    /// @notice Executes an encrypted spend through the vault's 4-rule blind FHE policy firewall.
    /// @dev Over-limit spends transfer encrypted 0 without reverting or revealing any policy bound.
    function agentSpend(
        uint64 vaultId,
        address recipient,
        externalEuint64 encAmount,
        bytes calldata inputProof,
        bytes32 memoHash
    ) external nonReentrant returns (uint64 receiptId) {
        euint64 req = FHE.fromExternal(encAmount, inputProof);
        (,, receiptId) = _executePolicySpend(vaultId, msg.sender, recipient, req, memoHash, false);
    }

    /// @notice Composable hook allowing an owner-approved operator (CofferRFQ) to settle an already-computed
    ///         encrypted amount atomically through the vault's blind FHE policy firewall.
    function executePolicySpendFromOperator(
        uint64 vaultId,
        address agent,
        address recipient,
        euint64 encAmount,
        bytes32 memoHash
    ) external nonReentrant returns (euint64 executed, ebool approved, uint64 receiptId) {
        if (!rfqOperators[vaultId][msg.sender]) revert UnauthorizedOperator();
        bytes32 amtHandle = euint64.unwrap(encAmount);
        if (amtHandle == bytes32(0) || !Impl.isAllowed(amtHandle, msg.sender)) {
            revert UnauthorizedCiphertext();
        }

        (executed, approved, receiptId) = _executePolicySpend(vaultId, agent, recipient, encAmount, memoHash, true);
        // Grant persistent ACL to operator so it can persist results and delegate ACL to settlement parties.
        Impl.allow(euint64.unwrap(executed), msg.sender);
        Impl.allow(ebool.unwrap(approved), msg.sender);
    }

    function _executePolicySpend(
        uint64 vaultId,
        address agent,
        address recipient,
        euint64 req,
        bytes32 memoHash,
        bool viaOperator
    ) private returns (euint64 actual, ebool approved, uint64 receiptId) {
        Vault storage v = _requireActiveVault(vaultId);
        if (recipient == address(0) || recipient == address(this)) revert InvalidRecipient();

        AgentPolicy storage p = _policies[vaultId][agent];
        if (!p.enabled) revert AgentNotEnabled();

        (actual, approved) = _evaluateAndApplyPolicy(v, p, req);

        // Record receipt before external transfer (Checks-Effects-Interactions).
        // For RFQ operator settlements, store `actual` as encRequested so a non-clearing quote
        // never reveals a vendor's midpoint/ask price even to the vault owner.
        receiptId = _recordReceipt(
            v,
            p.revealStatusToAgent,
            vaultId,
            agent,
            recipient,
            memoHash,
            viaOperator ? actual : req,
            actual,
            approved,
            viaOperator
        );

        // Atomic confidential ERC-7984 transfer (transfers encrypted 0 when rejected)
        Impl.allowTransient(euint64.unwrap(actual), address(CUSDC));
        CUSDC.confidentialTransfer(recipient, actual);

        emit AgentSpendExecuted(receiptId, vaultId, agent, recipient, memoHash, viaOperator);
    }

    function _evaluateAndApplyPolicy(Vault storage v, AgentPolicy storage p, euint64 req)
        private
        returns (euint64 actual, ebool approved)
    {
        // Lazy epoch reset
        euint64 spentEpoch = p.encSpentInEpoch;
        {
            uint64 nowEpoch = uint64(block.timestamp / p.epochDuration);
            if (nowEpoch > p.currentEpochId) {
                spentEpoch = FHE.asEuint64(0);
                p.currentEpochId = nowEpoch;
            }
        }

        // Overflow-safe 4-rule FHE policy evaluation (minimal HCU):
        // 1. candBalance = balance - req; (balance >= req && candBalance >= floor) <=> floor + req <= balance over Z
        // 2. Invariant 0 <= spentEpoch <= spentTotal holds across all state transitions, so
        //    noOvTotal (nextTotal >= spentTotal) mathematically guarantees nextEpoch cannot overflow uint64.
        euint64 candBalance = FHE.sub(v.encBalance, req);
        euint64 nextEpoch = FHE.add(spentEpoch, req);
        euint64 nextTotal = FHE.add(p.encSpentTotal, req);
        {
            ebool okLeft = FHE.and(FHE.le(req, p.encPerTxLimit), FHE.le(nextEpoch, p.encEpochLimit));
            ebool okTotal = FHE.and(FHE.ge(nextTotal, p.encSpentTotal), FHE.le(nextTotal, p.encTotalAllowance));
            ebool okFloor = FHE.and(FHE.ge(v.encBalance, req), FHE.ge(candBalance, p.encMinTreasuryFloor));
            approved = FHE.and(okLeft, FHE.and(okTotal, okFloor));
        }

        actual = FHE.select(approved, req, FHE.asEuint64(0));

        // Oblivious state updates (reuse candBalance/nextEpoch/nextTotal with cheap FHE.select)
        address owner = v.owner;
        v.encBalance = _selectAndAllow(approved, candBalance, v.encBalance, owner);
        p.encSpentInEpoch = _selectAndAllow(approved, nextEpoch, spentEpoch, owner);
        p.encSpentTotal = _selectAndAllow(approved, nextTotal, p.encSpentTotal, owner);
        euint64 newVaultSpent = FHE.add(v.encTotalSpent, actual);
        v.encTotalSpent = newVaultSpent;
        _allowOwner(euint64.unwrap(newVaultSpent), owner);
        if (v.solvencyPending) v.solvencyPending = false;
    }

    function _selectAndAllow(ebool cond, euint64 ifTrue, euint64 ifFalse, address owner) private returns (euint64 res) {
        res = FHE.select(cond, ifTrue, ifFalse);
        _allowOwner(euint64.unwrap(res), owner);
    }

    function _recordReceipt(
        Vault storage v,
        bool revealStatusToAgent,
        uint64 vaultId,
        address agent,
        address recipient,
        bytes32 memoHash,
        euint64 recordedReq,
        euint64 actual,
        ebool approved,
        bool viaOperator
    ) private returns (uint64 receiptId) {
        receiptId = ++receiptCount;
        v.receiptCount += 1;

        SpendReceipt storage r = _receipts[receiptId];
        r.receiptId = receiptId;
        r.vaultId = vaultId;
        r.agent = agent;
        r.recipient = recipient;
        r.timestamp = uint64(block.timestamp);
        r.memoHash = memoHash;
        r.encRequested = recordedReq;
        r.encExecuted = actual;
        r.encApproved = approved;
        _vaultReceiptIds[vaultId].push(receiptId);

        address owner = v.owner;
        bytes32 reqHandle = euint64.unwrap(recordedReq);
        bytes32 actualHandle = euint64.unwrap(actual);
        bytes32 approvedHandle = ebool.unwrap(approved);

        _allowOwner(reqHandle, owner);
        _allowOwner(actualHandle, owner);
        _allowOwner(approvedHandle, owner);

        // Recipient may inspect executed payout only (never requested amount or policy approval bit)
        if (recipient != owner) {
            Impl.allow(actualHandle, recipient);
        }

        // Agent receives ACL on encApproved ONLY if owner explicitly enabled revealStatusToAgent
        if (agent != owner) {
            if (!viaOperator) {
                Impl.allow(reqHandle, agent);
            }
            if (revealStatusToAgent) {
                Impl.allow(approvedHandle, agent);
            }
        }
    }

    // -------------------------------------------------------------------------
    // Selective Disclosure Dial 1: 1-Bit KMS Solvency Certificate
    // -------------------------------------------------------------------------

    /// @notice Marks ONLY the 1-bit boolean `vaultBalance >= thresholdAtomic` as publicly decryptable.
    /// @dev Never exposes the vault's raw encrypted balance.
    function requestSolvencyProof(uint64 vaultId, uint64 thresholdAtomic) external returns (ebool solventHandle) {
        Vault storage v = _requireActiveVault(vaultId);
        if (msg.sender != v.owner && !_policies[vaultId][msg.sender].enabled) {
            revert UnauthorizedSolvencyRequester();
        }

        solventHandle = FHE.ge(v.encBalance, thresholdAtomic);
        bytes32 handle = ebool.unwrap(solventHandle);
        Impl.allow(handle, address(this));
        Impl.makePubliclyDecryptable(handle);

        v.solvencyPending = true;
        v.pendingThreshold = thresholdAtomic;
        v.pendingSolventHandle = solventHandle;

        emit SolvencyProofRequested(vaultId, thresholdAtomic, handle, msg.sender);
    }

    /// @notice Permissionlessly verifies Zama KMS signatures on the 1-bit solvency handle and certifies it on-chain.
    function finalizeSolvencyProof(uint64 vaultId, bool clearSolvent, bytes calldata decryptionProof) external {
        Vault storage v = _requireActiveVault(vaultId);
        if (!v.solvencyPending) revert NoPendingSolvencyProof();

        bytes32[] memory handles = new bytes32[](1);
        handles[0] = ebool.unwrap(v.pendingSolventHandle);
        FHE.checkSignatures(handles, abi.encode(clearSolvent), decryptionProof);

        v.solvencyPending = false;
        v.certifiedThreshold = v.pendingThreshold;
        v.certifiedSolvent = clearSolvent;
        v.certifiedAt = uint64(block.timestamp);

        emit SolvencyProofFinalized(vaultId, v.certifiedThreshold, clearSolvent, v.certifiedAt);
    }

    // -------------------------------------------------------------------------
    // Selective Disclosure Dial 2: Scoped Auditor / CFO View Keys
    // -------------------------------------------------------------------------

    /// @notice Grants an auditor Zama ACL decryption access to the vault's current encrypted balance & total spent.
    function grantBalanceAuditor(uint64 vaultId, address auditor) external {
        Vault storage v = _requireVaultOwner(vaultId);
        if (auditor == address(0)) revert ZeroAddress();

        bytes32 balHandle = euint64.unwrap(v.encBalance);
        bytes32 spentHandle = euint64.unwrap(v.encTotalSpent);
        Impl.allow(balHandle, auditor);
        Impl.allow(spentHandle, auditor);

        emit BalanceAuditorGranted(vaultId, auditor, balHandle, spentHandle);
    }

    /// @notice Grants an auditor Zama ACL decryption access to a single spend receipt.
    function grantReceiptAuditor(uint64 receiptId, address auditor) external {
        if (auditor == address(0)) revert ZeroAddress();
        SpendReceipt storage r = _receipts[receiptId];
        if (r.receiptId == 0) revert InvalidReceipt();
        _requireVaultOwner(r.vaultId);

        Impl.allow(euint64.unwrap(r.encRequested), auditor);
        Impl.allow(euint64.unwrap(r.encExecuted), auditor);
        Impl.allow(ebool.unwrap(r.encApproved), auditor);

        emit ReceiptAuditorGranted(r.vaultId, receiptId, auditor);
    }

    /// @notice Grants an auditor Zama ACL decryption access to an agent's 4 policy limits & 2 spend counters.
    function grantPolicyAuditor(uint64 vaultId, address agent, address auditor) external {
        _requireVaultOwner(vaultId);
        if (auditor == address(0)) revert ZeroAddress();

        AgentPolicy storage p = _policies[vaultId][agent];
        if (!FHE.isInitialized(p.encSpentTotal)) revert PolicyNotInitialized();

        Impl.allow(euint64.unwrap(p.encPerTxLimit), auditor);
        Impl.allow(euint64.unwrap(p.encEpochLimit), auditor);
        Impl.allow(euint64.unwrap(p.encTotalAllowance), auditor);
        Impl.allow(euint64.unwrap(p.encMinTreasuryFloor), auditor);
        Impl.allow(euint64.unwrap(p.encSpentInEpoch), auditor);
        Impl.allow(euint64.unwrap(p.encSpentTotal), auditor);

        emit PolicyAuditorGranted(vaultId, agent, auditor);
    }

    // -------------------------------------------------------------------------
    // View Functions
    // -------------------------------------------------------------------------

    function getVault(uint64 vaultId) external view returns (Vault memory) {
        return _vaults[vaultId];
    }

    function getAgentPolicy(uint64 vaultId, address agent) external view returns (AgentPolicy memory) {
        return _policies[vaultId][agent];
    }

    function getReceipt(uint64 receiptId) external view returns (SpendReceipt memory) {
        return _receipts[receiptId];
    }

    function getOwnerVaultIds(address owner) external view returns (uint64[] memory) {
        return _ownerVaultIds[owner];
    }

    function getVaultReceiptIds(uint64 vaultId) external view returns (uint64[] memory) {
        return _vaultReceiptIds[vaultId];
    }

    function getVaultAgents(uint64 vaultId) external view returns (address[] memory) {
        return _vaultAgents[vaultId];
    }

    function getVaultOwnerAndReveal(uint64 vaultId, address agent)
        external
        view
        returns (address owner, bool revealToAgent)
    {
        Vault storage v = _vaults[vaultId];
        owner = v.owner;
        revealToAgent = _policies[vaultId][agent].revealStatusToAgent;
    }

    // -------------------------------------------------------------------------
    // Internal Helpers
    // -------------------------------------------------------------------------

    function _requireActiveVault(uint64 vaultId) private view returns (Vault storage v) {
        v = _vaults[vaultId];
        if (!v.active) revert InvalidVault();
    }

    function _requireVaultOwner(uint64 vaultId) private view returns (Vault storage v) {
        v = _vaults[vaultId];
        if (!v.active) revert InvalidVault();
        if (v.owner != msg.sender) revert NotVaultOwner();
    }

    function _importAndAllow(externalEuint64 extVal, bytes calldata inputProof, address owner)
        private
        returns (euint64 val)
    {
        val = FHE.fromExternal(extVal, inputProof);
        _allowOwner(euint64.unwrap(val), owner);
    }

    function _allowOwner(bytes32 handle, address owner) private {
        Impl.allow(handle, address(this));
        Impl.allow(handle, owner);
    }
}
