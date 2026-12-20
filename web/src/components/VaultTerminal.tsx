"use client";

import { useCallback, useEffect, useState } from "react";
import { useAccount, usePublicClient, useSwitchChain, useWriteContract } from "wagmi";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import { isAddress, keccak256, toHex } from "viem";
import {
  ArrowDownLeft,
  ArrowSquareOut,
  ArrowUpRight,
  CheckCircle,
  Eye,
  LockKey,
  Plus,
  ShieldCheck,
  ShieldWarning,
  Sliders,
  UserCircle,
  WarningOctagon,
} from "@phosphor-icons/react";
import { COFFER_VAULT_ABI, CUSDC_MOCK_ABI } from "@/lib/abis";
import {
  BSC_TESTNET_CHAIN_ID,
  BSC_TESTNET_GAS_PRICE,
  CONTRACTS,
  MAX_UINT48,
  SEEDED_RECEIPT_CONTEXT,
  txExplorerUrl,
} from "@/lib/contracts";
import { WalletReadinessBar } from "./WalletReadinessBar";
import {
  decodeDecryptedBigInt,
  decodeDecryptedBool,
  formatErrorMessage,
  formatTimestamp,
  formatUsdcAtomic,
  isZeroHandle,
  parseUsdcAtomic,
  shortenHex,
} from "@/lib/format";
import type { SerializedAgentPolicy, SerializedReceipt, SerializedVault } from "@/lib/onchain";

interface VaultTerminalProps {
  initialVaults: SerializedVault[];
  initialReceipts: SerializedReceipt[];
  initialCounts: { vaults: number; receipts: number; quotes: number };
}

interface DecryptedReceipt {
  requested: bigint;
  executed: bigint;
  approved: boolean;
}

interface DecryptedPolicy {
  perTx: bigint;
  epoch: bigint;
  total: bigint;
  floor: bigint;
  spentEpoch: bigint;
  spentTotal: bigint;
}

