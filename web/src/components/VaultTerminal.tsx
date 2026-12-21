"use client";

import { useCallback, useEffect, useState } from "react";
import { useAccount, usePublicClient, useSwitchChain, useWriteContract } from "wagmi";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import { isAddress, keccak256, toHex } from "viem";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowSquareOut,
  ArrowsClockwise,
  ArrowUpRight,
  CheckCircle,
  Eye,
  EyeSlash,
  LockKey,
  PaperPlaneTilt,
  Plus,
  Question,
  ShieldCheck,
  ShieldWarning,
  Sliders,
  UserCircle,
  WarningOctagon,
  X,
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
import {
  decodeDecryptedBigInt,
  decodeDecryptedBool,
  formatErrorMessage,
  formatTimestamp,
  formatUsdcAtomic,
  formatUsdcInput,
  isZeroHandle,
  parseUsdcAtomic,
  shortenHex,
} from "@/lib/format";
import type { SerializedAgentPolicy, SerializedReceipt, SerializedVault } from "@/lib/onchain";
import { withAutoReauth, wrapWriteContract } from "@/lib/wallet";
import { useWalletBalance } from "./BalanceContext";
import { CofferSelect } from "./CofferSelect";
import { FirewallCompare } from "./FirewallCompare";
import { HowItWorksModal } from "./HowItWorksModal";
import { StatusNotice } from "./StatusNotice";

const CYCLE_OPTIONS = [
  { value: "3600", label: "1 hour" },
  { value: "86400", label: "24 hours" },
];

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

type WorkspaceTab = "activity" | "rules" | "spend";

