"use client";

import { useCallback, useState } from "react";
import { useAccount, usePublicClient, useSwitchChain, useWriteContract } from "wagmi";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import { isAddress } from "viem";
import {
  CheckCircle,
  Eye,
  Key,
  LockKey,
  ShieldCheck,
  ShieldSlash,
} from "@phosphor-icons/react";
import { COFFER_VAULT_ABI } from "@/lib/abis";
import { BSC_TESTNET_CHAIN_ID, BSC_TESTNET_GAS_PRICE, CONTRACTS } from "@/lib/contracts";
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
import type { SerializedReceipt, SerializedVault } from "@/lib/onchain";
import { withAutoReauth, wrapWriteContract } from "@/lib/wallet";
import { CofferSelect } from "./CofferSelect";
import { StatusNotice } from "./StatusNotice";

interface DisclosureConsoleProps {
  initialVaults: SerializedVault[];
  initialReceipts: SerializedReceipt[];
}

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function DisclosureConsole({ initialVaults, initialReceipts }: DisclosureConsoleProps) {
  const { address, chainId, isConnected, connector } = useAccount();
  const { openConnectModal } = useConnectModal();
  const { switchChainAsync } = useSwitchChain();
  const publicClient = usePublicClient({ chainId: BSC_TESTNET_CHAIN_ID });
  const { writeContractAsync: rawWriteContractAsync } = useWriteContract();
  const writeContractAsync = wrapWriteContract(connector, rawWriteContractAsync);
  const sdk = useZamaSDK();

  const [vaults, setVaults] = useState<SerializedVault[]>(initialVaults);
  const [receipts, setReceipts] = useState<SerializedReceipt[]>(initialReceipts);

  // Dial 1: Solvency Certificate
  const [solvencyVaultId, setSolvencyVaultId] = useState<number>(initialVaults[0]?.vaultId ?? 1);
  const [thresholdInput, setThresholdInput] = useState("250");

  // Dial 2A: Share Auditor Keys
  const [grantVaultId, setGrantVaultId] = useState<number>(initialVaults[0]?.vaultId ?? 1);
  const [auditorAddress, setAuditorAddress] = useState("");
  const [grantReceiptId, setGrantReceiptId] = useState<string>(String(initialReceipts[0]?.receiptId ?? 1));
  const [grantAgentAddr, setGrantAgentAddr] = useState<string>(CONTRACTS.demoOwner);

  // Dial 2B: Verify / Zero-Gas Negative Proof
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

  const [busyKeys, setBusyKeys] = useState<Record<string, boolean>>({});
  const isBusy = (key: string) => Boolean(busyKeys[key]);
  const setKeyBusy = (key: string, active: boolean) =>
    setBusyKeys((prev) => (Boolean(prev[key]) === active ? prev : { ...prev, [key]: active }));
  const [banner, setBanner] = useState<{ kind: "ok" | "error" | "warn"; text: string; tx?: string } | null>(null);

  const selectedSolvVault = vaults.find((v) => v.vaultId === solvencyVaultId) ?? vaults[0] ?? null;
  const vaultSelectOptions = vaults.map((v) => ({
    value: String(v.vaultId),
    prefix: `#${v.vaultId}`,
    label: v.label,
    hint: v.certifiedSolvent ? `Solvent ≥ $${formatUsdcAtomic(v.certifiedThreshold)}` : `Owner ${shortenHex(v.owner, 4, 4)}`,
  }));

  const refreshState = useCallback(async () => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch("/api/state?fresh=1", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        setVaults(data.vaults ?? []);
        setReceipts(data.receipts ?? []);
        return;
      } catch (err) {
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 600));
        } else {
          console.warn("[Coffer] Disclosure state refresh failed:", err);
        }
      }
    }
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

      setKeyBusy("solvency", true);
      setBanner({
        kind: "warn",
        text: `1/3 Checking if Vault #${selectedSolvVault.vaultId} holds at least $${formatUsdcAtomic(thresholdAtomic)}...`,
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

      setBanner({ kind: "warn", text: "2/3 Requesting Zama KMS threshold signature on the 1-bit proof..." });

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
      if (!pubDec) throw new Error("KMS signing timed out. Click Finalize Pending to retry.");

      const clearSolvent = decodeDecryptedBool(pubDec.clearValues[handle]);
      setBanner({
        kind: "warn",
        text: `3/3 Publishing signed attestation (${clearSolvent ? "Solvent" : "Below threshold"})...`,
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
      setBanner({
        kind: "ok",
        text: `Certificate published: Vault #${selectedSolvVault.vaultId} ≥ $${formatUsdcAtomic(thresholdAtomic)} = ${clearSolvent ? "Verified" : "Below threshold"}. Raw balance stays hidden.`,
        tx: finHash,
      });
      await refreshState();
    } catch (err) {
      console.error("[Coffer] solvency proof failed:", err);
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setKeyBusy("solvency", false);
    }
  }

  async function handleFinalizePendingSolvency() {
    if (!selectedSolvVault || !selectedSolvVault.solvencyPending) return;
    setBanner(null);
    try {
      const ctx = await requireWallet();
      if (!ctx) return;
      const { writeContractAsync: wc, publicClient: pc } = ctx;
      setKeyBusy("finalizeSolvency", true);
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
      setBanner({ kind: "ok", text: `Pending certificate finalized: ${clearSolvent ? "Solvent" : "Below threshold"}.`, tx: finHash });
      await refreshState();
    } catch (err) {
      console.error("[Coffer] finalizeSolvency failed:", err);
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setKeyBusy("finalizeSolvency", false);
    }
  }

  async function handleGrantScope(scope: "balance" | "receipt" | "policy") {
    setBanner(null);
    const busyKey = `grant-${scope}`;
    try {
      const ctx = await requireWallet();
      if (!ctx) return;
      const { writeContractAsync: wc, publicClient: pc } = ctx;
      if (!isAddress(auditorAddress)) throw new Error("Enter a valid 0x auditor address.");

      setKeyBusy(busyKey, true);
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
        if (!isAddress(grantAgentAddr)) throw new Error("Enter a valid 0x agent address.");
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
      setBanner({ kind: "ok", text: `Shared ${scope} view key with ${shortenHex(auditorAddress, 6, 4)}.`, tx: hash });
    } catch (err) {
      console.error(`[Coffer] ${busyKey} failed:`, err);
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setKeyBusy(busyKey, false);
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
      setKeyBusy("inspectVault", true);

      const v = await pc.readContract({
        address: CONTRACTS.cofferVault,
        abi: COFFER_VAULT_ABI,
        functionName: "getVault",
        args: [BigInt(vId)],
      });
      if (!v.active) throw new Error(`Vault #${vId} does not exist.`);

      try {
        const res = await withAutoReauth(connector, () =>
          sdk.decryption.decryptValues([
            { encryptedValue: v.encBalance, contractAddress: CONTRACTS.cofferVault },
            { encryptedValue: v.encTotalSpent, contractAddress: CONTRACTS.cofferVault },
          ]),
        );
        setInspectResult({
          status: "authorized",
          vaultId: vId,
          balance: decodeDecryptedBigInt(res[v.encBalance]),
          totalSpent: decodeDecryptedBigInt(res[v.encTotalSpent]),
        });
      } catch (decErr) {
        setInspectResult({ status: "denied", vaultId: vId, reason: formatErrorMessage(decErr) });
      }
    } catch (err) {
      console.error("[Coffer] inspectVault failed:", err);
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setKeyBusy("inspectVault", false);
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
      setKeyBusy("inspectReceipt", true);

      const rec = await pc.readContract({
        address: CONTRACTS.cofferVault,
        abi: COFFER_VAULT_ABI,
        functionName: "getReceipt",
        args: [BigInt(rId)],
      });
      if (rec.vaultId === 0n) throw new Error(`Receipt #${rId} does not exist.`);

      try {
        const res = await withAutoReauth(connector, () =>
          sdk.decryption.decryptValues([
            { encryptedValue: rec.encRequested, contractAddress: CONTRACTS.cofferVault },
            { encryptedValue: rec.encExecuted, contractAddress: CONTRACTS.cofferVault },
            { encryptedValue: rec.encApproved, contractAddress: CONTRACTS.cofferVault },
          ]),
        );
        setInspectReceiptResult({
          status: "authorized",
          receiptId: rId,
          requested: decodeDecryptedBigInt(res[rec.encRequested]),
          executed: decodeDecryptedBigInt(res[rec.encExecuted]),
          approved: decodeDecryptedBool(res[rec.encApproved]),
        });
      } catch (decErr) {
        setInspectReceiptResult({ status: "denied", receiptId: rId, reason: formatErrorMessage(decErr) });
      }
    } catch (err) {
      console.error("[Coffer] inspectReceipt failed:", err);
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setKeyBusy("inspectReceipt", false);
    }
  }

  return (
    <div className="space-y-9">
      {/* Calm Editorial Hero */}
      <section className="max-w-2xl">
        <div className="inline-flex items-center gap-2 text-xs font-medium text-[#0A5C46]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#0A5C46]" />
          <span>Selective Disclosure</span>
        </div>
        <h1 className="mt-3 text-balance text-4xl font-semibold leading-[1.06] tracking-[-0.042em] text-[#0B0E11] sm:text-[48px]">
          Prove solvency. Reveal nothing else.
        </h1>
        <p className="mt-3.5 max-w-xl text-[15px] leading-relaxed text-[#585D65] sm:text-base">
          Publish a verified yes/no solvency certificate without exposing your balance, or share read-only view keys
          with an auditor.
        </p>
      </section>

      {banner && <StatusNotice banner={banner} onDismiss={() => setBanner(null)} />}

      {/* FOCAL SECTION 1: 1-Bit Solvency Certificate */}
      <section className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        {/* Sovereign Emerald Certificate Card */}
        <div className="vault-card-sovereign flex flex-col justify-between p-6 sm:p-7 lg:col-span-6">
          {selectedSolvVault && (
            <>
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-white/60">
                    Vault #{selectedSolvVault.vaultId} · {selectedSolvVault.label}
                  </span>
                  {selectedSolvVault.certifiedAt > 0 ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#34D399]/30 bg-[#34D399]/15 px-3 py-1 text-[11px] font-semibold text-[#A7F3D0]">
                      <CheckCircle size={13} weight="fill" className="text-[#34D399]" />
                      {selectedSolvVault.certifiedSolvent ? "Verified Solvent" : "Below Threshold"}
                    </span>
                  ) : (
                    <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-medium text-white/75">
                      Uncertified
                    </span>
                  )}
                </div>

                {selectedSolvVault.certifiedAt > 0 ? (
                  <div className="mt-7">
                    <div className="text-xs text-white/60">Verified reserve attestation</div>
                    <div className="mt-2 font-mono text-3xl font-semibold tracking-[-0.03em] tabular-nums text-white sm:text-4xl">
                      ≥ ${formatUsdcAtomic(selectedSolvVault.certifiedThreshold)}{" "}
                      <span className="text-base font-normal text-white/60">cUSDC</span>
                    </div>
                    <p className="mt-2 font-mono text-xs text-white/55">
                      Signed by Zama KMS · {formatTimestamp(selectedSolvVault.certifiedAt)}
                    </p>
                  </div>
                ) : (
                  <p className="mt-7 text-sm text-white/70">
                    No solvency certificate published yet for Vault #{selectedSolvVault.vaultId}.
                  </p>
                )}
              </div>

              <div className="mt-7 flex items-center justify-between border-t border-white/12 pt-4 font-mono text-[11px] text-white/55">
                <span>Raw balance remains sealed</span>
                <span className="text-white/80">Handle {shortenHex(selectedSolvVault.encBalance, 4, 4)}</span>
              </div>
            </>
          )}
        </div>

        {/* Issue Certificate Controls */}
        <div className="card-arch flex flex-col justify-between p-6 sm:p-7 lg:col-span-6">
          <div>
            <h2 className="text-lg font-semibold tracking-[-0.025em] text-[#0B0E11]">Issue 1-bit solvency proof</h2>
            <p className="mt-1 text-xs leading-relaxed text-[#585D65]">
              Reveals only whether the vault holds at least your threshold. Exact reserves stay encrypted.
            </p>

            <div className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label htmlFor="solv-vault" className="block text-xs font-medium text-[#0B0E11]">
                  Vault
                </label>
                <CofferSelect
                  id="solv-vault"
                  value={String(solvencyVaultId)}
                  options={vaultSelectOptions}
                  onChange={(val) => setSolvencyVaultId(Number(val))}
                  className="mt-1.5"
                />
              </div>
              <div>
                <label htmlFor="solv-threshold" className="block text-xs font-medium text-[#0B0E11]">
                  Minimum balance ($)
                </label>
                <input
                  id="solv-threshold"
                  type="text"
                  inputMode="decimal"
                  value={thresholdInput}
                  onChange={(e) => setThresholdInput(e.target.value)}
                  className="input-field mt-1.5 !h-10 font-mono tabular-nums"
                />
              </div>
            </div>
          </div>

          <div className="mt-6 space-y-2.5">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleRequestAndCertifySolvency}
                disabled={isBusy("solvency") || isBusy("finalizeSolvency")}
                className="btn-primary !h-10 flex-1"
              >
                <ShieldCheck size={16} weight="bold" />
                {isBusy("solvency") ? "Signing proof..." : "Publish Solvency Certificate"}
              </button>
              {selectedSolvVault?.solvencyPending && !isZeroHandle(selectedSolvVault.pendingSolventHandle) && (
                <button
                  type="button"
                  onClick={handleFinalizePendingSolvency}
                  disabled={isBusy("finalizeSolvency") || isBusy("solvency")}
                  className="btn-secondary !h-10"
                >
                  {isBusy("finalizeSolvency") ? "Finalizing..." : "Finalize Pending"}
                </button>
              )}
            </div>
            <p className="text-[11px] text-[#848A94]">
              Withdrawals automatically invalidate stale pending proofs before finalization.
            </p>
          </div>
        </div>
      </section>

      {/* SECTION 2: Scoped Auditor View Keys + Live Zero-Gas Verification */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Owner Share Panel */}
        <div className="card-arch p-6 sm:p-7 lg:col-span-6">
          <div className="flex items-start justify-between gap-3 border-b border-black/[0.065] pb-4">
            <div>
              <h2 className="text-base font-semibold tracking-[-0.02em] text-[#0B0E11]">Share auditor access</h2>
              <p className="mt-0.5 text-xs text-[#585D65]">
                Grant read-only decryption access to a specific balance, receipt, or rule set.
              </p>
            </div>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-black/[0.07] bg-[#F7F7F4] text-[#0A5C46]">
              <Key size={16} weight="bold" />
            </span>
          </div>

          <div className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label htmlFor="grant-vault" className="block text-xs font-medium text-[#0B0E11]">
                  Vault
                </label>
                <CofferSelect
                  id="grant-vault"
                  value={String(grantVaultId)}
                  options={vaultSelectOptions}
                  onChange={(val) => setGrantVaultId(Number(val))}
                  className="mt-1.5"
                />
              </div>
              <div>
                <label htmlFor="auditor-addr" className="block text-xs font-medium text-[#0B0E11]">
                  Auditor wallet
                </label>
                <input
                  id="auditor-addr"
                  type="text"
                  value={auditorAddress}
                  onChange={(e) => setAuditorAddress(e.target.value)}
                  placeholder="0x..."
                  className="input-field mt-1.5 !h-10 font-mono text-xs"
                />
              </div>
            </div>

            <div className="divide-y divide-black/[0.06] border-t border-black/[0.06] pt-2">
              <div className="flex items-center justify-between gap-3 py-3.5">
                <div>
                  <div className="text-xs font-semibold text-[#0B0E11]">Vault balance</div>
                  <div className="mt-0.5 text-[11px] text-[#585D65]">Reserve balance and cumulative spend</div>
                </div>
                <button
                  type="button"
                  onClick={() => handleGrantScope("balance")}
                  disabled={isBusy("grant-balance")}
                  className="btn-secondary !h-9 min-w-[78px] shrink-0 !rounded-full !px-3.5 !py-0 !text-xs"
                >
                  {isBusy("grant-balance") ? "Granting..." : "Grant"}
                </button>
              </div>

              <div className="flex items-end justify-between gap-3 py-3.5">
                <div className="flex-1 text-xs">
                  <label htmlFor="grant-receipt-id" className="block font-semibold text-[#0B0E11]">
                    Single receipt
                  </label>
                  <div className="mt-1.5 flex items-center gap-2">
                    <span className="font-mono text-xs text-[#848A94]">#</span>
                    <input
                      id="grant-receipt-id"
                      type="number"
                      min="1"
                      value={grantReceiptId}
                      onChange={(e) => setGrantReceiptId(e.target.value)}
                      className="input-field !h-9 !w-24 font-mono text-xs tabular-nums"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleGrantScope("receipt")}
                  disabled={isBusy("grant-receipt")}
                  className="btn-secondary !h-9 min-w-[78px] shrink-0 !rounded-full !px-3.5 !py-0 !text-xs"
                >
                  {isBusy("grant-receipt") ? "Granting..." : "Grant"}
                </button>
              </div>

              <div className="flex items-end justify-between gap-3 pt-3.5">
                <div className="flex-1 text-xs">
                  <label htmlFor="grant-policy-agent" className="block font-semibold text-[#0B0E11]">
                    Agent spending rules
                  </label>
                  <input
                    id="grant-policy-agent"
                    type="text"
                    value={grantAgentAddr}
                    onChange={(e) => setGrantAgentAddr(e.target.value)}
                    placeholder="Agent 0x..."
                    className="input-field mt-1.5 !h-9 font-mono text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleGrantScope("policy")}
                  disabled={isBusy("grant-policy")}
                  className="btn-secondary !h-9 min-w-[78px] shrink-0 !rounded-full !px-3.5 !py-0 !text-xs"
                >
                  {isBusy("grant-policy") ? "Granting..." : "Grant"}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Live Zero-Gas Access Verification */}
        <div className="card-arch p-6 sm:p-7 lg:col-span-6">
          <div className="flex items-start justify-between gap-3 border-b border-black/[0.065] pb-4">
            <div>
              <h2 className="text-base font-semibold tracking-[-0.02em] text-[#0B0E11]">Test access control</h2>
              <p className="mt-0.5 text-xs text-[#585D65]">
                Zero gas required — test any unauthorized wallet to verify KMS access control.
              </p>
            </div>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-black/[0.07] bg-[#F7F7F4] text-[#0B0E11]">
              <Eye size={16} weight="bold" />
            </span>
          </div>

          <div className="mt-5 space-y-4">
            <div className="flex gap-2.5">
              <div className="flex-1">
                <label htmlFor="inspect-vault-id" className="block text-xs font-medium text-[#0B0E11]">
                  Vault ID
                </label>
                <input
                  id="inspect-vault-id"
                  type="number"
                  min="1"
                  value={inspectVaultId}
                  onChange={(e) => setInspectVaultId(e.target.value)}
                  className="input-field mt-1.5 !h-10 font-mono tabular-nums"
                />
              </div>
              <button
                type="button"
                onClick={handleInspectVault}
                disabled={isBusy("inspectVault")}
                className="btn-primary !h-10 min-w-[144px] self-end !px-4"
              >
                <LockKey size={14} weight="bold" />
                {isBusy("inspectVault") ? "Checking..." : "Inspect Vault"}
              </button>
            </div>

            {inspectResult && (
              <div className="rounded-2xl border border-black/[0.07] bg-[#F7F7F4] p-4 text-xs">
                {inspectResult.status === "authorized" ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#0A5C46]/15 bg-white text-[#0A5C46] shadow-[0_1px_2px_rgba(10,92,70,0.06)]">
                        <CheckCircle size={16} weight="fill" />
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold tracking-[-0.015em] text-[#0B0E11]">
                          Access granted
                        </span>
                        <span className="badge-pill bg-[#E8F4EF] text-[#0A5C46]">Vault #{inspectResult.vaultId}</span>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="rounded-xl border border-black/[0.055] bg-white px-3.5 py-2.5">
                        <div className="text-[10px] font-medium uppercase tracking-[0.06em] text-[#848A94]">
                          Available balance
                        </div>
                        <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#0B0E11]">
                          ${formatUsdcAtomic(inspectResult.balance)}
                        </div>
                      </div>
                      <div className="rounded-xl border border-black/[0.055] bg-white px-3.5 py-2.5">
                        <div className="text-[10px] font-medium uppercase tracking-[0.06em] text-[#848A94]">
                          Total spent
                        </div>
                        <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#0B0E11]">
                          ${formatUsdcAtomic(inspectResult.totalSpent)}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#A3272B]/15 bg-white text-[#A3272B] shadow-[0_1px_2px_rgba(163,39,43,0.06)]">
                      <ShieldSlash size={16} weight="bold" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold tracking-[-0.015em] text-[#0B0E11]">
                          Access blocked
                        </span>
                        <span className="badge-pill bg-[#FDEEEF] text-[#A3272B]">Vault #{inspectResult.vaultId}</span>
                      </div>
                      <p className="mt-1 leading-relaxed text-[#585D65]">
                        {inspectResult.reason.startsWith("Access denied.")
                          ? "Verified by Zama KMS. Your wallet doesn't have permission to view this private record."
                          : inspectResult.reason}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex gap-2.5 border-t border-black/[0.06] pt-4">
              <div className="flex-1">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="inspect-receipt-id" className="text-xs font-medium text-[#0B0E11]">
                    Receipt ID
                  </label>
                  <span className="font-mono text-[11px] text-[#848A94]">1–{Math.max(1, receipts.length)}</span>
                </div>
                <input
                  id="inspect-receipt-id"
                  type="number"
                  min="1"
                  value={inspectReceiptId}
                  onChange={(e) => setInspectReceiptId(e.target.value)}
                  className="input-field mt-1.5 !h-10 font-mono tabular-nums"
                />
              </div>
              <button
                type="button"
                onClick={handleInspectReceipt}
                disabled={isBusy("inspectReceipt")}
                className="btn-secondary !h-10 min-w-[144px] self-end !px-4"
              >
                {isBusy("inspectReceipt") ? "Checking..." : "Inspect Receipt"}
              </button>
            </div>

            {inspectReceiptResult && (
              <div className="rounded-2xl border border-black/[0.07] bg-[#F7F7F4] p-4 text-xs">
                {inspectReceiptResult.status === "authorized" ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#0A5C46]/15 bg-white text-[#0A5C46] shadow-[0_1px_2px_rgba(10,92,70,0.06)]">
                        <CheckCircle size={16} weight="fill" />
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold tracking-[-0.015em] text-[#0B0E11]">
                          Receipt decrypted
                        </span>
                        <span className="badge-pill bg-[#E8F4EF] text-[#0A5C46]">
                          Receipt #{inspectReceiptResult.receiptId}
                        </span>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2.5">
                      <div className="rounded-xl border border-black/[0.055] bg-white px-3 py-2.5">
                        <div className="text-[10px] font-medium uppercase tracking-[0.06em] text-[#848A94]">
                          Requested
                        </div>
                        <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#0B0E11]">
                          ${formatUsdcAtomic(inspectReceiptResult.requested)}
                        </div>
                      </div>
                      <div className="rounded-xl border border-black/[0.055] bg-white px-3 py-2.5">
                        <div className="text-[10px] font-medium uppercase tracking-[0.06em] text-[#848A94]">
                          Executed
                        </div>
                        <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#0B0E11]">
                          ${formatUsdcAtomic(inspectReceiptResult.executed)}
                        </div>
                      </div>
                      <div className="rounded-xl border border-black/[0.055] bg-white px-3 py-2.5">
                        <div className="text-[10px] font-medium uppercase tracking-[0.06em] text-[#848A94]">
                          Status
                        </div>
                        <div
                          className={`mt-1 text-sm font-semibold ${
                            inspectReceiptResult.approved ? "text-[#0A5C46]" : "text-[#A3272B]"
                          }`}
                        >
                          {inspectReceiptResult.approved ? "Approved" : "Blocked"}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#A3272B]/15 bg-white text-[#A3272B] shadow-[0_1px_2px_rgba(163,39,43,0.06)]">
                      <ShieldSlash size={16} weight="bold" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold tracking-[-0.015em] text-[#0B0E11]">
                          Access blocked
                        </span>
                        <span className="badge-pill bg-[#FDEEEF] text-[#A3272B]">
                          Receipt #{inspectReceiptResult.receiptId}
                        </span>
                      </div>
                      <p className="mt-1 leading-relaxed text-[#585D65]">
                        {inspectReceiptResult.reason.startsWith("Access denied.")
                          ? "Verified by Zama KMS. Your wallet doesn't have permission to view this private record."
                          : inspectReceiptResult.reason}
                      </p>
                    </div>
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
