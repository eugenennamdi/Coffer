"use client";

import { useCallback, useEffect, useState } from "react";
import { useAccount, usePublicClient, useSwitchChain, useWriteContract } from "wagmi";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import { keccak256, toHex } from "viem";
import {
  ArrowSquareOut,
  CheckCircle,
  Clock,
  Eye,
  Handshake,
  LockKey,
  Plus,
  Scales,
  XCircle,
} from "@phosphor-icons/react";
import { COFFER_RFQ_ABI, COFFER_VAULT_ABI } from "@/lib/abis";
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
  formatRelativeExpiry,
  formatUsdcAtomic,
  formatVaultSelectOption,
  parseUsdcAtomic,
  shortenHex,
} from "@/lib/format";
import type { SerializedQuote, SerializedVault } from "@/lib/onchain";
import { WalletReadinessBar } from "./WalletReadinessBar";

interface RfqDeskProps {
  initialQuotes: SerializedQuote[];
  initialVaults: SerializedVault[];
  initialNowSec: number;
}

interface DecryptedSettlement {
  cleared: boolean;
  price: bigint;
}

export function RfqDesk({ initialQuotes, initialVaults, initialNowSec }: RfqDeskProps) {
  const { address, chainId, isConnected } = useAccount();
  const { openConnectModal } = useConnectModal();
  const { switchChainAsync } = useSwitchChain();
  const publicClient = usePublicClient({ chainId: BSC_TESTNET_CHAIN_ID });
  const { writeContractAsync } = useWriteContract();
  const sdk = useZamaSDK();

  const [nowSec, setNowSec] = useState(initialNowSec);
  const [quotes, setQuotes] = useState<SerializedQuote[]>(initialQuotes);
  const [vaults, setVaults] = useState<SerializedVault[]>(initialVaults);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    setNowSec(Math.floor(Date.now() / 1000));
  }, []);

  // Create Quote form (Vendor view)
  const [title, setTitle] = useState("Dedicated H100 Batch — 25M Tokens");
  const [summary, setSummary] = useState("Private compute allocation settled atomically at encrypted midpoint.");
  const [targetVaultId, setTargetVaultId] = useState("0");
  const [ttlSeconds, setTtlSeconds] = useState("604800");
  const [askPrice, setAskPrice] = useState("14");

  // Fill Quote inputs keyed by quoteId
  const [bidByQuote, setBidByQuote] = useState<Record<number, string>>({});
  const [vaultByQuote, setVaultByQuote] = useState<Record<number, number>>({});
  const [decryptedByQuote, setDecryptedByQuote] = useState<Record<number, DecryptedSettlement>>({});
  const [decryptedAskByQuote, setDecryptedAskByQuote] = useState<Record<number, bigint>>({});

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ kind: "ok" | "error" | "warn"; text: string; tx?: string } | null>(null);

  const refreshState = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setQuotes(data.quotes ?? []);
      setVaults(data.vaults ?? []);
    } finally {
      setRefreshing(false);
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

  async function handleCreateQuote() {
    setBanner(null);
    try {
      const ctx = await requireWallet();
      if (!ctx) return;
      const { address: user, writeContractAsync: wc, publicClient: pc } = ctx;
      if (!title.trim()) throw new Error("Enter a quote title.");
      const askAtomic = parseUsdcAtomic(askPrice);
      const ttl = BigInt(Math.max(60, Number(ttlSeconds) || 86400));
      const vScope = BigInt(Math.max(0, Number(targetVaultId) || 0));

      setBusyAction("createQuote");
      setBanner({ kind: "warn", text: "Encrypting vendor reserve ask (euint64) with Zama FHEVM..." });
      const enc = await sdk.encrypt({
        values: [{ type: "euint64", value: askAtomic }],
        contractAddress: CONTRACTS.cofferRfq,
        userAddress: user,
      });

      const hash = await wc({
        chainId: BSC_TESTNET_CHAIN_ID,
        address: CONTRACTS.cofferRfq,
        abi: COFFER_RFQ_ABI,
        functionName: "createQuote",
        args: [
          vScope,
          ttl,
          title.trim(),
          summary.trim(),
          keccak256(toHex(`coffer:rfq:${title.trim()}:${Date.now()}`)),
          enc.encryptedValues[0],
          enc.inputProof,
        ],
        gasPrice: BSC_TESTNET_GAS_PRICE,
      });
      await pc.waitForTransactionReceipt({ hash });
      await refreshState();
      setBanner({
        kind: "ok",
        text: `Sealed quote "${title.trim()}" published on-chain. Reserve ask ($${formatUsdcAtomic(askAtomic)}) stays encrypted forever.`,
        tx: hash,
      });
    } catch (err) {
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleFillQuote(q: SerializedQuote) {
    setBanner(null);
    try {
      const ctx = await requireWallet();
      if (!ctx) return;
      const { address: user, writeContractAsync: wc, publicClient: pc } = ctx;
      const chosenVaultId = q.vaultId > 0 ? q.vaultId : (vaultByQuote[q.quoteId] ?? vaults[0]?.vaultId ?? 1);
      const bidRaw = bidByQuote[q.quoteId] ?? "20";
      const bidAtomic = parseUsdcAtomic(bidRaw);

      setBusyAction(`fill-${q.quoteId}`);

      // Verify CofferRFQ operator is authorized on chosen vault
      const isRfqOp = await pc.readContract({
        address: CONTRACTS.cofferVault,
        abi: COFFER_VAULT_ABI,
        functionName: "rfqOperators",
        args: [BigInt(chosenVaultId), CONTRACTS.cofferRfq],
      });
      if (!isRfqOp) {
        setBanner({ kind: "warn", text: `Authorizing CofferRFQ operator on Vault #${chosenVaultId}...` });
        const opHash = await wc({
        chainId: BSC_TESTNET_CHAIN_ID,
          address: CONTRACTS.cofferVault,
          abi: COFFER_VAULT_ABI,
          functionName: "setRfqOperator",
          args: [BigInt(chosenVaultId), CONTRACTS.cofferRfq, true],
          gasPrice: BSC_TESTNET_GAS_PRICE,
        });
        await pc.waitForTransactionReceipt({ hash: opHash });
      }

      setBanner({
        kind: "warn",
        text: `Encrypting max bid ($${formatUsdcAtomic(bidAtomic)}) & evaluating homomorphic midpoint clearing...`,
      });
      const enc = await sdk.encrypt({
        values: [{ type: "euint64", value: bidAtomic }],
        contractAddress: CONTRACTS.cofferRfq,
        userAddress: user,
      });

      const hash = await wc({
        chainId: BSC_TESTNET_CHAIN_ID,
        address: CONTRACTS.cofferRfq,
        abi: COFFER_RFQ_ABI,
        functionName: "fillQuote",
        args: [BigInt(q.quoteId), BigInt(chosenVaultId), enc.encryptedValues[0], enc.inputProof],
        gasPrice: BSC_TESTNET_GAS_PRICE,
      });
      await pc.waitForTransactionReceipt({ hash });
      await refreshState();
      setBanner({
        kind: "ok",
        text: `Quote #${q.quoteId} settled atomically via Vault #${chosenVaultId}. Click Decrypt Outcome to verify midpoint clearing price (or $0.00 if non-clearing / over policy).`,
        tx: hash,
      });
    } catch (err) {
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCancelQuote(quoteId: number) {
    setBanner(null);
    try {
      const ctx = await requireWallet();
      if (!ctx) return;
      const { writeContractAsync: wc, publicClient: pc } = ctx;
      setBusyAction(`cancel-${quoteId}`);
      const hash = await wc({
        chainId: BSC_TESTNET_CHAIN_ID,
        address: CONTRACTS.cofferRfq,
        abi: COFFER_RFQ_ABI,
        functionName: "cancelQuote",
        args: [BigInt(quoteId)],
        gasPrice: BSC_TESTNET_GAS_PRICE,
      });
      await pc.waitForTransactionReceipt({ hash });
      await refreshState();
      setBanner({ kind: "ok", text: `Quote #${quoteId} cancelled by vendor.`, tx: hash });
    } catch (err) {
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDecryptSettlement(q: SerializedQuote) {
    setBanner(null);
    try {
      const ctx = await requireWallet();
      if (!ctx) return;
      setBusyAction(`decrypt-${q.quoteId}`);
      const res = await sdk.decryption.decryptValues([
        { encryptedValue: q.encCleared, contractAddress: CONTRACTS.cofferRfq },
        { encryptedValue: q.encClearedPrice, contractAddress: CONTRACTS.cofferRfq },
      ]);
      setDecryptedByQuote((prev) => ({
        ...prev,
        [q.quoteId]: {
          cleared: decodeDecryptedBool(res[q.encCleared]),
          price: decodeDecryptedBigInt(res[q.encClearedPrice]),
        },
      }));
    } catch (err) {
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDecryptOwnAsk(q: SerializedQuote) {
    setBanner(null);
    try {
      const ctx = await requireWallet();
      if (!ctx) return;
      setBusyAction(`decryptAsk-${q.quoteId}`);
      const res = await sdk.decryption.decryptValues([
        { encryptedValue: q.encAskPrice, contractAddress: CONTRACTS.cofferRfq },
      ]);
      setDecryptedAskByQuote((prev) => ({
        ...prev,
        [q.quoteId]: decodeDecryptedBigInt(res[q.encAskPrice]),
      }));
    } catch (err) {
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-col gap-4 border-b border-black/[0.075] pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <div className="inline-flex items-start gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[#0C4A3E] sm:items-center">
            <span className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#0C4A3E] sm:mt-0" />
            <span>3-Party Encrypted Clearing · Overflow-Free Homomorphic Midpoint</span>
          </div>
          <h1 className="mt-2 text-3xl font-semibold tracking-[-0.038em] text-[#0C0E12] sm:text-4xl">
            Homomorphic Sealed RFQ Desk
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#5A5E66]">
            Computes jointly over three private inputs — Vendor&apos;s ask, Agent&apos;s max bid, and Owner&apos;s hidden
            vault policy — clearing atomically at <code className="font-mono text-[#0C0E12]">(bid + ask) / 2</code>{" "}
            while keeping non-clearing reservation prices encrypted forever.
          </p>
        </div>

        <button
          type="button"
          onClick={refreshState}
          disabled={refreshing}
          className="btn-secondary !rounded-full self-start lg:self-end"
        >
          {refreshing ? "Syncing..." : "Sync Quotes"}
        </button>
      </section>

      <WalletReadinessBar hint="Connect a wallet on BSC Testnet (97) to post encrypted asks, fill open RFQs at midpoint, or decrypt settled outcomes." />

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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* LEFT PANEL: Post Sealed Quote (Vendor View) */}
        <div className="lg:col-span-5">
          <div className="card-arch p-6">
            <div className="flex items-center justify-between border-b border-black/[0.07] pb-4">
              <div className="flex items-center gap-2">
                <Plus size={16} weight="bold" />
                <h2 className="text-base font-semibold tracking-tight text-[#0C0E12]">
                  Post Sealed Quote (Vendor)
                </h2>
              </div>
              <span className="badge-pill bg-[#EAF2FA] text-[#1A4E8A]">Ask Encrypted</span>
            </div>

            <div className="mt-4 space-y-3.5">
              <div>
                <label htmlFor="rfq-title" className="block text-xs font-medium text-[#0C0E12]">
                  Offering / Compute Block Title
                </label>
                <input
                  id="rfq-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="input-field mt-1"
                />
              </div>

              <div>
                <label htmlFor="rfq-summary" className="block text-xs font-medium text-[#0C0E12]">
                  Specification Summary
                </label>
                <textarea
                  id="rfq-summary"
                  rows={2}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  className="input-field mt-1 resize-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="rfq-ask" className="block text-xs font-medium text-[#0C0E12]">
                    Encrypted Ask Price ($)
                  </label>
                  <input
                    id="rfq-ask"
                    type="text"
                    inputMode="decimal"
                    value={askPrice}
                    onChange={(e) => setAskPrice(e.target.value)}
                    className="input-field mt-1 font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="rfq-vault-scope" className="block text-xs font-medium text-[#0C0E12]">
                    Vault Scope (0 = Open)
                  </label>
                  <input
                    id="rfq-vault-scope"
                    type="number"
                    min="0"
                    value={targetVaultId}
                    onChange={(e) => setTargetVaultId(e.target.value)}
                    className="input-field mt-1 font-mono tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="rfq-ttl" className="block text-xs font-medium text-[#0C0E12]">
                  Quote Validity Window
                </label>
                <select
                  id="rfq-ttl"
                  value={ttlSeconds}
                  onChange={(e) => setTtlSeconds(e.target.value)}
                  className="input-field mt-1 font-mono text-xs"
                >
                  <option value="3600">1 hour</option>
                  <option value="86400">24 hours</option>
                  <option value="604800">7 days</option>
                  <option value="2592000">30 days</option>
                </select>
              </div>

              <button
                type="button"
                onClick={handleCreateQuote}
                disabled={busyAction !== null}
                className="btn-primary !h-9 w-full"
              >
                <LockKey size={15} weight="bold" />
                {busyAction === "createQuote" ? "Encrypting & Posting..." : "Encrypt Ask & Publish Sealed Quote"}
              </button>

              <p className="text-[11px] leading-relaxed text-[#5A5E66]">
                One-shot anti-oracle protection: once filled, a quote closes permanently so buyers cannot probe your
                reserve ask across repeated bids.
              </p>
            </div>
          </div>
        </div>

        {/* RIGHT PANEL: Live Sealed RFQ Book */}
        <div className="space-y-4 lg:col-span-7">
          {quotes.length === 0 ? (
            <div className="card-arch p-8 text-center text-sm text-[#5A5E66]">
              No sealed RFQs posted yet. Publish one from the Vendor panel on the left.
            </div>
          ) : (
            quotes.map((q) => {
              const expired = !q.settled && !q.cancelled && q.expiresAt <= nowSec;
              const isVendor = Boolean(address && q.vendor.toLowerCase() === address.toLowerCase());
              const settlement = decryptedByQuote[q.quoteId];
              const ownAsk = decryptedAskByQuote[q.quoteId];
              const selectedFillVault = q.vaultId > 0 ? q.vaultId : (vaultByQuote[q.quoteId] ?? vaults[0]?.vaultId ?? 1);

              return (
                <div key={q.quoteId} className="card-arch p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-[#5A5E66]">QUOTE #{q.quoteId}</span>
                        {q.settled ? (
                          <span className="badge-pill bg-[#EBF3F0] text-[#0C4A3E]">
                            <CheckCircle size={12} weight="fill" /> Settled
                          </span>
                        ) : q.cancelled ? (
                          <span className="badge-pill bg-[#FCECED] text-[#9E2A2B]">
                            <XCircle size={12} weight="fill" /> Cancelled
                          </span>
                        ) : expired ? (
                          <span className="badge-pill bg-[#FAF1D8] text-[#8A5600]">Expired</span>
                        ) : (
                          <span className="badge-pill bg-[#EAF2FA] text-[#1A4E8A]">Open Sealed RFQ</span>
                        )}
                        <span className="font-mono text-[11px] text-[#5A5E66]">
                          {q.vaultId === 0 ? "Any Vault" : `Vault #${q.vaultId} Only`}
                        </span>
                      </div>
                      <h3 className="mt-1.5 text-base font-semibold tracking-tight text-[#0C0E12]">{q.title}</h3>
                      {q.summary && <p className="mt-0.5 text-xs text-[#5A5E66]">{q.summary}</p>}
                    </div>

                    <div className="text-right font-mono text-[11px] text-[#5A5E66]">
                      <div>Vendor {shortenHex(q.vendor, 6, 4)}</div>
                      {!q.settled && !q.cancelled && (
                        <div className="mt-0.5 inline-flex items-center gap-1">
                          <Clock size={12} /> {formatRelativeExpiry(q.expiresAt, nowSec)}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Encrypted Ask / Settlement Handles */}
                  <div className="mt-4 grid grid-cols-1 gap-2.5 rounded-md border border-black/[0.06] bg-[#F8F8F6] p-3 font-mono text-[11px] sm:grid-cols-3">
                    <div>
                      <div className="text-[10px] uppercase text-[#5A5E66]">Vendor Ask (euint64)</div>
                      <div className="mt-0.5 flex items-center gap-1.5 font-semibold text-[#0C0E12]">
                        {ownAsk !== undefined ? `$${formatUsdcAtomic(ownAsk)}` : shortenHex(q.encAskPrice, 6, 4)}
                        {isVendor && ownAsk === undefined && (
                          <button
                            type="button"
                            onClick={() => handleDecryptOwnAsk(q)}
                            className="underline decoration-dotted"
                          >
                            view
                          </button>
                        )}
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] uppercase text-[#5A5E66]">Clearing Status (ebool)</div>
                      <div className="mt-0.5 font-semibold text-[#0C0E12]">
                        {!q.settled
                          ? "Awaiting Sealed Bid"
                          : settlement
                            ? settlement.cleared
                              ? "CLEARED (Match & Policy OK)"
                              : "NOT CLEARED ($0.00)"
                            : shortenHex(q.encCleared, 6, 4)}
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] uppercase text-[#5A5E66]">Midpoint Paid (euint64)</div>
                      <div
                        className={`mt-0.5 font-semibold tabular-nums ${
                          settlement ? (settlement.cleared ? "text-[#0C4A3E]" : "text-[#9E2A2B]") : "text-[#0C0E12]"
                        }`}
                      >
                        {!q.settled
                          ? "—"
                          : settlement
                            ? `$${formatUsdcAtomic(settlement.price)} cUSDC`
                            : shortenHex(q.encClearedPrice, 6, 4)}
                      </div>
                    </div>
                  </div>

                  {/* Interactive Fill / Decrypt Controls */}
                  {!q.settled && !q.cancelled && !expired ? (
                    <div className="mt-4 flex flex-col gap-2.5 border-t border-black/[0.06] pt-4 sm:flex-row sm:items-end">
                      <div className="min-w-0 sm:w-52">
                        <label
                          htmlFor={`fill-vault-${q.quoteId}`}
                          className="block text-[11px] font-medium text-[#0C0E12]"
                        >
                          Paying Vault
                        </label>
                        <select
                          id={`fill-vault-${q.quoteId}`}
                          disabled={q.vaultId > 0}
                          value={selectedFillVault}
                          onChange={(e) =>
                            setVaultByQuote((prev) => ({ ...prev, [q.quoteId]: Number(e.target.value) }))
                          }
                          className="input-field mt-1 !h-9 truncate !py-0 font-mono text-xs"
                        >
                          {vaults.map((v) => (
                            <option key={v.vaultId} value={v.vaultId}>
                              {formatVaultSelectOption(v.vaultId, v.label, 18)}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex-1">
                        <label
                          htmlFor={`fill-bid-${q.quoteId}`}
                          className="block text-[11px] font-medium text-[#0C0E12]"
                        >
                          Encrypted Max Bid (cUSDC)
                        </label>
                        <input
                          id={`fill-bid-${q.quoteId}`}
                          type="text"
                          inputMode="decimal"
                          value={bidByQuote[q.quoteId] ?? "20"}
                          onChange={(e) => setBidByQuote((prev) => ({ ...prev, [q.quoteId]: e.target.value }))}
                          placeholder="20.00"
                          className="input-field mt-1 !h-9 font-mono tabular-nums"
                        />
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleFillQuote(q)}
                          disabled={busyAction !== null}
                          className="btn-primary !h-9 shrink-0"
                        >
                          <Scales size={15} weight="bold" />
                          {busyAction === `fill-${q.quoteId}` ? "Settling..." : "Fill at Midpoint"}
                        </button>
                        {isVendor && (
                          <button
                            type="button"
                            onClick={() => handleCancelQuote(q.quoteId)}
                            disabled={busyAction !== null}
                            className="btn-danger-outline !h-9 shrink-0"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </div>
                  ) : q.settled ? (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] pt-3 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#5A5E66]">
                        <Handshake size={14} /> Filled by Vault #{q.filledVaultId} · Receipt #{q.receiptId}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDecryptSettlement(q)}
                        disabled={busyAction !== null}
                        className="btn-secondary !h-8 !py-0 !text-xs"
                      >
                        <Eye size={13} weight="bold" />
                        {busyAction === `decrypt-${q.quoteId}` ? "Decrypting..." : "Decrypt Settlement Outcome"}
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