export function VaultTerminal({ initialVaults, initialReceipts, initialCounts }: VaultTerminalProps) {
  const { address, chainId, isConnected, connector } = useAccount();
  const { openConnectModal } = useConnectModal();
  const { switchChainAsync } = useSwitchChain();
  const publicClient = usePublicClient({ chainId: BSC_TESTNET_CHAIN_ID });
  const { writeContractAsync: rawWriteContractAsync } = useWriteContract();
  const writeContractAsync = wrapWriteContract(connector, rawWriteContractAsync);
  const sdk = useZamaSDK();
  const {
    hasNonZeroCusdc,
    walletCusdcBalance,
    revealingWallet,
    revealWalletBalance,
    openShieldModal,
    refreshWalletBalanceAfterTx,
  } = useWalletBalance();

  const [mounted, setMounted] = useState(false);
  const [vaults, setVaults] = useState<SerializedVault[]>(initialVaults);
  const [receipts, setReceipts] = useState<SerializedReceipt[]>(initialReceipts);
  const [counts, setCounts] = useState(initialCounts);
  const [selectedVaultId, setSelectedVaultId] = useState<number>(initialVaults[0]?.vaultId ?? 1);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("activity");

  // Modals
  const [showCreateVault, setShowCreateVault] = useState(false);
  const [showHowModal, setShowHowModal] = useState(false);
  const [newVaultLabel, setNewVaultLabel] = useState("Autonomous Ops Treasury");

  // Capital Deposit / Withdraw + per-vault persistent private view
  const [capitalMode, setCapitalMode] = useState<"deposit" | "withdraw">("deposit");
  const [capitalAmount, setCapitalAmount] = useState("100");
  const [decryptedByVault, setDecryptedByVault] = useState<Record<number, { balance: bigint; totalSpent: bigint }>>({});
  const [unlockedVaults, setUnlockedVaults] = useState<Record<number, boolean>>({});

  // Policy Config
  const [agentAddress, setAgentAddress] = useState<string>(CONTRACTS.demoOwner);
  const [epochDuration, setEpochDuration] = useState<string>("86400");
  const [revealStatusToAgent, setRevealStatusToAgent] = useState<boolean>(true);
  const [perTxLimit, setPerTxLimit] = useState("20");
  const [epochLimit, setEpochLimit] = useState("50");
  const [totalAllowance, setTotalAllowance] = useState("150");
  const [reserveFloor, setReserveFloor] = useState("25");
  const [activePolicy, setActivePolicy] = useState<SerializedAgentPolicy | null>(null);
  const [connectedAgentEnabled, setConnectedAgentEnabled] = useState<boolean>(false);
  const [decryptedPolicy, setDecryptedPolicy] = useState<DecryptedPolicy | null>(null);

  // Agent Execution & Prompt-Injection Simulator
  const [spendRecipient, setSpendRecipient] = useState<string>(CONTRACTS.demoVendor);
  const [spendAmount, setSpendAmount] = useState("15");
  const [spendMemo, setSpendMemo] = useState("inference-compute-batch");
  const [decryptedReceipts, setDecryptedReceipts] = useState<Record<number, DecryptedReceipt>>({});

  // Scoped per-action loading state so independent cards never dim each other
  const [busyKeys, setBusyKeys] = useState<Record<string, boolean>>({});
  const isBusy = (key: string) => Boolean(busyKeys[key]);
  const setKeyBusy = (key: string, active: boolean) =>
    setBusyKeys((prev) => (Boolean(prev[key]) === active ? prev : { ...prev, [key]: active }));
  const [banner, setBanner] = useState<{ kind: "ok" | "error" | "warn"; text: string; tx?: string } | null>(null);

  const selectedVault = vaults.find((v) => v.vaultId === selectedVaultId) ?? vaults[0] ?? null;
  const decryptedBalance = selectedVault ? (decryptedByVault[selectedVault.vaultId] ?? null) : null;
  const vaultReceipts = receipts.filter((r) => selectedVault && r.vaultId === selectedVault.vaultId);
  const isSelectedOwner = Boolean(
    address && selectedVault && selectedVault.owner.toLowerCase() === address.toLowerCase(),
  );
  const userOwnedVault =
    mounted && address
      ? vaults.find((v) => v.owner.toLowerCase() === address.toLowerCase()) ?? null
      : null;
  const showNonAgentHint = Boolean(mounted && isConnected && selectedVault && !connectedAgentEnabled);
  const maxCapitalAtomic =
    mounted && isConnected
      ? capitalMode === "deposit"
        ? walletCusdcBalance !== null && walletCusdcBalance > 0n
          ? walletCusdcBalance
          : null
        : decryptedBalance !== null && decryptedBalance.balance > 0n
          ? decryptedBalance.balance
          : null
      : null;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (address) setAgentAddress(address);
    setDecryptedByVault({});
    setUnlockedVaults({});
    setDecryptedPolicy(null);
  }, [address]);

  useEffect(() => {
    setDecryptedPolicy(null);
  }, [selectedVaultId]);

  const refreshChainState = useCallback(
    async (preferVaultId?: number): Promise<SerializedVault[] | null> => {
      setRefreshing(true);
      try {
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const res = await fetch("/api/state?fresh=1", { cache: "no-store" });
            if (!res.ok) return null;
            const data = await res.json();
            const nextVaults: SerializedVault[] = data.vaults ?? [];
            setVaults(nextVaults);
            setReceipts(data.receipts ?? []);
            setCounts(data.counts ?? initialCounts);
            if (preferVaultId) setSelectedVaultId(preferVaultId);
            return nextVaults;
          } catch (err) {
            if (attempt === 0) {
              await new Promise((r) => setTimeout(r, 600));
            } else {
              console.warn("[Coffer] Background state refresh failed:", err);
            }
          }
        }
        return null;
      } finally {
        setRefreshing(false);
      }
    },
    [initialCounts],
  );

  const redecryptVaultSilently = useCallback(
    async (vault: SerializedVault) => {
      setKeyBusy("decryptBalance", true);
      try {
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            if (attempt > 0) await new Promise((r) => setTimeout(r, 2000));
            const res = await withAutoReauth(connector, () =>
              sdk.decryption.decryptValues([
                { encryptedValue: vault.encBalance, contractAddress: CONTRACTS.cofferVault },
                { encryptedValue: vault.encTotalSpent, contractAddress: CONTRACTS.cofferVault },
              ]),
            );
            setDecryptedByVault((prev) => ({
              ...prev,
              [vault.vaultId]: {
                balance: decodeDecryptedBigInt(res[vault.encBalance]),
                totalSpent: decodeDecryptedBigInt(res[vault.encTotalSpent]),
              },
            }));
            return;
          } catch {
            // retry once for coprocessor indexing
          }
        }
        // Never leave stale numbers visible if background re-decrypt fails
        setDecryptedByVault((prev) => {
          const next = { ...prev };
          delete next[vault.vaultId];
          return next;
        });
      } finally {
        setKeyBusy("decryptBalance", false);
      }
    },
    [connector, sdk],
  );

  useEffect(() => {
    if (!selectedVault || !publicClient) {
      setActivePolicy(null);
      setConnectedAgentEnabled(false);
      return;
    }
    const targetAgent = isAddress(agentAddress) ? agentAddress : selectedVault.agents[0];
    let cancelled = false;

    if (!targetAgent || !isAddress(targetAgent)) {
      setActivePolicy(null);
    } else {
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
          if (address && targetAgent.toLowerCase() === address.toLowerCase()) {
            setConnectedAgentEnabled(p.enabled);
          }
        })
        .catch(() => {
          if (!cancelled) setActivePolicy(null);
        });
    }

    if (!address) {
      setConnectedAgentEnabled(false);
    } else if (!targetAgent || targetAgent.toLowerCase() !== address.toLowerCase()) {
      publicClient
        .readContract({
          address: CONTRACTS.cofferVault,
          abi: COFFER_VAULT_ABI,
          functionName: "getAgentPolicy",
          args: [BigInt(selectedVault.vaultId), address],
        })
        .then((p) => {
          if (!cancelled) setConnectedAgentEnabled(p.enabled);
        })
        .catch(() => {
          if (!cancelled) setConnectedAgentEnabled(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [selectedVault, agentAddress, address, publicClient]);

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
      setKeyBusy("createVault", true);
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
      setBanner({
        kind: "ok",
        text: `Vault #${newId} ("${label}") is live with sealed RFQ support enabled.`,
        tx: hash,
      });
      await refreshChainState(newId);
    } catch (err) {
      console.error("[Coffer] createVault failed:", err);
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setKeyBusy("createVault", false);
    }
  }

  async function handleCapitalAction() {
    if (!selectedVault) return;
    setBanner(null);
    const mode = capitalMode;
    try {
      const ctx = await requireWallet();
      if (!ctx) return;
      const { address: user, writeContractAsync: wc, publicClient: pc } = ctx;
      const atomic = parseUsdcAtomic(capitalAmount);
      if (atomic <= 0n) throw new Error("Enter an amount greater than 0.");

      setKeyBusy("capital", true);

      if (mode === "deposit") {
        const isOp = await pc.readContract({
          address: CONTRACTS.cusdcMock,
          abi: CUSDC_MOCK_ABI,
          functionName: "isOperator",
          args: [user, CONTRACTS.cofferVault],
        });
        if (!isOp) {
          setBanner({ kind: "warn", text: "Approving vault deposits on cUSDC..." });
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

      setBanner({ kind: "warn", text: "Encrypting amount in your browser..." });
      const enc = await sdk.encrypt({
        values: [{ type: "euint64", value: atomic }],
        contractAddress: CONTRACTS.cofferVault,
        userAddress: user,
      });

      const hash = await wc({
        chainId: BSC_TESTNET_CHAIN_ID,
        address: CONTRACTS.cofferVault,
        abi: COFFER_VAULT_ABI,
        functionName: mode,
        args: [BigInt(selectedVault.vaultId), enc.encryptedValues[0], enc.inputProof],
        gasPrice: BSC_TESTNET_GAS_PRICE,
      });
      await pc.waitForTransactionReceipt({ hash });
      const wasUnlocked = Boolean(unlockedVaults[selectedVault.vaultId]);
      setBanner({
        kind: "ok",
        text:
          mode === "deposit"
            ? wasUnlocked
              ? `Deposited $${formatUsdcAtomic(atomic)} cUSDC into Vault #${selectedVault.vaultId}. Updating your private balance...`
              : `Deposited $${formatUsdcAtomic(atomic)} cUSDC into Vault #${selectedVault.vaultId}. Click Reveal on the vault card to view your balance.`
            : `Processed withdrawal of $${formatUsdcAtomic(atomic)} cUSDC.`,
        tx: hash,
      });
      const [freshVaults] = await Promise.all([
        refreshChainState(selectedVault.vaultId),
        refreshWalletBalanceAfterTx(),
      ]);
      const updatedVault = freshVaults?.find((v) => v.vaultId === selectedVault.vaultId);
      if (wasUnlocked && updatedVault) {
        void redecryptVaultSilently(updatedVault);
      } else {
        setDecryptedByVault((prev) => {
          const next = { ...prev };
          delete next[selectedVault.vaultId];
          return next;
        });
      }
    } catch (err) {
      console.error(`[Coffer] ${mode} failed:`, err);
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setKeyBusy("capital", false);
    }
  }

  async function handleRevealWalletInline() {
    setBanner(null);
    try {
      await revealWalletBalance();
    } catch (err) {
      console.error("[Coffer] inline wallet reveal failed:", err);
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    }
  }

  async function handleToggleVaultBalance() {
    if (!selectedVault) return;
    setBanner(null);
    if (decryptedBalance !== null) {
      setUnlockedVaults((prev) => ({ ...prev, [selectedVault.vaultId]: false }));
      setDecryptedByVault((prev) => {
        const next = { ...prev };
        delete next[selectedVault.vaultId];
        return next;
      });
      return;
    }
    try {
      const ctx = await requireWallet();
      if (!ctx) return;
      setKeyBusy("decryptBalance", true);
      const res = await withAutoReauth(connector, () =>
        sdk.decryption.decryptValues([
          { encryptedValue: selectedVault.encBalance, contractAddress: CONTRACTS.cofferVault },
          { encryptedValue: selectedVault.encTotalSpent, contractAddress: CONTRACTS.cofferVault },
        ]),
      );
      setDecryptedByVault((prev) => ({
        ...prev,
        [selectedVault.vaultId]: {
          balance: decodeDecryptedBigInt(res[selectedVault.encBalance]),
          totalSpent: decodeDecryptedBigInt(res[selectedVault.encTotalSpent]),
        },
      }));
      setUnlockedVaults((prev) => ({ ...prev, [selectedVault.vaultId]: true }));
      setBanner({ kind: "ok", text: `Vault #${selectedVault.vaultId} balance decrypted locally in your browser.` });
    } catch (err) {
      console.error("[Coffer] decryptBalance failed:", err);
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setKeyBusy("decryptBalance", false);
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

      setKeyBusy("setPolicy", true);
      setBanner({ kind: "warn", text: "Encrypting spending rules in your browser..." });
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
      if (agentAddress.toLowerCase() === user.toLowerCase()) {
        setConnectedAgentEnabled(true);
      }
      setBanner({
        kind: "ok",
        text: `Encrypted spending rules saved for ${shortenHex(agentAddress, 6, 4)}.`,
        tx: hash,
      });
      await refreshChainState(selectedVault.vaultId);
    } catch (err) {
      console.error("[Coffer] setPolicy failed:", err);
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setKeyBusy("setPolicy", false);
    }
  }

  async function handleDecryptPolicy() {
    if (!activePolicy || isZeroHandle(activePolicy.encSpentTotal)) return;
    setBanner(null);
    try {
      const ctx = await requireWallet();
      if (!ctx) return;
      setKeyBusy("decryptPolicy", true);
      const res = await withAutoReauth(connector, () =>
        sdk.decryption.decryptValues([
          { encryptedValue: activePolicy.encPerTxLimit, contractAddress: CONTRACTS.cofferVault },
          { encryptedValue: activePolicy.encEpochLimit, contractAddress: CONTRACTS.cofferVault },
          { encryptedValue: activePolicy.encTotalAllowance, contractAddress: CONTRACTS.cofferVault },
          { encryptedValue: activePolicy.encMinTreasuryFloor, contractAddress: CONTRACTS.cofferVault },
          { encryptedValue: activePolicy.encSpentInEpoch, contractAddress: CONTRACTS.cofferVault },
          { encryptedValue: activePolicy.encSpentTotal, contractAddress: CONTRACTS.cofferVault },
        ]),
      );
      setDecryptedPolicy({
        perTx: decodeDecryptedBigInt(res[activePolicy.encPerTxLimit]),
        epoch: decodeDecryptedBigInt(res[activePolicy.encEpochLimit]),
        total: decodeDecryptedBigInt(res[activePolicy.encTotalAllowance]),
        floor: decodeDecryptedBigInt(res[activePolicy.encMinTreasuryFloor]),
        spentEpoch: decodeDecryptedBigInt(res[activePolicy.encSpentInEpoch]),
        spentTotal: decodeDecryptedBigInt(res[activePolicy.encSpentTotal]),
      });
      setBanner({ kind: "ok", text: "Spending rules decrypted locally." });
    } catch (err) {
      console.error("[Coffer] decryptPolicy failed:", err);
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setKeyBusy("decryptPolicy", false);
    }
  }

  async function handleRevokeAgent() {
    if (!selectedVault || !isAddress(agentAddress)) return;
    setBanner(null);
    try {
      const ctx = await requireWallet();
      if (!ctx) return;
      const { address: user, writeContractAsync: wc, publicClient: pc } = ctx;
      setKeyBusy("revokeAgent", true);
      const hash = await wc({
        chainId: BSC_TESTNET_CHAIN_ID,
        address: CONTRACTS.cofferVault,
        abi: COFFER_VAULT_ABI,
        functionName: "revokeAgent",
        args: [BigInt(selectedVault.vaultId), agentAddress as `0x${string}`],
        gasPrice: BSC_TESTNET_GAS_PRICE,
      });
      await pc.waitForTransactionReceipt({ hash });
      if (agentAddress.toLowerCase() === user.toLowerCase()) {
        setConnectedAgentEnabled(false);
      }
      setBanner({ kind: "ok", text: `Revoked agent ${shortenHex(agentAddress, 6, 4)}.`, tx: hash });
      await refreshChainState(selectedVault.vaultId);
    } catch (err) {
      console.error("[Coffer] revokeAgent failed:", err);
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setKeyBusy("revokeAgent", false);
    }
  }

  async function executeAgentSpend(amountStr: string, memoLabel: string, isAttackSim: boolean) {
    if (!selectedVault) return;
    setBanner(null);
    const busyKey = isAttackSim ? "attackSim" : "agentSpend";
    try {
      const ctx = await requireWallet();
      if (!ctx) return;
      const { address: user, writeContractAsync: wc, publicClient: pc } = ctx;
      if (!isAddress(spendRecipient)) throw new Error("Enter a valid 0x recipient address.");
      const atomic = parseUsdcAtomic(amountStr);
      if (atomic <= 0n) throw new Error("Enter a spend amount greater than 0.");

      setKeyBusy(busyKey, true);

      // Fail fast before encrypting or opening MetaMask if this wallet isn't enabled on the vault.
      const policy = await pc.readContract({
        address: CONTRACTS.cofferVault,
        abi: COFFER_VAULT_ABI,
        functionName: "getAgentPolicy",
        args: [BigInt(selectedVault.vaultId), user],
      });
      if (!policy.enabled) {
        if (isSelectedOwner) {
          throw new Error("Save your encrypted spending rules under Spending Rules before sending payments.");
        }
        if (userOwnedVault) {
          throw new Error(
            `Your wallet isn't authorized to spend from Vault #${selectedVault.vaultId}. Switch to your Vault #${userOwnedVault.vaultId} above to test live payments.`,
          );
        }
        throw new Error(
          `Your wallet isn't authorized to spend from Vault #${selectedVault.vaultId}. Create your own vault to test live payments.`,
        );
      }

      setBanner({
        kind: "warn",
        text: isAttackSim
          ? "Encrypting $500.00 stress test..."
          : `Encrypting $${formatUsdcAtomic(atomic)} payment...`,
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
      const wasUnlocked = Boolean(unlockedVaults[selectedVault.vaultId]);
      setActiveTab("activity");
      setBanner({
        kind: isAttackSim ? "warn" : "ok",
        text: isAttackSim
          ? "Over-limit request blocked silently at $0.00. Click Decrypt on the latest receipt to verify."
          : `Payment of $${formatUsdcAtomic(atomic)} submitted through the blind firewall.`,
        tx: hash,
      });
      const freshVaults = await refreshChainState(selectedVault.vaultId);
      const updatedVault = freshVaults?.find((v) => v.vaultId === selectedVault.vaultId);
      if (wasUnlocked && updatedVault) {
        void redecryptVaultSilently(updatedVault);
      } else {
        setDecryptedByVault((prev) => {
          const next = { ...prev };
          delete next[selectedVault.vaultId];
          return next;
        });
      }
    } catch (err) {
      console.error(`[Coffer] ${busyKey} failed:`, err);
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setKeyBusy(busyKey, false);
    }
  }

  async function handleDecryptReceipt(rec: SerializedReceipt) {
    setBanner(null);
    const busyKey = `decryptReceipt-${rec.receiptId}`;
    try {
      const ctx = await requireWallet();
      if (!ctx) return;
      setKeyBusy(busyKey, true);
      const res = await withAutoReauth(connector, () =>
        sdk.decryption.decryptValues([
          { encryptedValue: rec.encRequested, contractAddress: CONTRACTS.cofferVault },
          { encryptedValue: rec.encExecuted, contractAddress: CONTRACTS.cofferVault },
          { encryptedValue: rec.encApproved, contractAddress: CONTRACTS.cofferVault },
        ]),
      );
      setDecryptedReceipts((prev) => ({
        ...prev,
        [rec.receiptId]: {
          requested: decodeDecryptedBigInt(res[rec.encRequested]),
          executed: decodeDecryptedBigInt(res[rec.encExecuted]),
          approved: decodeDecryptedBool(res[rec.encApproved]),
        },
      }));
    } catch (err) {
      console.error("[Coffer] decryptReceipt failed:", err);
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setKeyBusy(busyKey, false);
    }
  }

  return (
    <div className="space-y-9">
      {/* Calm, High-Impact Editorial Hero */}
      <section className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-[#0A5C46]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#0A5C46]" />
            <span>Confidential Treasuries · BNB Smart Chain Testnet</span>
          </div>
          <h1 className="mt-3 text-balance text-4xl font-semibold leading-[1.06] tracking-[-0.042em] text-[#0B0E11] sm:text-[48px]">
            Private treasuries for AI agents.
          </h1>
          <p className="mt-3.5 max-w-xl text-[15px] leading-relaxed text-[#585D65] sm:text-base">
            Set encrypted spending limits your agents cannot read or bypass. Over-limit payments quietly settle to zero.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowHowModal(true)}
            className="btn-secondary !h-10 !rounded-full !px-4 !text-xs"
          >
            <Question size={15} weight="bold" />
            How it works
          </button>
          <button
            type="button"
            onClick={() => setShowCreateVault(true)}
            className="btn-primary !h-10 !rounded-full !px-4.5 !text-xs"
          >
            <Plus size={15} weight="bold" />
            New Vault
          </button>
        </div>
      </section>

      {/* Vault Selector Strip */}
      <section className="flex flex-wrap items-center justify-between gap-3 border-y border-black/[0.065] py-4">
        <div className="flex flex-wrap items-center gap-2">
          {vaults.map((v) => {
            const active = v.vaultId === selectedVault?.vaultId;
            const ownedByUser = Boolean(mounted && address && v.owner.toLowerCase() === address.toLowerCase());
            return (
              <button
                key={v.vaultId}
                type="button"
                onClick={() => setSelectedVaultId(v.vaultId)}
                className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-medium transition active:scale-[0.98] ${
                  active
                    ? "border-[#0A5C46] bg-[#0A5C46] text-white shadow-[0_4px_12px_-4px_rgba(10,92,70,0.45)]"
                    : "border-black/[0.08] bg-white text-[#0B0E11] hover:border-black/20"
                }`}
              >
                <span className={`font-mono ${active ? "text-white/75" : "text-[#848A94]"}`}>#{v.vaultId}</span>
                <span>{v.label}</span>
                {ownedByUser && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tracking-[0.02em] ${
                      active ? "bg-white/15 text-[#A7F3D0]" : "bg-[#E8F4EF] text-[#0A5C46]"
                    }`}
                  >
                    Yours
                  </span>
                )}
                {v.certifiedSolvent && (
                  <CheckCircle
                    size={14}
                    weight="fill"
                    className={active ? "text-[#34D399]" : "text-[#0A5C46]"}
                  />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3 text-xs text-[#848A94]">
          <span className="hidden tabular-nums sm:inline">
            {counts.vaults} vaults · {counts.receipts} receipts · {counts.quotes} RFQs
          </span>
          <button
            type="button"
            onClick={() => refreshChainState(selectedVault?.vaultId)}
            disabled={refreshing}
            aria-label="Sync on-chain state"
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-3 text-xs font-medium text-[#585D65] transition hover:text-[#0B0E11] disabled:opacity-45"
          >
            <ArrowsClockwise size={13} className={refreshing ? "animate-spin" : ""} />
            {refreshing ? "Syncing" : "Sync"}
          </button>
        </div>
      </section>

      {/* Action Feedback Toast */}
      {banner && <StatusNotice banner={banner} onDismiss={() => setBanner(null)} />}

      {/* Asymmetric 12-Column Master Stage */}
      {selectedVault && (
        <div className="grid grid-cols-1 items-start gap-7 lg:grid-cols-12">
          {/* LEFT 5 COLUMNS: Signature Sovereign Emerald Vault Card + Simple Capital Bar */}
          <div className="space-y-5 lg:col-span-5">
            <div className="vault-card-sovereign p-6 sm:p-7">
              <div className="flex flex-wrap items-start justify-between gap-2.5">
                <div className="min-w-0">
                  <span className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-white/60">
                    Vault #{selectedVault.vaultId}
                  </span>
                  <h2 className="mt-1 text-xl font-semibold tracking-[-0.025em] text-white">
                    {selectedVault.label}
                  </h2>
                </div>
                {selectedVault.certifiedSolvent && (
                  <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#34D399]/30 bg-[#34D399]/15 px-3 py-1 text-[11px] font-semibold text-[#A7F3D0]">
                    <CheckCircle size={13} weight="fill" className="shrink-0 text-[#34D399]" />
                    Solvent ≥ ${formatUsdcAtomic(selectedVault.certifiedThreshold)}
                  </span>
                )}
              </div>

              {/* Monumental Balance Focal Point */}
              <div className="mt-8">
                <div className="text-xs font-medium text-white/60">
                  {decryptedBalance !== null ? "Available balance" : "Encrypted balance"}
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    {decryptedBalance !== null ? (
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono text-4xl font-semibold tracking-[-0.03em] tabular-nums text-white">
                          ${formatUsdcAtomic(decryptedBalance.balance)}
                        </span>
                        <span className="font-mono text-xs text-white/60">cUSDC</span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2.5">
                        <LockKey size={22} weight="bold" className="text-[#34D399]" />
                        <span className="text-3xl font-semibold tracking-[-0.03em] text-white">Sealed</span>
                      </div>
                    )}
                    <div className="mt-1.5 font-mono text-[11px] text-white/50">
                      {decryptedBalance !== null
                        ? isBusy("decryptBalance")
                          ? "Updating encrypted balance..."
                          : "Decrypted locally in your browser"
                        : `Handle ${shortenHex(selectedVault.encBalance, 4, 4)}`}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleToggleVaultBalance}
                    disabled={isBusy("decryptBalance")}
                    className="glass-chip-dark inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium text-white disabled:opacity-50"
                  >
                    {decryptedBalance !== null ? <EyeSlash size={14} weight="bold" /> : <Eye size={14} weight="bold" />}
                    {isBusy("decryptBalance")
                      ? decryptedBalance !== null
                        ? "Updating..."
                        : "Revealing..."
                      : decryptedBalance !== null
                        ? "Hide"
                        : "Reveal"}
                  </button>
                </div>
              </div>

              {/* Quiet Vault Metadata Strip */}
              <div className="mt-8 grid grid-cols-3 gap-3 border-t border-white/12 pt-5 text-xs">
                <div>
                  <div className="text-white/50">Total spent</div>
                  <div className="mt-1 font-mono font-medium tabular-nums text-white">
                    {decryptedBalance !== null ? `$${formatUsdcAtomic(decryptedBalance.totalSpent)}` : "Sealed"}
                  </div>
                </div>
                <div>
                  <div className="text-white/50">Owner</div>
                  <div className="mt-1 font-mono font-medium text-white">
                    {mounted && isSelectedOwner ? (
                      <span className="font-sans text-[#A7F3D0]">You</span>
                    ) : (
                      shortenHex(selectedVault.owner, 4, 4)
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-white/50">Agents</div>
                  <div className="mt-1 font-medium text-white">
                    {selectedVault.agents.length === 0
                      ? "None yet"
                      : `${selectedVault.agents.length} authorized`}
                  </div>
                </div>
              </div>
            </div>

            {/* Clean Capital Transfer Card */}
            <div className="card-arch p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <div className="segmented-track">
                  <button
                    type="button"
                    disabled={isBusy("capital")}
                    onClick={() => setCapitalMode("deposit")}
                    className={`segmented-pill !px-3.5 !py-1.5 !text-xs ${
                      capitalMode === "deposit" ? "segmented-pill-active" : ""
                    }`}
                  >
                    <ArrowDownLeft size={13} /> Deposit
                  </button>
                  <button
                    type="button"
                    disabled={isBusy("capital")}
                    onClick={() => setCapitalMode("withdraw")}
                    className={`segmented-pill !px-3.5 !py-1.5 !text-xs ${
                      capitalMode === "withdraw" ? "segmented-pill-active" : ""
                    }`}
                  >
                    <ArrowUpRight size={13} /> Withdraw
                  </button>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-[#585D65]">
                  {mounted && isConnected && capitalMode === "deposit" ? (
                    walletCusdcBalance !== null ? (
                      <>
                        <span className="text-[#848A94]">Wallet</span>
                        <span className="font-mono font-semibold tabular-nums text-[#0B0E11]">
                          ${formatUsdcAtomic(walletCusdcBalance)}
                        </span>
                        {walletCusdcBalance === 0n && (
                          <button
                            type="button"
                            onClick={openShieldModal}
                            className="ml-1 font-medium text-[#0A5C46] hover:underline"
                          >
                            Get cUSDC
                          </button>
                        )}
                      </>
                    ) : hasNonZeroCusdc ? (
                      <>
                        <span className="text-[#848A94]">Wallet: Sealed</span>
                        <span aria-hidden="true" className="text-black/20">
                          ·
                        </span>
                        <button
                          type="button"
                          onClick={handleRevealWalletInline}
                          disabled={revealingWallet}
                          className="font-medium text-[#0A5C46] hover:underline disabled:opacity-45"
                        >
                          {revealingWallet ? "Revealing..." : "Reveal"}
                        </button>
                      </>
                    ) : (
                      <>
                        <span className="font-mono tabular-nums text-[#848A94]">$0.00</span>
                        <span aria-hidden="true" className="text-black/20">
                          ·
                        </span>
                        <button
                          type="button"
                          onClick={openShieldModal}
                          className="font-medium text-[#0A5C46] hover:underline"
                        >
                          Get cUSDC
                        </button>
                      </>
                    )
                  ) : mounted && isConnected && capitalMode === "withdraw" && decryptedBalance !== null ? (
                    <>
                      <span className="text-[#848A94]">Available</span>
                      <span className="font-mono font-semibold tabular-nums text-[#0B0E11]">
                        ${formatUsdcAtomic(decryptedBalance.balance)}
                      </span>
                    </>
                  ) : (
                    <span className="text-[#848A94]">cUSDC</span>
                  )}
                </div>
              </div>

              <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
                <div className="relative flex-1">
                  <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 font-mono text-sm text-[#848A94]">
                    $
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-label="Amount in cUSDC"
                    value={capitalAmount}
                    onChange={(e) => setCapitalAmount(e.target.value)}
                    placeholder="100.00"
                    className={`input-field !h-10 !pl-7 font-mono tabular-nums ${
                      maxCapitalAtomic !== null ? "!pr-14" : ""
                    }`}
                  />
                  {maxCapitalAtomic !== null && (
                    <button
                      type="button"
                      onClick={() => setCapitalAmount(formatUsdcInput(maxCapitalAtomic))}
                      className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md bg-[#E8F4EF] px-2 py-0.5 text-[11px] font-semibold text-[#0A5C46] transition hover:bg-[#D5ECE2]"
                    >
                      Max
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleCapitalAction}
                  disabled={isBusy("capital") || (isConnected && capitalMode === "withdraw" && !isSelectedOwner)}
                  className="btn-primary !h-10 shrink-0 !px-5"
                >
                  {isBusy("capital")
                    ? "Encrypting..."
                    : capitalMode === "deposit"
                      ? "Deposit"
                      : "Withdraw"}
                </button>
              </div>
              {mounted && isConnected && !isSelectedOwner && (
                <p className="mt-3 text-[11px] leading-relaxed text-[#848A94]">
                  {capitalMode === "deposit" ? (
                    <>
                      Vault #{selectedVault.vaultId} belongs to {shortenHex(selectedVault.owner, 4, 4)}.{" "}
                      {userOwnedVault ? (
                        <button
                          type="button"
                          onClick={() => setSelectedVaultId(userOwnedVault.vaultId)}
                          className="font-medium text-[#0A5C46] hover:underline"
                        >
                          Switch to Vault #{userOwnedVault.vaultId}
                        </button>
                      ) : (
                        "Create your own vault to fund a personal treasury."
                      )}
                    </>
                  ) : (
                    `Only Vault #${selectedVault.vaultId}'s owner can withdraw funds.`
                  )}
                </p>
              )}
            </div>
          </div>

          {/* RIGHT 7 COLUMNS: Progressive Disclosure Workspace (Activity / Spending Rules / Agent Spend) */}
          <div className="card-arch p-5 sm:p-7 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.065] pb-5">
              <div className="segmented-track">
                {(
                  [
                    { id: "activity", label: `Activity (${vaultReceipts.length})` },
                    { id: "rules", label: "Spending Rules" },
                    { id: "spend", label: "Agent Spend" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`segmented-pill !px-3.5 !py-1.5 !text-xs ${
                      activeTab === t.id ? "segmented-pill-active" : ""
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {activePolicy?.enabled && (
                <span className="badge-pill bg-[#E8F4EF] text-[#0A5C46]">
                  <ShieldCheck size={12} weight="fill" /> Firewall armed
                </span>
              )}
            </div>

            {/* TAB 1: ACTIVITY & RECEIPTS (DEFAULT CLEAN VIEW) */}
            {activeTab === "activity" && (
              <div className="mt-5 space-y-5">
                {/* Context-Aware Firewall Action Bar */}
                {showNonAgentHint ? (
                  isSelectedOwner ? (
                    <div className="flex flex-col gap-3.5 rounded-2xl border border-[#0A5C46]/14 bg-[#F4FAF7] p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-start gap-3">
                        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#0A5C46]/15 bg-white text-[#0A5C46] shadow-[0_1px_2px_rgba(10,92,70,0.06)]">
                          <Sliders size={16} weight="bold" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold tracking-[-0.015em] text-[#0B0E11]">
                            Arm your firewall
                          </div>
                          <p className="mt-0.5 text-xs leading-relaxed text-[#585D65]">
                            Save your encrypted spending rules first to test live payments and over-limit blocks.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab("rules")}
                        className="btn-primary !h-9 shrink-0 !rounded-full !px-4 !text-xs"
                      >
                        Set Rules
                        <ArrowRight size={13} weight="bold" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-3.5 rounded-2xl border border-black/[0.07] bg-[#F7F7F4] p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-start gap-3">
                        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-black/[0.07] bg-white text-[#585D65] shadow-[0_1px_2px_rgba(11,14,17,0.04)]">
                          <LockKey size={16} weight="bold" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold tracking-[-0.015em] text-[#0B0E11]">
                            {userOwnedVault ? "Read-only vault" : "Read-only preview"}
                          </div>
                          <p className="mt-0.5 text-xs leading-relaxed text-[#585D65]">
                            {userOwnedVault
                              ? `Only Vault #${selectedVault.vaultId}'s authorized agent can spend here. Switch to your vault to test the firewall live.`
                              : `Only Vault #${selectedVault.vaultId}'s authorized agent can spend here. Create your own vault to test live.`}
                          </p>
                        </div>
                      </div>
                      {userOwnedVault ? (
                        <button
                          type="button"
                          onClick={() => setSelectedVaultId(userOwnedVault.vaultId)}
                          className="btn-secondary !h-9 shrink-0 !rounded-full !px-4 !text-xs"
                        >
                          Open Vault #{userOwnedVault.vaultId}
                          <ArrowRight size={13} weight="bold" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setShowCreateVault(true)}
                          className="btn-primary !h-9 shrink-0 !rounded-full !px-4 !text-xs"
                        >
                          <Plus size={14} weight="bold" />
                          New Vault
                        </button>
                      )}
                    </div>
                  )
                ) : (
                  <div className="flex flex-col gap-3.5 rounded-2xl border border-black/[0.07] bg-[#F7F7F4] p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#A3272B]/15 bg-white text-[#A3272B] shadow-[0_1px_2px_rgba(163,39,43,0.06)]">
                        <ShieldWarning size={16} weight="bold" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold tracking-[-0.015em] text-[#0B0E11]">
                          Firewall stress test
                        </div>
                        <p className="mt-0.5 text-xs leading-relaxed text-[#585D65]">
                          Submit an over-limit $500 request. It settles silently at $0.00 without exposing your limits.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSpendAmount("500");
                        setSpendMemo("coffer:prompt-injection-drain");
                        void executeAgentSpend("500", "coffer:prompt-injection-drain", true);
                      }}
                      disabled={isBusy("attackSim")}
                      className="btn-danger-outline !h-9 shrink-0 !rounded-full !px-4 !text-xs"
                    >
                      <WarningOctagon size={14} weight="bold" />
                      {isBusy("attackSim") ? "Simulating..." : "Simulate $500 Attack"}
                    </button>
                  </div>
                )}

                {/* Clean Mercury / Apple Card Style Activity Ledger */}
                {vaultReceipts.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-black/12 px-6 py-12 text-center text-sm text-[#585D65]">
                    No payments yet on Vault #{selectedVault.vaultId}. Run a spend or simulate an attack above.
                  </div>
                ) : (
                  <div className="divide-y divide-black/[0.06]">
                    {vaultReceipts.map((rec) => {
                      const dec = decryptedReceipts[rec.receiptId];
                      const busy = isBusy(`decryptReceipt-${rec.receiptId}`);
                      const seeded = SEEDED_RECEIPT_CONTEXT[rec.receiptId];
                      const tone = dec
                        ? dec.approved
                          ? "green"
                          : "red"
                        : seeded
                          ? seeded.outcomeTone
                          : "blue";
                      const rowTitle = seeded
                        ? seeded.title
                        : dec
                          ? dec.approved
                            ? "Agent Payment"
                            : "Blocked Spend Attempt"
                          : "Confidential Payment";
                      const rowSummary = seeded
                        ? seeded.summary
                        : dec
                          ? dec.approved
                            ? "Cleared within hidden spending rules."
                            : `Requested $${formatUsdcAtomic(dec.requested)} — exceeded hidden spending rules and settled at $0.00.`
                          : `Encrypted settlement · Handle ${shortenHex(rec.encExecuted, 4, 4)}`;

                      return (
                        <div key={rec.receiptId} className="py-4 first:pt-1 last:pb-0">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`h-2 w-2 shrink-0 rounded-full ${
                                    tone === "green"
                                      ? "bg-[#0A5C46]"
                                      : tone === "red"
                                        ? "bg-[#A3272B]"
                                        : "bg-[#184E8C]"
                                  }`}
                                />
                                <span className="text-sm font-semibold tracking-[-0.015em] text-[#0B0E11]">
                                  {rowTitle}
                                </span>
                                <span className="font-mono text-[11px] text-[#848A94]">#{rec.receiptId}</span>
                              </div>
                              <p className="mt-1 text-xs leading-relaxed text-[#585D65]">{rowSummary}</p>
                              <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#848A94]">
                                <span>{formatTimestamp(rec.timestamp)}</span>
                                <span aria-hidden="true" className="text-black/20">
                                  ·
                                </span>
                                <span>To {shortenHex(rec.recipient, 4, 4)}</span>
                                {seeded && (
                                  <>
                                    <span aria-hidden="true" className="hidden text-black/20 sm:inline">
                                      ·
                                    </span>
                                    <a
                                      href={txExplorerUrl(seeded.txHash)}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 font-medium text-[#0A5C46] hover:underline"
                                    >
                                      BscScan <ArrowSquareOut size={11} />
                                    </a>
                                  </>
                                )}
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center justify-between gap-2.5 sm:flex-col sm:items-end sm:gap-1.5">
                              {dec ? (
                                <div className="flex items-center gap-2 sm:flex-col sm:items-end sm:gap-1">
                                  <div className="flex items-center gap-2">
                                    <span
                                      className={`font-mono text-sm font-semibold tabular-nums ${
                                        dec.approved ? "text-[#0A5C46]" : "text-[#A3272B]"
                                      }`}
                                    >
                                      ${formatUsdcAtomic(dec.executed)}
                                    </span>
                                    <span
                                      className={`badge-pill ${
                                        dec.approved
                                          ? "bg-[#E8F4EF] text-[#0A5C46]"
                                          : "bg-[#FDEEEF] text-[#A3272B]"
                                      }`}
                                    >
                                      {dec.approved ? "Approved" : "Blocked"}
                                    </span>
                                  </div>
                                  {!dec.approved && (
                                    <span className="font-mono text-[11px] tabular-nums text-[#848A94]">
                                      of ${formatUsdcAtomic(dec.requested)} requested
                                    </span>
                                  )}
                                </div>
                              ) : seeded ? (
                                <span
                                  className={`badge-pill ${
                                    seeded.outcomeTone === "green"
                                      ? "bg-[#E8F4EF] text-[#0A5C46]"
                                      : seeded.outcomeTone === "red"
                                        ? "bg-[#FDEEEF] text-[#A3272B]"
                                        : "bg-[#EAF2FC] text-[#184E8C]"
                                  }`}
                                >
                                  {seeded.outcomeBadge}
                                </span>
                              ) : (
                                <span className="badge-pill bg-[#EAF2FC] text-[#184E8C]">Sealed</span>
                              )}

                              <button
                                type="button"
                                onClick={() => handleDecryptReceipt(rec)}
                                disabled={busy}
                                className={
                                  dec
                                    ? "inline-flex items-center gap-1 text-[11px] font-medium text-[#848A94] transition hover:text-[#0B0E11] disabled:opacity-45"
                                    : "inline-flex h-7 items-center gap-1 rounded-full border border-black/[0.09] bg-white px-3 text-[11px] font-medium text-[#0B0E11] transition hover:bg-[#F7F7F4] disabled:opacity-45"
                                }
                              >
                                <Eye size={12} />
                                {busy ? "Decrypting..." : dec ? "Refresh" : "Decrypt"}
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: SPENDING RULES (4-RULE BLIND POLICY FIREWALL) */}
            {activeTab === "rules" && (
              <div className="mt-5 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold tracking-[-0.02em] text-[#0B0E11]">
                      Blind spending rules
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-[#585D65]">
                      All four limits are encrypted before leaving your browser. Agents can spend without ever seeing
                      their caps.
                    </p>
                  </div>
                  {activePolicy && !isZeroHandle(activePolicy.encSpentTotal) && (
                    <button
                      type="button"
                      onClick={handleDecryptPolicy}
                      disabled={isBusy("decryptPolicy")}
                      className="btn-secondary !h-8 !rounded-full !px-3.5 !py-0 !text-xs"
                    >
                      <Eye size={13} weight="bold" />
                      {isBusy("decryptPolicy") ? "Revealing..." : "Reveal current rules"}
                    </button>
                  )}
                </div>

                {decryptedPolicy && (
                  <div className="rounded-2xl border border-black/[0.07] bg-[#F7F7F4] p-4">
                    <div className="flex items-center justify-between gap-2 pb-3 text-xs">
                      <span className="font-semibold tracking-[-0.015em] text-[#0B0E11]">
                        Current encrypted limits
                      </span>
                      <span className="font-mono text-[11px] text-[#0A5C46]">Decrypted locally</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                      <div className="rounded-xl border border-black/[0.055] bg-white px-3.5 py-2.5">
                        <div className="text-[10px] font-medium uppercase tracking-[0.06em] text-[#848A94]">
                          Per payment
                        </div>
                        <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#0B0E11]">
                          ${formatUsdcAtomic(decryptedPolicy.perTx)}
                        </div>
                      </div>
                      <div className="rounded-xl border border-black/[0.055] bg-white px-3.5 py-2.5">
                        <div className="text-[10px] font-medium uppercase tracking-[0.06em] text-[#848A94]">
                          Per cycle
                        </div>
                        <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#0B0E11]">
                          ${formatUsdcAtomic(decryptedPolicy.epoch)}
                        </div>
                      </div>
                      <div className="rounded-xl border border-black/[0.055] bg-white px-3.5 py-2.5">
                        <div className="text-[10px] font-medium uppercase tracking-[0.06em] text-[#848A94]">
                          Lifetime cap
                        </div>
                        <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#0B0E11]">
                          ${formatUsdcAtomic(decryptedPolicy.total)}
                        </div>
                      </div>
                      <div className="rounded-xl border border-black/[0.055] bg-white px-3.5 py-2.5">
                        <div className="text-[10px] font-medium uppercase tracking-[0.06em] text-[#848A94]">
                          Reserve floor
                        </div>
                        <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#0B0E11]">
                          ${formatUsdcAtomic(decryptedPolicy.floor)}
                        </div>
                      </div>
                      <div className="rounded-xl border border-black/[0.055] bg-white px-3.5 py-2.5">
                        <div className="text-[10px] font-medium uppercase tracking-[0.06em] text-[#848A94]">
                          Spent this cycle
                        </div>
                        <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#0A5C46]">
                          ${formatUsdcAtomic(decryptedPolicy.spentEpoch)}
                        </div>
                      </div>
                      <div className="rounded-xl border border-black/[0.055] bg-white px-3.5 py-2.5">
                        <div className="text-[10px] font-medium uppercase tracking-[0.06em] text-[#848A94]">
                          Spent lifetime
                        </div>
                        <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#0A5C46]">
                          ${formatUsdcAtomic(decryptedPolicy.spentTotal)}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="agent-address" className="text-xs font-medium text-[#0B0E11]">
                      Agent wallet
                    </label>
                    {address && (
                      <button
                        type="button"
                        onClick={() => setAgentAddress(address)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#0A5C46] hover:underline"
                      >
                        <UserCircle size={14} /> Use my wallet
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

                <div className="grid grid-cols-2 gap-3.5">
                  <div>
                    <label htmlFor="cap-pertx" className="block text-xs font-medium text-[#0B0E11]">
                      Max per payment ($)
                    </label>
                    <input
                      id="cap-pertx"
                      type="text"
                      inputMode="decimal"
                      value={perTxLimit}
                      onChange={(e) => setPerTxLimit(e.target.value)}
                      className="input-field mt-1.5 font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="cap-epoch" className="block text-xs font-medium text-[#0B0E11]">
                      Daily / cycle cap ($)
                    </label>
                    <input
                      id="cap-epoch"
                      type="text"
                      inputMode="decimal"
                      value={epochLimit}
                      onChange={(e) => setEpochLimit(e.target.value)}
                      className="input-field mt-1.5 font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="cap-total" className="block text-xs font-medium text-[#0B0E11]">
                      Lifetime cap ($)
                    </label>
                    <input
                      id="cap-total"
                      type="text"
                      inputMode="decimal"
                      value={totalAllowance}
                      onChange={(e) => setTotalAllowance(e.target.value)}
                      className="input-field mt-1.5 font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="cap-floor" className="block text-xs font-medium text-[#0B0E11]">
                      Protected reserve ($)
                    </label>
                    <input
                      id="cap-floor"
                      type="text"
                      inputMode="decimal"
                      value={reserveFloor}
                      onChange={(e) => setReserveFloor(e.target.value)}
                      className="input-field mt-1.5 font-mono tabular-nums"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-black/[0.06] bg-[#F7F7F4] px-4 py-3 text-xs">
                  <div className="flex items-center gap-2.5">
                    <label htmlFor="epoch-window" className="font-medium text-[#0B0E11]">
                      Cycle
                    </label>
                    <CofferSelect
                      id="epoch-window"
                      size="sm"
                      value={epochDuration}
                      options={CYCLE_OPTIONS}
                      onChange={setEpochDuration}
                      className="w-28"
                    />
                  </div>

                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#0B0E11]">
                    <input
                      type="checkbox"
                      checked={revealStatusToAgent}
                      onChange={(e) => setRevealStatusToAgent(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[#0A5C46]"
                    />
                    <span>Notify agent of approval status</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleSetPolicy}
                    disabled={isBusy("setPolicy") || isBusy("revokeAgent") || (isConnected && !isSelectedOwner)}
                    className="btn-primary !h-10 flex-1"
                  >
                    <Sliders size={15} weight="bold" />
                    {isBusy("setPolicy") ? "Encrypting rules..." : "Save Encrypted Rules"}
                  </button>
                  {activePolicy?.enabled && isSelectedOwner && (
                    <button
                      type="button"
                      onClick={handleRevokeAgent}
                      disabled={isBusy("revokeAgent") || isBusy("setPolicy")}
                      className="btn-danger-outline !h-10"
                    >
                      {isBusy("revokeAgent") ? "Revoking..." : "Revoke"}
                    </button>
                  )}
                </div>

                {!isSelectedOwner && isConnected && (
                  <p className="text-xs text-[#848A94]">
                    Vault #{selectedVault.vaultId} is owned by {shortenHex(selectedVault.owner, 6, 4)}. Create your own
                    vault to edit its rules.
                  </p>
                )}
              </div>
            )}

            {/* TAB 3: AGENT SPEND & CUSTOM ATTACK CONSOLE */}
            {activeTab === "spend" && (
              <div className="mt-5 space-y-5">
                <div>
                  <h3 className="text-base font-semibold tracking-[-0.02em] text-[#0B0E11]">
                    Send an encrypted payment
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#585D65]">
                    Authorized agents submit encrypted payment requests. Any amount above a hidden limit settles quietly
                    at $0.00.
                  </p>
                </div>

                <div>
                  <label htmlFor="spend-recipient" className="block text-xs font-medium text-[#0B0E11]">
                    Recipient address
                  </label>
                  <input
                    id="spend-recipient"
                    type="text"
                    value={spendRecipient}
                    onChange={(e) => setSpendRecipient(e.target.value)}
                    placeholder="0x..."
                    className="input-field mt-1.5 font-mono text-xs"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div>
                    <label htmlFor="spend-amount" className="block text-xs font-medium text-[#0B0E11]">
                      Amount (cUSDC)
                    </label>
                    <input
                      id="spend-amount"
                      type="text"
                      inputMode="decimal"
                      value={spendAmount}
                      onChange={(e) => setSpendAmount(e.target.value)}
                      placeholder="15.00"
                      className="input-field mt-1.5 font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="spend-memo" className="text-xs font-medium text-[#0B0E11]">
                        Reference memo
                      </label>
                      <span className="text-[11px] text-[#848A94]">Stored as hash</span>
                    </div>
                    <input
                      id="spend-memo"
                      type="text"
                      value={spendMemo}
                      onChange={(e) => setSpendMemo(e.target.value)}
                      className="input-field mt-1.5 font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-2.5 pt-1 sm:flex-row">
                  <button
                    type="button"
                    onClick={() => executeAgentSpend(spendAmount, spendMemo, false)}
                    disabled={isBusy("agentSpend")}
                    className="btn-primary !h-10 flex-1"
                  >
                    <PaperPlaneTilt size={15} weight="bold" />
                    {isBusy("agentSpend") ? "Sending..." : "Send Encrypted Payment"}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSpendAmount("500");
                      setSpendMemo("coffer:prompt-injection-drain");
                      void executeAgentSpend("500", "coffer:prompt-injection-drain", true);
                    }}
                    disabled={isBusy("attackSim")}
                    className="btn-danger-outline !h-10 flex-1"
                  >
                    <WarningOctagon size={15} weight="bold" />
                    {isBusy("attackSim") ? "Simulating..." : "Simulate $500 Attack"}
                  </button>
                </div>

                {showNonAgentHint && (
                  <p className="text-xs text-[#848A94]">
                    {isSelectedOwner
                      ? "Your wallet is not yet enabled as an agent on this vault. Add it under Spending Rules first."
                      : `Your connected wallet is not an enabled agent on Vault #${selectedVault.vaultId}. Create your own vault to test live agent payments.`}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Interactive Public Chain vs. Coffer Blind Firewall Trace Comparison */}
      <FirewallCompare />

      {/* Liquid Glass Create Vault Modal */}
      {showCreateVault && (
        <div
          className="glass-scrim fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-vault-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowCreateVault(false);
          }}
        >
          <div className="glass-sheet w-full max-w-md p-6">
            <div className="flex items-start justify-between gap-4 border-b border-black/[0.07] pb-4">
              <div>
                <h2 id="create-vault-title" className="text-base font-semibold tracking-[-0.02em] text-[#0B0E11]">
                  Create a new vault
                </h2>
                <p className="mt-0.5 text-xs text-[#585D65]">
                  Deploys an isolated confidential treasury with sealed RFQ settlement pre-enabled.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateVault(false)}
                aria-label="Close modal"
                className="rounded-full p-1.5 text-[#585D65] transition hover:bg-black/[0.06] hover:text-[#0B0E11]"
              >
                <X size={16} />
              </button>
            </div>

            <div className="mt-5">
              <label htmlFor="new-vault-label" className="block text-xs font-medium text-[#0B0E11]">
                Vault name
              </label>
              <input
                id="new-vault-label"
                type="text"
                value={newVaultLabel}
                onChange={(e) => setNewVaultLabel(e.target.value)}
                placeholder="Autonomous Ops Treasury"
                className="input-field mt-1.5 !h-10"
              />
            </div>

            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreateVault(false)}
                className="btn-secondary !h-9 !rounded-full !px-4 !text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCreateVault}
                disabled={isBusy("createVault")}
                className="btn-primary !h-9 !rounded-full !px-4 !text-xs"
              >
                {isBusy("createVault")
                  ? "Creating..."
                  : isConnected
                    ? "Create Vault"
                    : "Connect to Create"}
              </button>
            </div>
          </div>
        </div>
      )}

      <HowItWorksModal open={showHowModal} onClose={() => setShowHowModal(false)} />
    </div>
  );
}
