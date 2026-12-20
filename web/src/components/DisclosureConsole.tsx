"use client";

import { useCallback, useState } from "react";
import { useAccount, usePublicClient, useSwitchChain, useWriteContract } from "wagmi";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import { isAddress } from "viem";
import {
  ArrowSquareOut,
  Certificate,
  CheckCircle,
  Eye,
  Key,
  LockKey,
  ShieldCheck,
  ShieldSlash,
} from "@phosphor-icons/react";
import { COFFER_VAULT_ABI } from "@/lib/abis";
import {
  BSC_TESTNET_CHAIN_ID,
  BSC_TESTNET_GAS_PRICE,
  CONTRACTS,
  txExplorerUrl,
} from "@/lib/contracts";
import {
  decodeDecryptedBigInt,
  decodeDecryptedBool,
  formatErrorMessage,
  formatTimestamp,
  formatUsdcAtomic,
  formatVaultSelectOption,
  isZeroHandle,
  parseUsdcAtomic,
  shortenHex,
} from "@/lib/format";
import type { SerializedReceipt, SerializedVault } from "@/lib/onchain";
import { WalletReadinessBar } from "./WalletReadinessBar";

interface DisclosureConsoleProps {
  initialVaults: SerializedVault[];
  initialReceipts: SerializedReceipt[];
}

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function DisclosureConsole({ initialVaults, initialReceipts }: DisclosureConsoleProps) {
  const { address, chainId, isConnected } = useAccount();
  const { openConnectModal } = useConnectModal();
  const { switchChainAsync } = useSwitchChain();
  const publicClient = usePublicClient({ chainId: BSC_TESTNET_CHAIN_ID });
  const { writeContractAsync } = useWriteContract();
  const sdk = useZamaSDK();

  const [vaults, setVaults] = useState<SerializedVault[]>(initialVaults);
  const [receipts, setReceipts] = useState<SerializedReceipt[]>(initialReceipts);

  // Dial 1: 1-Bit KMS Solvency
  const [solvencyVaultId, setSolvencyVaultId] = useState<number>(initialVaults[0]?.vaultId ?? 1);
  const [thresholdInput, setThresholdInput] = useState("250");

  // Dial 2A: Owner Auditor Grant
  const [grantVaultId, setGrantVaultId] = useState<number>(initialVaults[0]?.vaultId ?? 1);
  const [auditorAddress, setAuditorAddress] = useState("");
  const [grantReceiptId, setGrantReceiptId] = useState<string>(String(initialReceipts[0]?.receiptId ?? 1));
  const [grantAgentAddr, setGrantAgentAddr] = useState<string>(CONTRACTS.demoOwner);

  // Dial 2B: Auditor / Unauthorized Inspector
  const [inspectVaultId, setInspectVaultId] = useState<string>(String(initialVaults[0]?.vaultId ?? 1));
  const [inspectReceiptId, setInspectReceiptId] = useState<string>(String(initialReceipts[0]?.receiptId ?? 1));
  const [inspectResult, setInspectResult] = useState<
    | { status: "authorized"; vaultId: number; balance: bigint; totalSpent: bigint }
    | { status: "denied"; vaultId: number; reason: string }
    | null
  >(null);
  const [inspectReceiptResult, setInspectReceiptResult] = useState<
    | { status: "authorized"; receiptId: number; requested: bigint; executed: bigint; approved: boolean }
    | { status: "denied"; receiptId: number; reason: string }
    | null
  >(null);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ kind: "ok" | "error" | "warn"; text: string; tx?: string } | null>(null);

  const selectedSolvVault = vaults.find((v) => v.vaultId === solvencyVaultId) ?? vaults[0] ?? null;

  const refreshState = useCallback(async () => {
    const res = await fetch("/api/state", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    setVaults(data.vaults ?? []);
    setReceipts(data.receipts ?? []);
  }, []);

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

  async function handleRequestAndCertifySolvency() {
    if (!selectedSolvVault) return;
    setBanner(null);
    try {
      const ctx = await requireWallet();
      if (!ctx) return;
      const { writeContractAsync: wc, publicClient: pc } = ctx;
      const thresholdAtomic = parseUsdcAtomic(thresholdInput);

      setBusyAction("solvency");
      setBanner({
        kind: "warn",
        text: `Step 1/3: Computing 1-bit FHE.ge(encBalance, $${formatUsdcAtomic(thresholdAtomic)}) on BSC Testnet...`,
      });
      const reqHash = await wc({
        chainId: BSC_TESTNET_CHAIN_ID,
        address: CONTRACTS.cofferVault,
        abi: COFFER_VAULT_ABI,
        functionName: "requestSolvencyProof",
        args: [BigInt(selectedSolvVault.vaultId), thresholdAtomic],
        gasPrice: BSC_TESTNET_GAS_PRICE,
      });
      await pc.waitForTransactionReceipt({ hash: reqHash });

      const updatedVault = await pc.readContract({
        address: CONTRACTS.cofferVault,
        abi: COFFER_VAULT_ABI,
        functionName: "getVault",
        args: [BigInt(selectedSolvVault.vaultId)],
      });
      const handle = updatedVault.pendingSolventHandle;

      setBanner({
        kind: "warn",
        text: "Step 2/3: Waiting for Zama KMS threshold network to sign 1-bit public decryption proof...",
      });

      let pubDec: Awaited<ReturnType<typeof sdk.decryption.decryptPublicValues>> | null = null;
      for (let attempt = 1; attempt <= 10; attempt++) {
        await sleep(attempt === 1 ? 5000 : 4000);
        try {
          pubDec = await sdk.decryption.decryptPublicValues([handle]);
          break;
        } catch (err) {
          if (attempt === 10) throw err;
        }
      }
      if (!pubDec) throw new Error("KMS public decryption timed out. Try Finalize Pending below.");

      const clearSolvent = decodeDecryptedBool(pubDec.clearValues[handle]);
      setBanner({
        kind: "warn",
        text: `Step 3/3: Submitting Zama KMS signature proof on-chain (Result: ${clearSolvent ? "SOLVENT" : "BELOW THRESHOLD"})...`,
      });

      const finHash = await wc({
        chainId: BSC_TESTNET_CHAIN_ID,
        address: CONTRACTS.cofferVault,
        abi: COFFER_VAULT_ABI,
        functionName: "finalizeSolvencyProof",
        args: [BigInt(selectedSolvVault.vaultId), clearSolvent, pubDec.decryptionProof],
        gasPrice: BSC_TESTNET_GAS_PRICE,
      });
      await pc.waitForTransactionReceipt({ hash: finHash });
      await refreshState();
      setBanner({
        kind: "ok",
        text: `1-Bit Solvency Certificate finalized on-chain: Vault #${selectedSolvVault.vaultId} ≥ $${formatUsdcAtomic(thresholdAtomic)} = ${clearSolvent ? "TRUE (Solvent)" : "FALSE"} — raw balance never disclosed.`,
        tx: finHash,
      });
    } catch (err) {
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleFinalizePendingSolvency() {
    if (!selectedSolvVault || !selectedSolvVault.solvencyPending) return;
    setBanner(null);
    try {
      const ctx = await requireWallet();
      if (!ctx) return;
      const { writeContractAsync: wc, publicClient: pc } = ctx;
      setBusyAction("finalizeSolvency");
      const handle = selectedSolvVault.pendingSolventHandle;
      const pubDec = await sdk.decryption.decryptPublicValues([handle]);
      const clearSolvent = decodeDecryptedBool(pubDec.clearValues[handle]);

      const finHash = await wc({
        chainId: BSC_TESTNET_CHAIN_ID,
        address: CONTRACTS.cofferVault,
        abi: COFFER_VAULT_ABI,
        functionName: "finalizeSolvencyProof",
        args: [BigInt(selectedSolvVault.vaultId), clearSolvent, pubDec.decryptionProof],
        gasPrice: BSC_TESTNET_GAS_PRICE,
      });
      await pc.waitForTransactionReceipt({ hash: finHash });
      await refreshState();
      setBanner({
        kind: "ok",
        text: `Pending solvency proof finalized on-chain: ${clearSolvent ? "TRUE" : "FALSE"}.`,
        tx: finHash,
      });
    } catch (err) {
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleGrantScope(scope: "balance" | "receipt" | "policy") {
    setBanner(null);
    try {
      const ctx = await requireWallet();
      if (!ctx) return;
      const { writeContractAsync: wc, publicClient: pc } = ctx;
      if (!isAddress(auditorAddress)) throw new Error("Enter a valid 0x auditor wallet address.");

      setBusyAction(`grant-${scope}`);
      let hash: `0x${string}`;
      if (scope === "balance") {
        hash = await wc({
        chainId: BSC_TESTNET_CHAIN_ID,
          address: CONTRACTS.cofferVault,
          abi: COFFER_VAULT_ABI,
          functionName: "grantBalanceAuditor",
          args: [BigInt(grantVaultId), auditorAddress as `0x${string}`],
          gasPrice: BSC_TESTNET_GAS_PRICE,
        });
      } else if (scope === "receipt") {
        const rId = BigInt(Math.max(1, Number(grantReceiptId) || 1));
        hash = await wc({
        chainId: BSC_TESTNET_CHAIN_ID,
          address: CONTRACTS.cofferVault,
          abi: COFFER_VAULT_ABI,
          functionName: "grantReceiptAuditor",
          args: [rId, auditorAddress as `0x${string}`],
          gasPrice: BSC_TESTNET_GAS_PRICE,
        });
      } else {
        if (!isAddress(grantAgentAddr)) throw new Error("Enter a valid 0x agent address for Policy scope.");
        hash = await wc({
        chainId: BSC_TESTNET_CHAIN_ID,
          address: CONTRACTS.cofferVault,
          abi: COFFER_VAULT_ABI,
          functionName: "grantPolicyAuditor",
          args: [BigInt(grantVaultId), grantAgentAddr as `0x${string}`, auditorAddress as `0x${string}`],
          gasPrice: BSC_TESTNET_GAS_PRICE,
        });
      }
      await pc.waitForTransactionReceipt({ hash });
      setBanner({
        kind: "ok",
        text: `Granted ${scope.toUpperCase()} Zama ACL view key to ${shortenHex(auditorAddress, 6, 4)}.`,
        tx: hash,
      });
    } catch (err) {
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleInspectVault() {
    setBanner(null);
    setInspectResult(null);
    try {
      const ctx = await requireWallet();
      if (!ctx) return;
      const { publicClient: pc } = ctx;
      const vId = Math.max(1, Number(inspectVaultId) || 1);
      setBusyAction("inspectVault");

      const v = await pc.readContract({
        address: CONTRACTS.cofferVault,
        abi: COFFER_VAULT_ABI,
        functionName: "getVault",
        args: [BigInt(vId)],
      });
      if (!v.active) throw new Error(`Vault #${vId} does not exist.`);

      try {
        const res = await sdk.decryption.decryptValues([
          { encryptedValue: v.encBalance, contractAddress: CONTRACTS.cofferVault },
          { encryptedValue: v.encTotalSpent, contractAddress: CONTRACTS.cofferVault },
        ]);
        setInspectResult({
          status: "authorized",
          vaultId: vId,
          balance: decodeDecryptedBigInt(res[v.encBalance]),
          totalSpent: decodeDecryptedBigInt(res[v.encTotalSpent]),
        });
      } catch (decErr) {
        setInspectResult({
          status: "denied",
          vaultId: vId,
          reason: formatErrorMessage(decErr),
        });
      }
    } catch (err) {
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleInspectReceipt() {
    setBanner(null);
    setInspectReceiptResult(null);
    try {
      const ctx = await requireWallet();
      if (!ctx) return;
      const { publicClient: pc } = ctx;
      const rId = Math.max(1, Number(inspectReceiptId) || 1);
      setBusyAction("inspectReceipt");

      const r = await pc.readContract({
        address: CONTRACTS.cofferVault,
        abi: COFFER_VAULT_ABI,
        functionName: "getReceipt",
        args: [BigInt(rId)],
      });
      if (r.receiptId === 0n) throw new Error(`Receipt #${rId} does not exist.`);

      try {
        const res = await sdk.decryption.decryptValues([
          { encryptedValue: r.encRequested, contractAddress: CONTRACTS.cofferVault },
          { encryptedValue: r.encExecuted, contractAddress: CONTRACTS.cofferVault },
          { encryptedValue: r.encApproved, contractAddress: CONTRACTS.cofferVault },
        ]);
        setInspectReceiptResult({
          status: "authorized",
          receiptId: rId,
          requested: decodeDecryptedBigInt(res[r.encRequested]),
          executed: decodeDecryptedBigInt(res[r.encExecuted]),
          approved: decodeDecryptedBool(res[r.encApproved]),
        });
      } catch (decErr) {
        setInspectReceiptResult({
          status: "denied",
          receiptId: rId,
          reason: formatErrorMessage(decErr),
        });
      }
    } catch (err) {
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="space-y-6">
      <section className="border-b border-black/[0.075] pb-6">
        <div className="inline-flex items-start gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[#0C4A3E] sm:items-center">
          <span className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#0C4A3E] sm:mt-0" />
          <span>Control What You Reveal · Selective Disclosure &amp; Compliance</span>
        </div>
        <h1 className="mt-2 text-3xl font-semibold tracking-[-0.038em] text-[#0C0E12] sm:text-4xl">
          Selective Disclosure Console
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#5A5E66]">
          Prove vault solvency publicly with a single Zama KMS threshold-signed bit, or grant cryptographically
          scoped ACL view keys to auditors across Balance, Receipt, and Policy domains.
        </p>
      </section>

      <WalletReadinessBar hint="Zero-gas test: connect any empty EVM wallet (0 tBNB, 0 cUSDC) and click Inspect Vault #1 below to witness Zama KMS cryptographically deny unauthorized decryption." />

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

      {/* DIAL 1: 1-Bit KMS Solvency Certificate */}
      <section className="card-arch p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-black/[0.07] pb-4">
          <div>
            <div className="flex items-center gap-2">
              <Certificate size={18} weight="bold" />
              <h2 className="text-base font-semibold tracking-tight text-[#0C0E12]">
                Dial 1 — 1-Bit KMS Solvency Certificate
              </h2>
            </div>
            <p className="mt-1 text-xs text-[#5A5E66]">
              Marks ONLY <code className="font-mono text-[#0C0E12]">ebool(encBalance &gt;= threshold)</code> publicly
              decryptable and verifies Zama KMS signatures on-chain via{" "}
              <code className="font-mono text-[#0C0E12]">FHE.checkSignatures</code>. Raw reserve balance stays private.
            </p>
          </div>
          <span className="badge-pill bg-[#EAF2FA] text-[#1A4E8A]">Zero Balance Leak</span>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Certified Vault Attestation Card */}
          <div className="lg:col-span-6">
            {selectedSolvVault && (
              <div className="card-subtle flex h-full flex-col justify-between p-5">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-[#5A5E66]">
                      VAULT #{selectedSolvVault.vaultId} · {selectedSolvVault.label}
                    </span>
                    {selectedSolvVault.certifiedAt > 0 ? (
                      <span
                        className={`badge-pill ${
                          selectedSolvVault.certifiedSolvent
                            ? "bg-[#EBF3F0] text-[#0C4A3E]"
                            : "bg-[#FCECED] text-[#9E2A2B]"
                        }`}
                      >
                        {selectedSolvVault.certifiedSolvent ? "KMS Certified Solvent" : "Below Threshold"}
                      </span>
                    ) : (
                      <span className="badge-pill bg-[#FAF1D8] text-[#8A5600]">Uncertified</span>
                    )}
                  </div>

                  {selectedSolvVault.certifiedAt > 0 ? (
                    <div className="mt-4">
                      <div className="flex items-center gap-2 text-lg font-semibold tracking-tight text-[#0C0E12]">
                        <CheckCircle size={20} weight="fill" className="text-[#0C4A3E]" />
                        <span>
                          Vault #{selectedSolvVault.vaultId}{" "}
                          <span className="mx-0.5 text-[#0C4A3E]">≥</span>{" "}
                          ${formatUsdcAtomic(selectedSolvVault.certifiedThreshold)} cUSDC
                        </span>
                      </div>
                      <p className="mt-1 font-mono text-xs text-[#5A5E66]">
                        Verified on-chain via Zama KMS threshold proof · {formatTimestamp(selectedSolvVault.certifiedAt)}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-4 text-xs text-[#5A5E66]">
                      No solvency attestation recorded yet for Vault #{selectedSolvVault.vaultId}. Generate one on the
                      right.
                    </p>
                  )}
                </div>

                <div className="mt-4 border-t border-black/[0.06] pt-3 font-mono text-[11px] text-[#5A5E66]">
                  Raw encrypted reserve handle remains hidden:{" "}
                  <span className="text-[#0C0E12]">{shortenHex(selectedSolvVault.encBalance, 8, 6)}</span>
                </div>
              </div>
            )}
          </div>

          {/* Request & Certify Controls */}
          <div className="space-y-3.5 lg:col-span-6">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="solv-vault" className="block text-xs font-medium text-[#0C0E12]">
                  Select Vault
                </label>
                <select
                  id="solv-vault"
                  value={solvencyVaultId}
                  onChange={(e) => setSolvencyVaultId(Number(e.target.value))}
                  className="input-field mt-1 !h-9 truncate !py-0 font-mono text-xs"
                >
                  {vaults.map((v) => (
                    <option key={v.vaultId} value={v.vaultId}>
                      {formatVaultSelectOption(v.vaultId, v.label, 20)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="solv-threshold" className="block text-xs font-medium text-[#0C0E12]">
                  Public Threshold (cUSDC)
                </label>
                <input
                  id="solv-threshold"
                  type="text"
                  inputMode="decimal"
                  value={thresholdInput}
                  onChange={(e) => setThresholdInput(e.target.value)}
                  className="input-field mt-1 !h-9 font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleRequestAndCertifySolvency}
                disabled={busyAction !== null}
                className="btn-primary !h-9 flex-1"
              >
                <ShieldCheck size={16} weight="bold" />
                {busyAction === "solvency"
                  ? "Running KMS Threshold Proof..."
                  : "Request & Certify 1-Bit Solvency Proof"}
              </button>

              {selectedSolvVault?.solvencyPending && !isZeroHandle(selectedSolvVault.pendingSolventHandle) && (
                <button
                  type="button"
                  onClick={handleFinalizePendingSolvency}
                  disabled={busyAction !== null}
                  className="btn-secondary !h-9"
                >
                  Finalize Pending
                </button>
              )}
            </div>

            <p className="text-[11px] text-[#5A5E66]">
              Callable by the vault owner or an enabled agent; finalization proof verification is permissionless. Any
              balance withdrawal automatically invalidates stale pending solvency handles.
            </p>
          </div>
        </div>
      </section>

      {/* DIAL 2: Scoped Auditor / CFO View Keys (Two-Sided Live Proof) */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Owner Grant Console */}
        <div className="card-arch p-6 lg:col-span-6">
          <div className="flex items-center justify-between border-b border-black/[0.07] pb-4">
            <div className="flex items-center gap-2">
              <Key size={17} weight="bold" />
              <h2 className="text-base font-semibold tracking-tight text-[#0C0E12]">
                Dial 2 — Grant Scoped Auditor View Keys
              </h2>
            </div>
            <span className="badge-pill bg-[#F3F3F0] text-[#5A5E66]">Vault Owner</span>
          </div>

          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="grant-vault" className="block text-xs font-medium text-[#0C0E12]">
                  Vault
                </label>
                <select
                  id="grant-vault"
                  value={grantVaultId}
                  onChange={(e) => setGrantVaultId(Number(e.target.value))}
                  className="input-field mt-1 !h-9 truncate !py-0 font-mono text-xs"
                >
                  {vaults.map((v) => (
                    <option key={v.vaultId} value={v.vaultId}>
                      {formatVaultSelectOption(v.vaultId, v.label, 20)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="auditor-addr" className="block text-xs font-medium text-[#0C0E12]">
                  Auditor / CFO Address
                </label>
                <input
                  id="auditor-addr"
                  type="text"
                  value={auditorAddress}
                  onChange={(e) => setAuditorAddress(e.target.value)}
                  placeholder="0x..."
                  className="input-field mt-1 !h-9 font-mono text-xs"
                />
              </div>
            </div>

            <div className="space-y-2.5 border-t border-black/[0.06] pt-4">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs">
                  <div className="font-medium text-[#0C0E12]">Scope A — Vault Balance & Cumulative Spend</div>
                  <div className="text-[11px] text-[#5A5E66]">Grants ACL on encBalance + encTotalSpent only.</div>
                </div>
                <button
                  type="button"
                  onClick={() => handleGrantScope("balance")}
                  disabled={busyAction !== null}
                  className="btn-primary !h-8 shrink-0 !py-0 !text-xs"
                >
                  Grant Balance
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] pt-3">
                <div className="flex items-center gap-2 text-xs">
                  <label htmlFor="grant-receipt-id" className="font-medium text-[#0C0E12]">
                    Scope B — Receipt #
                  </label>
                  <input
                    id="grant-receipt-id"
                    type="number"
                    min="1"
                    value={grantReceiptId}
                    onChange={(e) => setGrantReceiptId(e.target.value)}
                    className="input-field !h-8 !w-20 !py-0 font-mono text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleGrantScope("receipt")}
                  disabled={busyAction !== null}
                  className="btn-secondary !h-8 shrink-0 !py-0 !text-xs"
                >
                  Grant Receipt
                </button>
              </div>

              <div className="flex flex-wrap items-end justify-between gap-2 border-t border-black/[0.06] pt-3">
                <div className="flex-1 text-xs">
                  <label htmlFor="grant-policy-agent" className="block font-medium text-[#0C0E12]">
                    Scope C — Agent Policy Caps (Agent Address)
                  </label>
                  <input
                    id="grant-policy-agent"
                    type="text"
                    value={grantAgentAddr}
                    onChange={(e) => setGrantAgentAddr(e.target.value)}
                    className="input-field mt-1 !h-8 !py-0 font-mono text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleGrantScope("policy")}
                  disabled={busyAction !== null}
                  className="btn-secondary !h-8 shrink-0 !py-0 !text-xs"
                >
                  Grant Policy
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Live Auditor / Unauthorized Inspector */}
        <div className="card-arch p-6 lg:col-span-6">
          <div className="flex items-center justify-between border-b border-black/[0.07] pb-4">
            <div className="flex items-center gap-2">
              <Eye size={17} weight="bold" />
              <h2 className="text-base font-semibold tracking-tight text-[#0C0E12]">
                Live Auditor / Unauthorized Inspector
              </h2>
            </div>
            <span className="badge-pill bg-[#EAF2FA] text-[#1A4E8A]">Cryptographic KMS Proof</span>
          </div>

          <div className="mt-4 rounded-md border border-[#1A4E8A]/20 bg-[#EAF2FA]/60 p-3.5 text-xs leading-relaxed text-[#1A4E8A]">
            <div className="flex items-center gap-1.5 font-semibold">
              <ShieldSlash size={14} weight="bold" /> 10-Second Zero-Gas Judge Proof (0 tBNB · 0 cUSDC)
            </div>
            <p className="mt-1">
              Connect any empty EVM wallet and click <strong>Inspect Vault</strong> on Vault #1 below. No gas is
              needed — Zama&apos;s KMS verifies your EIP-712 permit against the on-chain ACL and cryptographically
              denies unauthorized decryption (<code className="font-mono font-semibold">KMS ACL Denied</code>).
            </p>
          </div>

          <div className="mt-4 space-y-4">
            <div className="flex gap-2">
              <div className="flex-1">
                <label htmlFor="inspect-vault-id" className="block text-xs font-medium text-[#0C0E12]">
                  Inspect Vault ID
                </label>
                <input
                  id="inspect-vault-id"
                  type="number"
                  min="1"
                  value={inspectVaultId}
                  onChange={(e) => setInspectVaultId(e.target.value)}
                  className="input-field mt-1 !h-9 font-mono tabular-nums"
                />
              </div>
              <button
                type="button"
                onClick={handleInspectVault}
                disabled={busyAction !== null}
                className="btn-primary !h-9 self-end"
              >
                <LockKey size={14} weight="bold" />
                {busyAction === "inspectVault" ? "Querying KMS..." : "Inspect Vault"}
              </button>
            </div>

            {inspectResult && (
              <div
                className={`rounded-md border p-4 text-xs ${
                  inspectResult.status === "authorized"
                    ? "border-[#0C4A3E]/25 bg-[#EBF3F0] text-[#0C4A3E]"
                    : "border-[#9E2A2B]/25 bg-[#FCECED] text-[#9E2A2B]"
                }`}
              >
                {inspectResult.status === "authorized" ? (
                  <div>
                    <div className="flex items-center gap-1.5 font-semibold">
                      <CheckCircle size={15} weight="fill" /> Authorized KMS Decryption — Vault #{inspectResult.vaultId}
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2 font-mono tabular-nums">
                      <div>Reserve Balance: ${formatUsdcAtomic(inspectResult.balance)} cUSDC</div>
                      <div>Cumulative Spend: ${formatUsdcAtomic(inspectResult.totalSpent)} cUSDC</div>
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="flex items-center gap-1.5 font-semibold">
                      <ShieldSlash size={15} weight="bold" /> KMS ACL Denied — Vault #{inspectResult.vaultId}
                    </div>
                    <p className="mt-1 opacity-90">{inspectResult.reason}</p>
                  </div>
                )}
              </div>
            )}

            <div className="flex gap-2 border-t border-black/[0.06] pt-4">
              <div className="flex-1">
                <label htmlFor="inspect-receipt-id" className="block text-xs font-medium text-[#0C0E12]">
                  Inspect Receipt ID (1 – {Math.max(1, receipts.length)})
                </label>
                <input
                  id="inspect-receipt-id"
                  type="number"
                  min="1"
                  value={inspectReceiptId}
                  onChange={(e) => setInspectReceiptId(e.target.value)}
                  className="input-field mt-1 !h-9 font-mono tabular-nums"
                />
              </div>
              <button
                type="button"
                onClick={handleInspectReceipt}
                disabled={busyAction !== null}
                className="btn-secondary !h-9 self-end"
              >
                {busyAction === "inspectReceipt" ? "Querying KMS..." : "Inspect Receipt"}
              </button>
            </div>

            {inspectReceiptResult && (
              <div
                className={`rounded-md border p-4 text-xs ${
                  inspectReceiptResult.status === "authorized"
                    ? "border-[#0C4A3E]/25 bg-[#EBF3F0] text-[#0C4A3E]"
                    : "border-[#9E2A2B]/25 bg-[#FCECED] text-[#9E2A2B]"
                }`}
              >
                {inspectReceiptResult.status === "authorized" ? (
                  <div>
                    <div className="flex items-center gap-1.5 font-semibold">
                      <CheckCircle size={15} weight="fill" /> Authorized Receipt #{inspectReceiptResult.receiptId}
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-2 font-mono tabular-nums">
                      <div>Req: ${formatUsdcAtomic(inspectReceiptResult.requested)}</div>
                      <div>Exec: ${formatUsdcAtomic(inspectReceiptResult.executed)}</div>
                      <div>{inspectReceiptResult.approved ? "APPROVED" : "BLOCKED"}</div>
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="flex items-center gap-1.5 font-semibold">
                      <ShieldSlash size={15} weight="bold" /> KMS ACL Denied — Receipt #{inspectReceiptResult.receiptId}
                    </div>
                    <p className="mt-1 opacity-90">{inspectReceiptResult.reason}</p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