export function VaultTerminal({ initialVaults, initialReceipts, initialCounts }: VaultTerminalProps) {
  const { address, chainId, isConnected } = useAccount();
  const { openConnectModal } = useConnectModal();
  const { switchChainAsync } = useSwitchChain();
  const publicClient = usePublicClient({ chainId: BSC_TESTNET_CHAIN_ID });
  const { writeContractAsync } = useWriteContract();
  const sdk = useZamaSDK();

  const [vaults, setVaults] = useState<SerializedVault[]>(initialVaults);
  const [receipts, setReceipts] = useState<SerializedReceipt[]>(initialReceipts);
  const [counts, setCounts] = useState(initialCounts);
  const [selectedVaultId, setSelectedVaultId] = useState<number>(initialVaults[0]?.vaultId ?? 1);
  const [refreshing, setRefreshing] = useState(false);

  // Create vault drawer
  const [showCreateVault, setShowCreateVault] = useState(false);
  const [newVaultLabel, setNewVaultLabel] = useState("Autonomous Ops Treasury");

  // Capital Deposit / Withdraw
  const [capitalMode, setCapitalMode] = useState<"deposit" | "withdraw">("deposit");
  const [capitalAmount, setCapitalAmount] = useState("100");
  const [decryptedBalance, setDecryptedBalance] = useState<{ balance: bigint; totalSpent: bigint } | null>(null);

  // Policy Config
  const [agentAddress, setAgentAddress] = useState<string>(CONTRACTS.demoOwner);
  const [epochDuration, setEpochDuration] = useState<string>("86400");
  const [revealStatusToAgent, setRevealStatusToAgent] = useState<boolean>(true);
  const [perTxLimit, setPerTxLimit] = useState("20");
  const [epochLimit, setEpochLimit] = useState("50");
  const [totalAllowance, setTotalAllowance] = useState("150");
  const [reserveFloor, setReserveFloor] = useState("200");
  const [activePolicy, setActivePolicy] = useState<SerializedAgentPolicy | null>(null);
  const [decryptedPolicy, setDecryptedPolicy] = useState<DecryptedPolicy | null>(null);

  // Agent Execution & Prompt-Injection Simulator
  const [spendRecipient, setSpendRecipient] = useState<string>(CONTRACTS.demoVendor);
  const [spendAmount, setSpendAmount] = useState("15");
  const [spendMemo, setSpendMemo] = useState("coffer:inference-compute-batch");
  const [decryptedReceipts, setDecryptedReceipts] = useState<Record<number, DecryptedReceipt>>({});

  // Action feedback
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ kind: "ok" | "error" | "warn"; text: string; tx?: string } | null>(null);

  const selectedVault = vaults.find((v) => v.vaultId === selectedVaultId) ?? vaults[0] ?? null;
  const vaultReceipts = receipts.filter((r) => selectedVault && r.vaultId === selectedVault.vaultId);
  const isSelectedOwner = Boolean(
    address && selectedVault && selectedVault.owner.toLowerCase() === address.toLowerCase(),
  );

  // Default agent input to connected wallet when user connects
  useEffect(() => {
    if (address) {
      setAgentAddress(address);
    }
  }, [address]);

  // Clear local decrypted balance/policy when switching vaults
  useEffect(() => {
    setDecryptedBalance(null);
    setDecryptedPolicy(null);
  }, [selectedVaultId, address]);

  const refreshChainState = useCallback(async (preferVaultId?: number) => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setVaults(data.vaults ?? []);
      setReceipts(data.receipts ?? []);
      setCounts(data.counts ?? initialCounts);
      if (preferVaultId) {
        setSelectedVaultId(preferVaultId);
      }
    } finally {
      setRefreshing(false);
    }
  }, [initialCounts]);

  // Load selected agent's policy metadata when vault or agent changes
  useEffect(() => {
    if (!selectedVault || !publicClient) {
      setActivePolicy(null);
      return;
    }
    const targetAgent = isAddress(agentAddress) ? agentAddress : selectedVault.agents[0];
    if (!targetAgent || !isAddress(targetAgent)) {
      setActivePolicy(null);
      return;
    }
    let cancelled = false;
    publicClient
      .readContract({
        address: CONTRACTS.cofferVault,
        abi: COFFER_VAULT_ABI,
        functionName: "getAgentPolicy",
        args: [BigInt(selectedVault.vaultId), targetAgent as `0x${string}`],
      })
      .then((p) => {
        if (cancelled) return;
        setActivePolicy({
          vaultId: selectedVault.vaultId,
          agent: targetAgent as `0x${string}`,
          enabled: p.enabled,
          revealStatusToAgent: p.revealStatusToAgent,
          epochDuration: Number(p.epochDuration),
          currentEpochId: Number(p.currentEpochId),
          encPerTxLimit: p.encPerTxLimit,
          encEpochLimit: p.encEpochLimit,
          encTotalAllowance: p.encTotalAllowance,
          encMinTreasuryFloor: p.encMinTreasuryFloor,
          encSpentInEpoch: p.encSpentInEpoch,
          encSpentTotal: p.encSpentTotal,
        });
      })
      .catch(() => {
        if (!cancelled) setActivePolicy(null);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedVault, agentAddress, publicClient]);

  async function requireWallet() {
    if (!isConnected || !address || !publicClient) {
      openConnectModal?.();
      return null;
    }
    if (chainId !== BSC_TESTNET_CHAIN_ID) {
      await switchChainAsync({ chainId: BSC_TESTNET_CHAIN_ID });
    }
    return { address, writeContractAsync, publicClient };
  }

  async function handleCreateVault() {
    setBanner(null);
    try {
      const ctx = await requireWallet();
      if (!ctx) return;
      const { writeContractAsync: wc, publicClient: pc } = ctx;
      const label = newVaultLabel.trim() || "Confidential AI Treasury";
      setBusyAction("createVault");
      const hash = await wc({
        chainId: BSC_TESTNET_CHAIN_ID,
        address: CONTRACTS.cofferVault,
        abi: COFFER_VAULT_ABI,
        functionName: "createVaultWithOperator",
        args: [label, CONTRACTS.cofferRfq],
        gasPrice: BSC_TESTNET_GAS_PRICE,
      });
      await pc.waitForTransactionReceipt({ hash });
      const nextCount = await pc.readContract({
        address: CONTRACTS.cofferVault,
        abi: COFFER_VAULT_ABI,
        functionName: "vaultCount",
      });
      const newId = Number(nextCount);
      setShowCreateVault(false);
      await refreshChainState(newId);
      setBanner({
        kind: "ok",
        text: `Vault #${newId} ("${label}") created with CofferRFQ operator pre-authorized.`,
        tx: hash,
      });
    } catch (err) {
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCapitalAction() {
    if (!selectedVault) return;
    setBanner(null);
    try {
      const ctx = await requireWallet();
      if (!ctx) return;
      const { address: user, writeContractAsync: wc, publicClient: pc } = ctx;
      const atomic = parseUsdcAtomic(capitalAmount);
      if (atomic <= 0n) throw new Error("Enter an amount greater than 0.");

      setBusyAction(capitalMode);

      if (capitalMode === "deposit") {
        const isOp = await pc.readContract({
          address: CONTRACTS.cusdcMock,
          abi: CUSDC_MOCK_ABI,
          functionName: "isOperator",
          args: [user, CONTRACTS.cofferVault],
        });
        if (!isOp) {
          setBanner({ kind: "warn", text: "Enabling CofferVault ERC-7984 operator before deposit..." });
          const opHash = await wc({
        chainId: BSC_TESTNET_CHAIN_ID,
            address: CONTRACTS.cusdcMock,
            abi: CUSDC_MOCK_ABI,
            functionName: "setOperator",
            args: [CONTRACTS.cofferVault, MAX_UINT48],
            gasPrice: BSC_TESTNET_GAS_PRICE,
          });
          await pc.waitForTransactionReceipt({ hash: opHash });
        }
      }

      setBanner({ kind: "warn", text: "Encrypting euint64 amount with Zama FHEVM SDK..." });
      const enc = await sdk.encrypt({
        values: [{ type: "euint64", value: atomic }],
        contractAddress: CONTRACTS.cofferVault,
        userAddress: user,
      });

      const hash = await wc({
        chainId: BSC_TESTNET_CHAIN_ID,
        address: CONTRACTS.cofferVault,
        abi: COFFER_VAULT_ABI,
        functionName: capitalMode,
        args: [BigInt(selectedVault.vaultId), enc.encryptedValues[0], enc.inputProof],
        gasPrice: BSC_TESTNET_GAS_PRICE,
      });
      await pc.waitForTransactionReceipt({ hash });
      setDecryptedBalance(null);
      await refreshChainState(selectedVault.vaultId);
      setBanner({
        kind: "ok",
        text:
          capitalMode === "deposit"
            ? `Encrypted deposit of $${formatUsdcAtomic(atomic)} cUSDC settled into Vault #${selectedVault.vaultId}.`
            : `Encrypted withdrawal of $${formatUsdcAtomic(atomic)} cUSDC processed (over-withdrawals resolve to $0.00).`,
        tx: hash,
      });
    } catch (err) {
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDecryptVaultBalance() {
    if (!selectedVault) return;
    setBanner(null);
    try {
      const ctx = await requireWallet();
      if (!ctx) return;
      setBusyAction("decryptBalance");
      const res = await sdk.decryption.decryptValues([
        { encryptedValue: selectedVault.encBalance, contractAddress: CONTRACTS.cofferVault },
        { encryptedValue: selectedVault.encTotalSpent, contractAddress: CONTRACTS.cofferVault },
      ]);
      setDecryptedBalance({
        balance: decodeDecryptedBigInt(res[selectedVault.encBalance]),
        totalSpent: decodeDecryptedBigInt(res[selectedVault.encTotalSpent]),
      });
      setBanner({
        kind: "ok",
        text: `Decrypted Vault #${selectedVault.vaultId} balance locally via Zama KMS EIP-712 permit.`,
      });
    } catch (err) {
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSetPolicy() {
    if (!selectedVault) return;
    setBanner(null);
    try {
      const ctx = await requireWallet();
      if (!ctx) return;
      const { address: user, writeContractAsync: wc, publicClient: pc } = ctx;
      if (!isAddress(agentAddress)) throw new Error("Enter a valid 0x agent wallet address.");
      const pTx = parseUsdcAtomic(perTxLimit);
      const pEpoch = parseUsdcAtomic(epochLimit);
      const pTotal = parseUsdcAtomic(totalAllowance);
      const pFloor = parseUsdcAtomic(reserveFloor);
      const dur = BigInt(Math.max(60, Number(epochDuration) || 86400));

      setBusyAction("setPolicy");
      setBanner({ kind: "warn", text: "Batch-encrypting all 4 blind FHE guardrails in 1 ZK input proof..." });
      const enc = await sdk.encrypt({
        values: [
          { type: "euint64", value: pTx },
          { type: "euint64", value: pEpoch },
          { type: "euint64", value: pTotal },
          { type: "euint64", value: pFloor },
        ],
        contractAddress: CONTRACTS.cofferVault,
        userAddress: user,
      });

      const hash = await wc({
        chainId: BSC_TESTNET_CHAIN_ID,
        address: CONTRACTS.cofferVault,
        abi: COFFER_VAULT_ABI,
        functionName: "setAgentPolicy",
        args: [
          BigInt(selectedVault.vaultId),
          agentAddress as `0x${string}`,
          dur,
          revealStatusToAgent,
          enc.encryptedValues[0],
          enc.encryptedValues[1],
          enc.encryptedValues[2],
          enc.encryptedValues[3],
          enc.inputProof,
        ],
        gasPrice: BSC_TESTNET_GAS_PRICE,
      });
      await pc.waitForTransactionReceipt({ hash });
      setDecryptedPolicy(null);
      await refreshChainState(selectedVault.vaultId);
      setBanner({
        kind: "ok",
        text: `Armed 4 encrypted policy guardrails for agent ${shortenHex(agentAddress, 6, 4)} on Vault #${selectedVault.vaultId}.`,
        tx: hash,
      });
    } catch (err) {
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDecryptPolicy() {
    if (!activePolicy || isZeroHandle(activePolicy.encSpentTotal)) return;
    setBanner(null);
    try {
      const ctx = await requireWallet();
      if (!ctx) return;
      setBusyAction("decryptPolicy");
      const res = await sdk.decryption.decryptValues([
        { encryptedValue: activePolicy.encPerTxLimit, contractAddress: CONTRACTS.cofferVault },
        { encryptedValue: activePolicy.encEpochLimit, contractAddress: CONTRACTS.cofferVault },
        { encryptedValue: activePolicy.encTotalAllowance, contractAddress: CONTRACTS.cofferVault },
        { encryptedValue: activePolicy.encMinTreasuryFloor, contractAddress: CONTRACTS.cofferVault },
        { encryptedValue: activePolicy.encSpentInEpoch, contractAddress: CONTRACTS.cofferVault },
        { encryptedValue: activePolicy.encSpentTotal, contractAddress: CONTRACTS.cofferVault },
      ]);
      setDecryptedPolicy({
        perTx: decodeDecryptedBigInt(res[activePolicy.encPerTxLimit]),
        epoch: decodeDecryptedBigInt(res[activePolicy.encEpochLimit]),
        total: decodeDecryptedBigInt(res[activePolicy.encTotalAllowance]),
        floor: decodeDecryptedBigInt(res[activePolicy.encMinTreasuryFloor]),
        spentEpoch: decodeDecryptedBigInt(res[activePolicy.encSpentInEpoch]),
        spentTotal: decodeDecryptedBigInt(res[activePolicy.encSpentTotal]),
      });
      setBanner({ kind: "ok", text: "Decrypted hidden 4-rule policy limits via owner KMS permit." });
    } catch (err) {
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRevokeAgent() {
    if (!selectedVault || !isAddress(agentAddress)) return;
    setBanner(null);
    try {
      const ctx = await requireWallet();
      if (!ctx) return;
      const { writeContractAsync: wc, publicClient: pc } = ctx;
      setBusyAction("revokeAgent");
      const hash = await wc({
        chainId: BSC_TESTNET_CHAIN_ID,
        address: CONTRACTS.cofferVault,
        abi: COFFER_VAULT_ABI,
        functionName: "revokeAgent",
        args: [BigInt(selectedVault.vaultId), agentAddress as `0x${string}`],
        gasPrice: BSC_TESTNET_GAS_PRICE,
      });
      await pc.waitForTransactionReceipt({ hash });
      await refreshChainState(selectedVault.vaultId);
      setBanner({ kind: "ok", text: `Agent ${shortenHex(agentAddress, 6, 4)} revoked immediately.`, tx: hash });
    } catch (err) {
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setBusyAction(null);
    }
  }

  async function executeAgentSpend(amountStr: string, memoLabel: string, isAttackSim: boolean) {
    if (!selectedVault) return;
    setBanner(null);
    try {
      const ctx = await requireWallet();
      if (!ctx) return;
      const { address: user, writeContractAsync: wc, publicClient: pc } = ctx;
      if (!isAddress(spendRecipient)) throw new Error("Enter a valid 0x recipient address.");
      const atomic = parseUsdcAtomic(amountStr);
      if (atomic <= 0n) throw new Error("Enter a spend amount greater than 0.");

      setBusyAction(isAttackSim ? "attackSim" : "agentSpend");
      setBanner({
        kind: "warn",
        text: isAttackSim
          ? "Encrypting adversarial $500.00 prompt-injection drain attempt..."
          : `Encrypting $${formatUsdcAtomic(atomic)} agent spend...`,
      });

      const enc = await sdk.encrypt({
        values: [{ type: "euint64", value: atomic }],
        contractAddress: CONTRACTS.cofferVault,
        userAddress: user,
      });

      const hash = await wc({
        chainId: BSC_TESTNET_CHAIN_ID,
        address: CONTRACTS.cofferVault,
        abi: COFFER_VAULT_ABI,
        functionName: "agentSpend",
        args: [
          BigInt(selectedVault.vaultId),
          spendRecipient as `0x${string}`,
          enc.encryptedValues[0],
          enc.inputProof,
          keccak256(toHex(memoLabel || "coffer:agent-spend")),
        ],
        gasPrice: BSC_TESTNET_GAS_PRICE,
      });
      await pc.waitForTransactionReceipt({ hash });
      setDecryptedBalance(null);
      await refreshChainState(selectedVault.vaultId);
      setBanner({
        kind: isAttackSim ? "warn" : "ok",
        text: isAttackSim
          ? "Adversarial $500 drain executed on BSC Testnet with ZERO revert & ZERO policy leak. Click Decrypt on the latest receipt below to verify Executed: $0.00 / Approved: FALSE."
          : `Encrypted spend ($${formatUsdcAtomic(atomic)}) evaluated through the blind FHE firewall. Click Decrypt on the new receipt below.`,
        tx: hash,
      });
    } catch (err) {
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDecryptReceipt(rec: SerializedReceipt) {
    setBanner(null);
    try {
      const ctx = await requireWallet();
      if (!ctx) return;
      setBusyAction(`decryptReceipt-${rec.receiptId}`);
      const res = await sdk.decryption.decryptValues([
        { encryptedValue: rec.encRequested, contractAddress: CONTRACTS.cofferVault },
        { encryptedValue: rec.encExecuted, contractAddress: CONTRACTS.cofferVault },
        { encryptedValue: rec.encApproved, contractAddress: CONTRACTS.cofferVault },
      ]);
      setDecryptedReceipts((prev) => ({
        ...prev,
        [rec.receiptId]: {
          requested: decodeDecryptedBigInt(res[rec.encRequested]),
          executed: decodeDecryptedBigInt(res[rec.encExecuted]),
          approved: decodeDecryptedBool(res[rec.encApproved]),
        },
      }));
    } catch (err) {
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Compact Institutional Terminal Header */}
      <section className="flex flex-col gap-4 border-b border-black/[0.075] pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <div className="inline-flex items-start gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[#0C4A3E] sm:items-center">
            <span className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#0C4A3E] sm:mt-0" />
            <span>Zama FHEVM · ERC-7984 cUSDC · BNB Smart Chain Testnet (97)</span>
          </div>
          <h1 className="mt-2 text-3xl font-semibold tracking-[-0.038em] text-[#0C0E12] sm:text-4xl">
            Confidential AI Agent Treasuries
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#5A5E66]">
            Encrypt balances and all four spending guardrails as on-chain ciphertexts. Over-limit or prompt-injected
            spends settle obliviously to encrypted zero with no revert and no policy leak.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2.5 sm:w-auto">
          <div className="card-arch px-4 py-3">
            <div className="text-[11px] font-medium text-[#5A5E66]">Live Vaults</div>
            <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#0C0E12]">{counts.vaults}</div>
          </div>
          <div className="card-arch px-4 py-3">
            <div className="text-[11px] font-medium text-[#5A5E66]">FHE Receipts</div>
            <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#0C0E12]">
              {counts.receipts}
            </div>
          </div>
          <div className="card-arch px-4 py-3">
            <div className="text-[11px] font-medium text-[#5A5E66]">Sealed RFQs</div>
            <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#0C0E12]">{counts.quotes}</div>
          </div>
        </div>
      </section>

      {/* Disconnected / Wrong-Network Readiness Bar */}
      <WalletReadinessBar />

      {/* Live Vault Selector Strip */}
      <section className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {vaults.map((v) => {
            const active = v.vaultId === selectedVault?.vaultId;
            return (
              <button
                key={v.vaultId}
                type="button"
                onClick={() => setSelectedVaultId(v.vaultId)}
                className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium transition active:scale-[0.98] ${
                  active
                    ? "border-[#0C0E12] bg-[#0C0E12] text-white shadow-[0_2px_8px_-2px_rgba(12,14,18,0.28),inset_0_1px_0_rgba(255,255,255,0.16)]"
                    : "border-black/[0.09] bg-white text-[#0C0E12] shadow-[0_1px_2px_rgba(12,14,18,0.03)] hover:border-black/22"
                }`}
              >
                <span className="font-mono opacity-80">#{v.vaultId}</span>
                <span>{v.label}</span>
                {v.certifiedSolvent && (
                  <CheckCircle
                    size={13}
                    weight="fill"
                    className={active ? "text-[#3EC498]" : "text-[#0C4A3E]"}
                  />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => refreshChainState(selectedVault?.vaultId)}
            disabled={refreshing}
            className="btn-secondary !rounded-full !py-1.5 !text-xs"
          >
            {refreshing ? "Syncing..." : "Sync On-Chain"}
          </button>
          <button
            type="button"
            onClick={() => setShowCreateVault((v) => !v)}
            className="btn-primary !rounded-full !py-1.5 !text-xs"
          >
            <Plus size={14} weight="bold" />
            Create Coffer Vault
          </button>
        </div>
      </section>

      {/* Inline Create Vault Drawer */}
      {showCreateVault && (
        <div className="card-arch flex flex-col gap-3 p-4 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label htmlFor="new-vault-label" className="block text-xs font-medium text-[#0C0E12]">
              Vault Label
            </label>
            <input
              id="new-vault-label"
              type="text"
              value={newVaultLabel}
              onChange={(e) => setNewVaultLabel(e.target.value)}
              placeholder="Autonomous Compute Treasury"
              className="input-field mt-1.5"
            />
          </div>
          <button
            type="button"
            onClick={handleCreateVault}
            disabled={busyAction !== null}
            className="btn-primary !h-9 shrink-0"
          >
            {busyAction === "createVault"
              ? "Deploying Vault..."
              : isConnected
                ? "Create & Authorize RFQ"
                : "Connect to Create Vault"}
          </button>
        </div>
      )}

      {/* Status Banner */}
      {banner && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-3 text-xs ${
            banner.kind === "ok"
              ? "border-[#0C4A3E]/20 bg-[#EBF3F0] text-[#0C4A3E]"
              : banner.kind === "warn"
                ? "border-[#8A5600]/20 bg-[#FAF1D8] text-[#8A5600]"
                : "border-[#9E2A2B]/20 bg-[#FCECED] text-[#9E2A2B]"
          }`}
        >
          <span>{banner.text}</span>
          {banner.tx && (
            <a
              href={txExplorerUrl(banner.tx)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono font-medium underline underline-offset-2"
            >
              BscScan {shortenHex(banner.tx, 8, 6)} <ArrowSquareOut size={12} />
            </a>
          )}
        </div>
      )}

      {/* Main Two-Column Institutional Terminal */}
      {selectedVault && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* LEFT COLUMN: Vault Treasury + 4-Rule Blind Policy Firewall */}
          <div className="space-y-6 lg:col-span-6">
            {/* Card 1: Encrypted Vault Capital */}
            <div className="card-arch p-6">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-black/[0.07] pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-[#5A5E66]">
                      VAULT #{selectedVault.vaultId}
                    </span>
                    {selectedVault.certifiedSolvent && (
                      <span className="badge-pill bg-[#EBF3F0] text-[#0C4A3E]">
                        <CheckCircle size={12} weight="fill" />
                        KMS Solvent ≥ ${formatUsdcAtomic(selectedVault.certifiedThreshold)}
                      </span>
                    )}
                  </div>
                  <h2 className="mt-1 text-lg font-semibold tracking-tight text-[#0C0E12]">
                    {selectedVault.label}
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-[#5A5E66]">
                    <span>Owner: {shortenHex(selectedVault.owner, 6, 4)}</span>
                    <span>·</span>
                    <span>{selectedVault.agents.length} Agent(s)</span>
                    <span>·</span>
                    <span>{selectedVault.rfqOperatorApproved ? "RFQ Enabled" : "RFQ Disabled"}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleDecryptVaultBalance}
                  disabled={busyAction !== null}
                  className="btn-secondary !h-8 !py-0 !text-xs"
                >
                  <Eye size={14} weight="bold" />
                  {busyAction === "decryptBalance" ? "Decrypting..." : "Decrypt Balance"}
                </button>
              </div>

              {/* Ciphertext / Decrypted Balance Metrics */}
              <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="card-subtle p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-[#5A5E66]">
                      Encrypted Reserve (euint64)
                    </span>
                    <LockKey size={13} className="text-[#5A5E66]" />
                  </div>
                  <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-[#0C0E12]">
                    {decryptedBalance !== null
                      ? `$${formatUsdcAtomic(decryptedBalance.balance)}`
                      : shortenHex(selectedVault.encBalance, 8, 6)}
                  </div>
                  <div className="mt-1 font-mono text-[10px] text-[#7C8089]">
                    {decryptedBalance !== null ? "Decrypted via EIP-712 KMS permit" : "Ciphertext handle on BSC 97"}
                  </div>
                </div>

                <div className="card-subtle p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-[#5A5E66]">
                      Cumulative Spend (euint64)
                    </span>
                    <LockKey size={13} className="text-[#5A5E66]" />
                  </div>
                  <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-[#0C0E12]">
                    {decryptedBalance !== null
                      ? `$${formatUsdcAtomic(decryptedBalance.totalSpent)}`
                      : shortenHex(selectedVault.encTotalSpent, 8, 6)}
                  </div>
                  <div className="mt-1 font-mono text-[10px] text-[#7C8089]">
                    {decryptedBalance !== null ? "Settled ERC-7984 outflows" : "Hidden from public & vendors"}
                  </div>
                </div>
              </div>

              {/* Deposit / Withdraw Form */}
              <div className="mt-5 border-t border-black/[0.075] pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="segmented-track shrink-0">
                    <button
                      type="button"
                      onClick={() => setCapitalMode("deposit")}
                      className={`segmented-pill !px-3 !py-1 !text-xs ${
                        capitalMode === "deposit" ? "segmented-pill-active" : ""
                      }`}
                    >
                      <ArrowDownLeft size={13} /> Deposit cUSDC
                    </button>
                    <button
                      type="button"
                      onClick={() => setCapitalMode("withdraw")}
                      className={`segmented-pill !px-3 !py-1 !text-xs ${
                        capitalMode === "withdraw" ? "segmented-pill-active" : ""
                      }`}
                    >
                      <ArrowUpRight size={13} /> Withdraw
                    </button>
                  </div>
                  <span className="text-[11px] text-[#5A5E66]">Silent-zero safe ERC-7984</span>
                </div>

                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-label="Capital amount in cUSDC"
                    value={capitalAmount}
                    onChange={(e) => setCapitalAmount(e.target.value)}
                    placeholder="100.00"
                    className="input-field !h-9 font-mono tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={handleCapitalAction}
                    disabled={busyAction !== null || (isConnected && capitalMode === "withdraw" && !isSelectedOwner)}
                    className="btn-primary !h-9 shrink-0"
                  >
                    {busyAction === capitalMode
                      ? "Encrypting..."
                      : capitalMode === "deposit"
                        ? "Deposit Encrypted"
                        : "Withdraw Encrypted"}
                  </button>
                </div>
              </div>
            </div>

            {/* Card 2: 4-Rule Blind FHE Policy Firewall */}
            <div className="card-arch p-6">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-black/[0.07] pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Sliders size={16} weight="bold" className="text-[#0C0E12]" />
                    <h2 className="text-base font-semibold tracking-tight text-[#0C0E12]">
                      Blind FHE Policy Firewall (4 Rules)
                    </h2>
                  </div>
                  <p className="mt-1 text-xs text-[#5A5E66]">
                    All 4 caps encrypt in one ZK proof. Delegated agents never receive ACL access to their own limits.
                  </p>
                </div>

                {activePolicy && !isZeroHandle(activePolicy.encSpentTotal) && (
                  <button
                    type="button"
                    onClick={handleDecryptPolicy}
                    disabled={busyAction !== null}
                    className="btn-secondary !h-8 !py-0 !text-xs"
                  >
                    <Eye size={13} weight="bold" />
                    {busyAction === "decryptPolicy" ? "Decrypting..." : "Decrypt Caps"}
                  </button>
                )}
              </div>

              {/* Current Active Policy Snapshot */}
              {activePolicy && (
                <div className="mt-4 rounded-md border border-black/[0.07] bg-[#F8F8F6] p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`badge-pill ${
                          activePolicy.enabled ? "bg-[#EBF3F0] text-[#0C4A3E]" : "bg-[#FCECED] text-[#9E2A2B]"
                        }`}
                      >
                        {activePolicy.enabled ? "Policy Armed" : "Not Enabled"}
                      </span>
                      <span className="font-mono text-[11px] text-[#5A5E66]">
                        Agent {shortenHex(activePolicy.agent, 6, 4)}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-[#5A5E66]">
                      Epoch {activePolicy.epochDuration / 3600}h ·{" "}
                      {activePolicy.revealStatusToAgent ? "Status Visible" : "Fully Blind Agent"}
                    </span>
                  </div>

                  {decryptedPolicy && (
                    <div className="mt-3 grid grid-cols-2 gap-2 border-t border-black/[0.06] pt-3 font-mono text-[11px] tabular-nums sm:grid-cols-3">
                      <div>
                        <span className="text-[#5A5E66]">Per-Tx:</span> ${formatUsdcAtomic(decryptedPolicy.perTx)}
                      </div>
                      <div>
                        <span className="text-[#5A5E66]">Epoch:</span> ${formatUsdcAtomic(decryptedPolicy.epoch)}
                      </div>
                      <div>
                        <span className="text-[#5A5E66]">Total:</span> ${formatUsdcAtomic(decryptedPolicy.total)}
                      </div>
                      <div>
                        <span className="text-[#5A5E66]">Floor:</span> ${formatUsdcAtomic(decryptedPolicy.floor)}
                      </div>
                      <div>
                        <span className="text-[#5A5E66]">Spent/Ep:</span> $
                        {formatUsdcAtomic(decryptedPolicy.spentEpoch)}
                      </div>
                      <div>
                        <span className="text-[#5A5E66]">Spent Tot:</span> $
                        {formatUsdcAtomic(decryptedPolicy.spentTotal)}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Policy Form */}
              <div className="mt-4 space-y-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="agent-address" className="text-xs font-medium text-[#0C0E12]">
                      Delegated AI Agent Wallet
                    </label>
                    {address && (
                      <button
                        type="button"
                        onClick={() => setAgentAddress(address)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1A4E8A] hover:underline"
                      >
                        <UserCircle size={13} /> Use My Connected Wallet as Demo Agent
                      </button>
                    )}
                  </div>
                  <input
                    id="agent-address"
                    type="text"
                    value={agentAddress}
                    onChange={(e) => setAgentAddress(e.target.value)}
                    placeholder="0x..."
                    className="input-field mt-1.5 font-mono text-xs"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="cap-pertx" className="block text-xs font-medium text-[#0C0E12]">
                      Per-Tx Limit ($)
                    </label>
                    <input
                      id="cap-pertx"
                      type="text"
                      inputMode="decimal"
                      value={perTxLimit}
                      onChange={(e) => setPerTxLimit(e.target.value)}
                      className="input-field mt-1 font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="cap-epoch" className="block text-xs font-medium text-[#0C0E12]">
                      Epoch Limit ($)
                    </label>
                    <input
                      id="cap-epoch"
                      type="text"
                      inputMode="decimal"
                      value={epochLimit}
                      onChange={(e) => setEpochLimit(e.target.value)}
                      className="input-field mt-1 font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="cap-total" className="block text-xs font-medium text-[#0C0E12]">
                      Total Allowance ($)
                    </label>
                    <input
                      id="cap-total"
                      type="text"
                      inputMode="decimal"
                      value={totalAllowance}
                      onChange={(e) => setTotalAllowance(e.target.value)}
                      className="input-field mt-1 font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="cap-floor" className="block text-xs font-medium text-[#0C0E12]">
                      Min Reserve Floor ($)
                    </label>
                    <input
                      id="cap-floor"
                      type="text"
                      inputMode="decimal"
                      value={reserveFloor}
                      onChange={(e) => setReserveFloor(e.target.value)}
                      className="input-field mt-1 font-mono tabular-nums"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-black/[0.07] bg-[#F8F8F6] px-3.5 py-2.5 text-xs">
                  <div className="flex items-center gap-2">
                    <label htmlFor="epoch-window" className="font-medium text-[#0C0E12]">
                      Epoch:
                    </label>
                    <select
                      id="epoch-window"
                      value={epochDuration}
                      onChange={(e) => setEpochDuration(e.target.value)}
                      className="rounded border border-black/15 bg-white px-2 py-1 font-mono text-xs"
                    >
                      <option value="3600">1 hour (3600s)</option>
                      <option value="86400">24 hours (86400s)</option>
                    </select>
                  </div>

                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#0C0E12]">
                    <input
                      type="checkbox"
                      checked={revealStatusToAgent}
                      onChange={(e) => setRevealStatusToAgent(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[#0C0E12]"
                    />
                    <span>Reveal approved bit to agent</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleSetPolicy}
                    disabled={busyAction !== null || (isConnected && !isSelectedOwner)}
                    className="btn-primary !h-9 flex-1"
                  >
                    <ShieldCheck size={16} weight="bold" />
                    {busyAction === "setPolicy" ? "Encrypting 4 Guardrails..." : "Encrypt & Arm Policy Firewall"}
                  </button>
                  {activePolicy?.enabled && isSelectedOwner && (
                    <button
                      type="button"
                      onClick={handleRevokeAgent}
                      disabled={busyAction !== null}
                      className="btn-danger-outline"
                    >
                      Revoke
                    </button>
                  )}
                </div>

                {!isSelectedOwner && isConnected && (
                  <p className="text-[11px] text-[#5A5E66]">
                    Viewing Vault #{selectedVault.vaultId} owned by {shortenHex(selectedVault.owner, 6, 4)}. Create
                    your own vault above to configure policies and deposits.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN: Live Agent Spend + Prompt-Injection Simulator + Receipt Ledger */}
          <div className="space-y-6 lg:col-span-6">
            {/* Card 3: Agent Spend & Prompt-Injection Attack Simulator */}
            <div className="card-arch p-6">
              <div className="flex items-start justify-between gap-3 border-b border-black/[0.07] pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <ShieldWarning size={17} weight="bold" className="text-[#0C0E12]" />
                    <h2 className="text-base font-semibold tracking-tight text-[#0C0E12]">
                      Agent Execution & Prompt-Injection Simulator
                    </h2>
                  </div>
                  <p className="mt-1 text-xs text-[#5A5E66]">
                    Submit an encrypted spend as an enabled agent, or fire a 1-click adversarial $500 drain to prove
                    oblivious FHE blocking.
                  </p>
                </div>
                <span className="badge-pill bg-[#EAF2FA] text-[#1A4E8A]">Zero-Revert FHE</span>
              </div>

              <div className="mt-4 space-y-3.5">
                <div>
                  <label htmlFor="spend-recipient" className="block text-xs font-medium text-[#0C0E12]">
                    Vendor / Counterparty Recipient
                  </label>
                  <input
                    id="spend-recipient"
                    type="text"
                    value={spendRecipient}
                    onChange={(e) => setSpendRecipient(e.target.value)}
                    placeholder="0x..."
                    className="input-field mt-1 font-mono text-xs"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="spend-amount" className="block text-xs font-medium text-[#0C0E12]">
                      Encrypted Spend Amount (cUSDC)
                    </label>
                    <input
                      id="spend-amount"
                      type="text"
                      inputMode="decimal"
                      value={spendAmount}
                      onChange={(e) => setSpendAmount(e.target.value)}
                      placeholder="15.00"
                      className="input-field mt-1 font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="spend-memo" className="block text-xs font-medium text-[#0C0E12]">
                      Invoice / Memo Reference (hashed)
                    </label>
                    <input
                      id="spend-memo"
                      type="text"
                      value={spendMemo}
                      onChange={(e) => setSpendMemo(e.target.value)}
                      className="input-field mt-1 font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                  <button
                    type="button"
                    onClick={() => executeAgentSpend(spendAmount, spendMemo, false)}
                    disabled={busyAction !== null}
                    className="btn-primary !h-9 flex-1"
                  >
                    <LockKey size={15} weight="bold" />
                    {busyAction === "agentSpend" ? "Executing FHE Spend..." : "Execute Agent Spend"}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSpendAmount("500");
                      setSpendMemo("coffer:prompt-injection-drain");
                      void executeAgentSpend("500", "coffer:prompt-injection-drain", true);
                    }}
                    disabled={busyAction !== null}
                    className="btn-danger-outline !h-9 flex-1"
                  >
                    <WarningOctagon size={15} weight="bold" />
                    {busyAction === "attackSim" ? "Simulating Drain..." : "Simulate $500 Prompt-Injection"}
                  </button>
                </div>
              </div>
            </div>

            {/* Card 4: Live Encrypted Spend Receipts */}
            <div className="card-arch p-6">
              <div className="flex items-center justify-between border-b border-black/[0.07] pb-4">
                <div>
                  <h2 className="text-base font-semibold tracking-tight text-[#0C0E12]">
                    Encrypted Spend Receipts (Vault #{selectedVault.vaultId})
                  </h2>
                  <p className="mt-0.5 text-xs text-[#5A5E66]">
                    On-chain ciphertexts remain opaque on BscScan; vault owner or authorized auditor can decrypt live.
                  </p>
                </div>
                <span className="shrink-0 whitespace-nowrap font-mono text-xs tabular-nums text-[#5A5E66]">
                  {vaultReceipts.length} records
                </span>
              </div>

              {vaultReceipts.length === 0 ? (
                <div className="mt-4 rounded-md border border-dashed border-black/15 px-4 py-8 text-center text-xs text-[#5A5E66]">
                  No encrypted spends recorded for Vault #{selectedVault.vaultId} yet. Execute a normal spend or
                  simulate a prompt-injection attack above.
                </div>
              ) : (
                <div className="mt-4 divide-y divide-black/[0.07]">
                  {vaultReceipts.map((rec) => {
                    const dec = decryptedReceipts[rec.receiptId];
                    const busy = busyAction === `decryptReceipt-${rec.receiptId}`;
                    const seeded = SEEDED_RECEIPT_CONTEXT[rec.receiptId];
                    return (
                      <div key={rec.receiptId} className="py-4 first:pt-1 last:pb-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-[#0C0E12]">
                              Receipt #{rec.receiptId}
                            </span>
                            {dec ? (
                              <span
                                className={`badge-pill ${
                                  dec.approved ? "bg-[#EBF3F0] text-[#0C4A3E]" : "bg-[#FCECED] text-[#9E2A2B]"
                                }`}
                              >
                                {dec.approved ? "Approved" : "Blocked by FHE Firewall"}
                              </span>
                            ) : seeded ? (
                              <span
                                className={`badge-pill ${
                                  seeded.outcomeTone === "green"
                                    ? "bg-[#EBF3F0] text-[#0C4A3E]"
                                    : seeded.outcomeTone === "red"
                                      ? "bg-[#FCECED] text-[#9E2A2B]"
                                      : "bg-[#EAF2FA] text-[#1A4E8A]"
                                }`}
                              >
                                {seeded.outcomeBadge}
                              </span>
                            ) : (
                              <span className="badge-pill bg-[#EAF2FA] text-[#1A4E8A]">Encrypted FHE</span>
                            )}
                          </div>

                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] text-[#7C8089]">
                              {formatTimestamp(rec.timestamp)}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDecryptReceipt(rec)}
                              disabled={busyAction !== null}
                              className="btn-secondary !h-7 !px-2.5 !py-0 !text-[11px]"
                            >
                              <Eye size={12} />
                              {busy ? "Decrypting..." : dec ? "Re-Decrypt" : "Decrypt"}
                            </button>
                          </div>
                        </div>

                        {seeded && (
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="text-[#5A5E66]">
                              <span className="font-medium text-[#0C0E12]">{seeded.title}:</span> {seeded.summary}
                            </div>
                            <a
                              href={txExplorerUrl(seeded.txHash)}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] font-medium text-[#0C0E12] underline underline-offset-2"
                            >
                              BscScan Tx <ArrowSquareOut size={11} />
                            </a>
                          </div>
                        )}

                        <div className="mt-2.5 grid grid-cols-1 gap-2 rounded-md border border-black/[0.06] bg-[#F8F8F6] p-3 font-mono text-[11px] tabular-nums sm:grid-cols-3">
                          <div className="flex items-center justify-between sm:block">
                            <div className="text-[10px] uppercase text-[#5A5E66]">Requested</div>
                            <div className="font-semibold text-[#0C0E12] sm:mt-0.5">
                              {dec ? `$${formatUsdcAtomic(dec.requested)}` : shortenHex(rec.encRequested, 5, 4)}
                            </div>
                          </div>
                          <div className="flex items-center justify-between sm:block">
                            <div className="text-[10px] uppercase text-[#5A5E66]">Executed</div>
                            <div
                              className={`font-semibold sm:mt-0.5 ${
                                dec ? (dec.approved ? "text-[#0C4A3E]" : "text-[#9E2A2B]") : "text-[#0C0E12]"
                              }`}
                            >
                              {dec ? `$${formatUsdcAtomic(dec.executed)}` : shortenHex(rec.encExecuted, 5, 4)}
                            </div>
                          </div>
                          <div className="flex items-center justify-between sm:block">
                            <div className="text-[10px] uppercase text-[#5A5E66]">Recipient</div>
                            <div className="text-[#0C0E12] sm:mt-0.5">{shortenHex(rec.recipient, 5, 4)}</div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
