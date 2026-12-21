"use client";

import { useCallback, useEffect, useState } from "react";
import { useAccount, usePublicClient, useSwitchChain, useWriteContract } from "wagmi";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import { keccak256, toHex } from "viem";
import {
  ArrowsClockwise,
  CheckCircle,
  Clock,
  Eye,
  Handshake,
  LockKey,
  Plus,
  Scales,
  X,
  XCircle,
} from "@phosphor-icons/react";
import { COFFER_RFQ_ABI, COFFER_VAULT_ABI } from "@/lib/abis";
import { BSC_TESTNET_CHAIN_ID, BSC_TESTNET_GAS_PRICE, CONTRACTS } from "@/lib/contracts";
import {
  decodeDecryptedBigInt,
  decodeDecryptedBool,
  formatErrorMessage,
  formatRelativeExpiry,
  formatUsdcAtomic,
  parseUsdcAtomic,
  shortenHex,
} from "@/lib/format";
import type { SerializedQuote, SerializedVault } from "@/lib/onchain";
import { withAutoReauth, wrapWriteContract } from "@/lib/wallet";
import { CofferSelect } from "./CofferSelect";
import { StatusNotice } from "./StatusNotice";

const EXPIRY_OPTIONS = [
  { value: "3600", label: "1 hour" },
  { value: "86400", label: "24 hours" },
  { value: "604800", label: "7 days" },
  { value: "2592000", label: "30 days" },
];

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
  const { address, chainId, isConnected, connector } = useAccount();
  const { openConnectModal } = useConnectModal();
  const { switchChainAsync } = useSwitchChain();
  const publicClient = usePublicClient({ chainId: BSC_TESTNET_CHAIN_ID });
  const { writeContractAsync: rawWriteContractAsync } = useWriteContract();
  const writeContractAsync = wrapWriteContract(connector, rawWriteContractAsync);
  const sdk = useZamaSDK();

  const [mounted, setMounted] = useState(false);
  const [nowSec, setNowSec] = useState(initialNowSec);
  const [quotes, setQuotes] = useState<SerializedQuote[]>(initialQuotes);
  const [vaults, setVaults] = useState<SerializedVault[]>(initialVaults);
  const [refreshing, setRefreshing] = useState(false);
  const [showPostModal, setShowPostModal] = useState(false);

  useEffect(() => {
    setMounted(true);
    setNowSec(Math.floor(Date.now() / 1000));
  }, []);

  // Create Quote modal inputs
  const [title, setTitle] = useState("Dedicated H100 Batch — 25M Tokens");
  const [summary, setSummary] = useState("Private compute block settled at encrypted midpoint.");
  const [targetVaultId, setTargetVaultId] = useState("0");
  const [ttlSeconds, setTtlSeconds] = useState("604800");
  const [askPrice, setAskPrice] = useState("14");

  // Fill Quote inputs keyed by quoteId
  const [bidByQuote, setBidByQuote] = useState<Record<number, string>>({});
  const [vaultByQuote, setVaultByQuote] = useState<Record<number, number>>({});
  const [decryptedByQuote, setDecryptedByQuote] = useState<Record<number, DecryptedSettlement>>({});
  const [decryptedAskByQuote, setDecryptedAskByQuote] = useState<Record<number, bigint>>({});

  const [busyKeys, setBusyKeys] = useState<Record<string, boolean>>({});
  const isBusy = (key: string) => Boolean(busyKeys[key]);
  const setKeyBusy = (key: string, active: boolean) =>
    setBusyKeys((prev) => (Boolean(prev[key]) === active ? prev : { ...prev, [key]: active }));
  const [banner, setBanner] = useState<{ kind: "ok" | "error" | "warn"; text: string; tx?: string } | null>(null);

  const userOwnedVault =
    mounted && address ? vaults.find((v) => v.owner.toLowerCase() === address.toLowerCase()) ?? null : null;
  const defaultUserVaultId = userOwnedVault?.vaultId || vaults[0]?.vaultId || 1;

  const vaultSelectOptions = vaults.map((v) => {
    const owned = Boolean(mounted && address && v.owner.toLowerCase() === address.toLowerCase());
    return {
      value: String(v.vaultId),
      prefix: `#${v.vaultId}`,
      label: v.label,
      hint: owned
        ? "Your vault"
        : v.certifiedSolvent
          ? `Solvent ≥ $${formatUsdcAtomic(v.certifiedThreshold)}`
          : `Owner ${shortenHex(v.owner, 4, 4)}`,
    };
  });

  const quoteVaultScopeOptions = [
    { value: "0", label: "Any vault", hint: "Open to all Coffer vaults" },
    ...vaultSelectOptions,
  ];

  const refreshState = useCallback(async () => {
    setRefreshing(true);
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const res = await fetch("/api/state?fresh=1", { cache: "no-store" });
          if (!res.ok) return;
          const data = await res.json();
          setQuotes(data.quotes ?? []);
          setVaults(data.vaults ?? []);
          return;
        } catch (err) {
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 600));
          } else {
            console.warn("[Coffer] RFQ state refresh failed:", err);
          }
        }
      }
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

      setKeyBusy("createQuote", true);
      setBanner({ kind: "warn", text: "Encrypting vendor reserve ask locally..." });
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
      setShowPostModal(false);
      setBanner({
        kind: "ok",
        text: `Published "${title.trim()}". Your $${formatUsdcAtomic(askAtomic)} ask stays encrypted on-chain.`,
        tx: hash,
      });
      await refreshState();
    } catch (err) {
      console.error("[Coffer] createQuote failed:", err);
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setKeyBusy("createQuote", false);
    }
  }

  async function handleFillQuote(q: SerializedQuote) {
    setBanner(null);
    const busyKey = `fill-${q.quoteId}`;
    try {
      const ctx = await requireWallet();
      if (!ctx) return;
      const { address: user, writeContractAsync: wc, publicClient: pc } = ctx;
      const chosenVaultId = q.vaultId > 0 ? q.vaultId : (vaultByQuote[q.quoteId] ?? defaultUserVaultId);
      const bidRaw = bidByQuote[q.quoteId] ?? "20";
      const bidAtomic = parseUsdcAtomic(bidRaw);

      setKeyBusy(busyKey, true);

      // Pre-check agent authorization & RFQ operator before encrypting or opening MetaMask.
      const [policy, isRfqOp] = await Promise.all([
        pc.readContract({
          address: CONTRACTS.cofferVault,
          abi: COFFER_VAULT_ABI,
          functionName: "getAgentPolicy",
          args: [BigInt(chosenVaultId), user],
        }),
        pc.readContract({
          address: CONTRACTS.cofferVault,
          abi: COFFER_VAULT_ABI,
          functionName: "rfqOperators",
          args: [BigInt(chosenVaultId), CONTRACTS.cofferRfq],
        }),
      ]);

      if (!policy.enabled) {
        if (q.vaultId > 0) {
          throw new Error(
            `Quote #${q.quoteId} is restricted to Vault #${q.vaultId}, and your wallet isn't authorized to spend from it. Bid on an open quote below, or post a quote open to any vault.`,
          );
        }
        if (userOwnedVault && userOwnedVault.vaultId !== chosenVaultId) {
          throw new Error(
            `Your wallet isn't authorized to spend from Vault #${chosenVaultId}. Choose your own Vault #${userOwnedVault.vaultId} in Paying vault and try again.`,
          );
        }
        throw new Error(
          `Your wallet isn't authorized to spend from Vault #${chosenVaultId}. Enable it under Spending Rules on Treasury first.`,
        );
      }

      if (!isRfqOp) {
        const targetVault = vaults.find((v) => v.vaultId === chosenVaultId);
        if (targetVault && targetVault.owner.toLowerCase() !== user.toLowerCase()) {
          throw new Error(`Vault #${chosenVaultId}'s owner needs to enable RFQ settlement before quotes can clear.`);
        }
        setBanner({ kind: "warn", text: `Enabling RFQ settlement on Vault #${chosenVaultId}...` });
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
        text: `Encrypting $${formatUsdcAtomic(bidAtomic)} max bid and clearing at midpoint...`,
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
      setBanner({
        kind: "ok",
        text: `Quote #${q.quoteId} settled via Vault #${chosenVaultId}. Click Reveal outcome to inspect the clearing price.`,
        tx: hash,
      });
      await refreshState();
    } catch (err) {
      console.error("[Coffer] fillQuote failed:", err);
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setKeyBusy(busyKey, false);
    }
  }

  async function handleCancelQuote(quoteId: number) {
    setBanner(null);
    const busyKey = `cancel-${quoteId}`;
    try {
      const ctx = await requireWallet();
      if (!ctx) return;
      const { writeContractAsync: wc, publicClient: pc } = ctx;
      setKeyBusy(busyKey, true);
      const hash = await wc({
        chainId: BSC_TESTNET_CHAIN_ID,
        address: CONTRACTS.cofferRfq,
        abi: COFFER_RFQ_ABI,
        functionName: "cancelQuote",
        args: [BigInt(quoteId)],
        gasPrice: BSC_TESTNET_GAS_PRICE,
      });
      await pc.waitForTransactionReceipt({ hash });
      setBanner({ kind: "ok", text: `Quote #${quoteId} cancelled.`, tx: hash });
      await refreshState();
    } catch (err) {
      console.error("[Coffer] cancelQuote failed:", err);
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setKeyBusy(busyKey, false);
    }
  }

  async function handleDecryptSettlement(q: SerializedQuote) {
    setBanner(null);
    const busyKey = `decrypt-${q.quoteId}`;
    try {
      const ctx = await requireWallet();
      if (!ctx) return;
      setKeyBusy(busyKey, true);
      const res = await withAutoReauth(connector, () =>
        sdk.decryption.decryptValues([
          { encryptedValue: q.encCleared, contractAddress: CONTRACTS.cofferRfq },
          { encryptedValue: q.encClearedPrice, contractAddress: CONTRACTS.cofferRfq },
        ]),
      );
      setDecryptedByQuote((prev) => ({
        ...prev,
        [q.quoteId]: {
          cleared: decodeDecryptedBool(res[q.encCleared]),
          price: decodeDecryptedBigInt(res[q.encClearedPrice]),
        },
      }));
    } catch (err) {
      console.error("[Coffer] decryptSettlement failed:", err);
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setKeyBusy(busyKey, false);
    }
  }

  async function handleDecryptOwnAsk(q: SerializedQuote) {
    setBanner(null);
    const busyKey = `decryptAsk-${q.quoteId}`;
    try {
      const ctx = await requireWallet();
      if (!ctx) return;
      setKeyBusy(busyKey, true);
      const res = await withAutoReauth(connector, () =>
        sdk.decryption.decryptValues([{ encryptedValue: q.encAskPrice, contractAddress: CONTRACTS.cofferRfq }]),
      );
      setDecryptedAskByQuote((prev) => ({
        ...prev,
        [q.quoteId]: decodeDecryptedBigInt(res[q.encAskPrice]),
      }));
    } catch (err) {
      console.error("[Coffer] decryptOwnAsk failed:", err);
      setBanner({ kind: "error", text: formatErrorMessage(err) });
    } finally {
      setKeyBusy(busyKey, false);
    }
  }

  return (
    <div className="space-y-9">
      {/* Calm Editorial Hero */}
      <section className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-xl">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-[#0A5C46]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#0A5C46]" />
            <span>Two-Sided Encrypted Clearing</span>
          </div>
          <h1 className="mt-3 text-4xl font-semibold leading-[1.05] tracking-[-0.042em] text-[#0B0E11] sm:text-[50px]">
            Sealed price discovery.
          </h1>
          <p className="mt-4 text-[15px] leading-relaxed text-[#585D65] sm:text-base">
            Vendors seal their minimum ask. Agents seal their maximum bid. Matching orders settle at the exact
            midpoint — failed bids never expose either price.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={refreshState}
            disabled={refreshing}
            className="btn-secondary !h-10 !rounded-full !px-4 !text-xs"
          >
            <ArrowsClockwise size={14} className={refreshing ? "animate-spin" : ""} />
            {refreshing ? "Syncing" : "Sync"}
          </button>
          <button
            type="button"
            onClick={() => setShowPostModal(true)}
            className="btn-primary !h-10 !rounded-full !px-4.5 !text-xs"
          >
            <Plus size={15} weight="bold" />
            Post Sealed Quote
          </button>
        </div>
      </section>

      {banner && <StatusNotice banner={banner} onDismiss={() => setBanner(null)} />}

      {/* Spacious Full-Width Sealed RFQ Book */}
      <section className="space-y-4">
        {quotes.length === 0 ? (
          <div className="card-arch p-12 text-center text-sm text-[#585D65]">
            No sealed quotes live yet. Post one as a vendor above.
          </div>
        ) : (
          quotes.map((q) => {
            const expired = !q.settled && !q.cancelled && q.expiresAt <= nowSec;
            const isVendor = Boolean(address && q.vendor.toLowerCase() === address.toLowerCase());
            const settlement = decryptedByQuote[q.quoteId];
            const ownAsk = decryptedAskByQuote[q.quoteId];
            const selectedFillVault = q.vaultId > 0 ? q.vaultId : (vaultByQuote[q.quoteId] ?? defaultUserVaultId);

            return (
              <div key={q.quoteId} className="card-arch p-6 sm:p-7">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="max-w-2xl">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-xs font-semibold text-[#848A94]">#{q.quoteId}</span>
                      {q.settled ? (
                        <span className="badge-pill bg-[#E8F4EF] text-[#0A5C46]">
                          <CheckCircle size={12} weight="fill" /> Settled
                        </span>
                      ) : q.cancelled ? (
                        <span className="badge-pill bg-[#FDEEEF] text-[#A3272B]">
                          <XCircle size={12} weight="fill" /> Cancelled
                        </span>
                      ) : expired ? (
                        <span className="badge-pill bg-[#FBF2DA] text-[#8C5700]">Expired</span>
                      ) : (
                        <span className="badge-pill bg-[#EAF2FC] text-[#184E8C]">Open</span>
                      )}
                      <span className="text-xs text-[#848A94]">
                        {q.vaultId === 0 ? "Any vault" : `Vault #${q.vaultId} only`}
                      </span>
                    </div>
                    <h2 className="mt-2 text-lg font-semibold tracking-[-0.025em] text-[#0B0E11]">{q.title}</h2>
                    {q.summary && <p className="mt-1 text-sm text-[#585D65]">{q.summary}</p>}
                  </div>

                  <div className="flex shrink-0 flex-row items-center gap-4 font-mono text-xs text-[#848A94] sm:flex-col sm:items-end sm:gap-1">
                    <span>Vendor {shortenHex(q.vendor, 4, 4)}</span>
                    {!q.settled && !q.cancelled && (
                      <span className="inline-flex items-center gap-1">
                        <Clock size={12} /> {formatRelativeExpiry(q.expiresAt, nowSec)}
                      </span>
                    )}
                  </div>
                </div>

                {/* Clean 3-Column Price Readout */}
                <div className="mt-5 grid grid-cols-1 gap-4 rounded-2xl border border-black/[0.055] bg-[#F7F7F4] p-4 sm:grid-cols-3">
                  <div>
                    <div className="text-[11px] font-medium text-[#585D65]">Vendor ask</div>
                    <div className="mt-1 flex items-center gap-2 font-mono text-sm font-semibold text-[#0B0E11]">
                      {ownAsk !== undefined ? (
                        `$${formatUsdcAtomic(ownAsk)}`
                      ) : (
                        <span className="inline-flex items-center gap-1.5">
                          <LockKey size={13} className="text-[#0A5C46]" />
                          Sealed
                        </span>
                      )}
                      {isVendor && ownAsk === undefined && (
                        <button
                          type="button"
                          onClick={() => handleDecryptOwnAsk(q)}
                          disabled={isBusy(`decryptAsk-${q.quoteId}`)}
                          className="inline-flex h-6 items-center rounded-full border border-[#0A5C46]/25 bg-white px-2.5 font-sans text-[11px] font-medium text-[#0A5C46] transition hover:bg-[#E8F4EF] disabled:opacity-45"
                        >
                          {isBusy(`decryptAsk-${q.quoteId}`) ? "Revealing..." : "Reveal"}
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="text-[11px] font-medium text-[#585D65]">Match status</div>
                    <div className="mt-1 text-sm font-semibold text-[#0B0E11]">
                      {!q.settled
                        ? "Awaiting sealed bid"
                        : settlement
                          ? settlement.cleared
                            ? "Matched & settled"
                            : "Did not clear"
                          : "Settled (sealed)"}
                    </div>
                  </div>

                  <div>
                    <div className="text-[11px] font-medium text-[#585D65]">Midpoint paid</div>
                    <div
                      className={`mt-1 font-mono text-sm font-semibold tabular-nums ${
                        settlement ? (settlement.cleared ? "text-[#0A5C46]" : "text-[#A3272B]") : "text-[#0B0E11]"
                      }`}
                    >
                      {!q.settled ? (
                        "—"
                      ) : settlement ? (
                        `$${formatUsdcAtomic(settlement.price)} cUSDC`
                      ) : (
                        <span className="inline-flex items-center gap-1.5 font-sans">
                          <LockKey size={13} className="text-[#0A5C46]" />
                          Sealed
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Focused Action Bar */}
                {!q.settled && !q.cancelled && !expired ? (
                  <div className="mt-5 flex flex-col gap-3 border-t border-black/[0.06] pt-5 sm:flex-row sm:items-end">
                    <div className="min-w-0 sm:w-64">
                      <label
                        htmlFor={`fill-vault-${q.quoteId}`}
                        className="block text-xs font-medium text-[#0B0E11]"
                      >
                        Paying vault
                      </label>
                      <CofferSelect
                        id={`fill-vault-${q.quoteId}`}
                        disabled={q.vaultId > 0}
                        value={String(selectedFillVault)}
                        options={vaultSelectOptions}
                        onChange={(val) => setVaultByQuote((prev) => ({ ...prev, [q.quoteId]: Number(val) }))}
                        className="mt-1.5"
                      />
                    </div>

                    <div className="flex-1">
                      <label htmlFor={`fill-bid-${q.quoteId}`} className="block text-xs font-medium text-[#0B0E11]">
                        Your max bid (cUSDC)
                      </label>
                      <div className="relative mt-1.5">
                        <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 font-mono text-sm text-[#848A94]">
                          $
                        </span>
                        <input
                          id={`fill-bid-${q.quoteId}`}
                          type="text"
                          inputMode="decimal"
                          value={bidByQuote[q.quoteId] ?? "20"}
                          onChange={(e) => setBidByQuote((prev) => ({ ...prev, [q.quoteId]: e.target.value }))}
                          placeholder="20.00"
                          className="input-field !h-10 !pl-7 font-mono tabular-nums"
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleFillQuote(q)}
                        disabled={isBusy(`fill-${q.quoteId}`) || isBusy(`cancel-${q.quoteId}`)}
                        className="btn-primary !h-10 shrink-0 !px-5"
                      >
                        <Scales size={15} weight="bold" />
                        {isBusy(`fill-${q.quoteId}`) ? "Settling..." : "Submit Sealed Bid"}
                      </button>
                      {isVendor && (
                        <button
                          type="button"
                          onClick={() => handleCancelQuote(q.quoteId)}
                          disabled={isBusy(`cancel-${q.quoteId}`) || isBusy(`fill-${q.quoteId}`)}
                          className="btn-danger-outline !h-10 shrink-0"
                        >
                          {isBusy(`cancel-${q.quoteId}`) ? "Cancelling..." : "Cancel"}
                        </button>
                      )}
                    </div>
                  </div>
                ) : q.settled ? (
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-black/[0.06] pt-4 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[#585D65]">
                      <Handshake size={14} className="text-[#0A5C46]" /> Paid via Vault #{q.filledVaultId} · Receipt #{q.receiptId}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDecryptSettlement(q)}
                      disabled={isBusy(`decrypt-${q.quoteId}`)}
                      className="btn-secondary !h-8 !rounded-full !px-3.5 !py-0 !text-xs"
                    >
                      <Eye size={13} weight="bold" />
                      {isBusy(`decrypt-${q.quoteId}`) ? "Decrypting..." : "Reveal outcome"}
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </section>

      {/* Post Sealed Quote Liquid Glass Modal */}
      {showPostModal && (
        <div
          className="glass-scrim fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="post-quote-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowPostModal(false);
          }}
        >
          <div className="glass-sheet w-full max-w-lg p-6">
            <div className="flex items-start justify-between gap-4 border-b border-black/[0.07] pb-4">
              <div>
                <h2 id="post-quote-title" className="text-base font-semibold tracking-[-0.02em] text-[#0B0E11]">
                  Post a sealed vendor quote
                </h2>
                <p className="mt-0.5 text-xs text-[#585D65]">
                  Your reserve ask is encrypted on-chain. Quotes close after one attempt to prevent price probing.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPostModal(false)}
                aria-label="Close modal"
                className="rounded-full p-1.5 text-[#585D65] transition hover:bg-black/[0.06] hover:text-[#0B0E11]"
              >
                <X size={16} />
              </button>
            </div>

            <div className="mt-5 space-y-4">
              <div>
                <label htmlFor="rfq-title" className="block text-xs font-medium text-[#0B0E11]">
                  Offering title
                </label>
                <input
                  id="rfq-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="input-field mt-1.5"
                />
              </div>

              <div>
                <label htmlFor="rfq-summary" className="block text-xs font-medium text-[#0B0E11]">
                  Short description
                </label>
                <textarea
                  id="rfq-summary"
                  rows={2}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  className="input-field mt-1.5 resize-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label htmlFor="rfq-ask" className="block text-xs font-medium text-[#0B0E11]">
                    Minimum ask (cUSDC)
                  </label>
                  <div className="relative mt-1.5">
                    <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 font-mono text-sm text-[#848A94]">
                      $
                    </span>
                    <input
                      id="rfq-ask"
                      type="text"
                      inputMode="decimal"
                      value={askPrice}
                      onChange={(e) => setAskPrice(e.target.value)}
                      className="input-field !pl-7 font-mono tabular-nums"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="rfq-vault-scope" className="block text-xs font-medium text-[#0B0E11]">
                    Eligible vaults
                  </label>
                  <CofferSelect
                    id="rfq-vault-scope"
                    value={targetVaultId}
                    options={quoteVaultScopeOptions}
                    onChange={setTargetVaultId}
                    className="mt-1.5"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="rfq-ttl" className="block text-xs font-medium text-[#0B0E11]">
                  Expires in
                </label>
                <CofferSelect
                  id="rfq-ttl"
                  value={ttlSeconds}
                  options={EXPIRY_OPTIONS}
                  onChange={setTtlSeconds}
                  className="mt-1.5"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPostModal(false)}
                  className="btn-secondary !h-9 !rounded-full !px-4 !text-xs"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleCreateQuote}
                  disabled={isBusy("createQuote")}
                  className="btn-primary !h-9 !rounded-full !px-5 !text-xs"
                >
                  <LockKey size={14} weight="bold" />
                  {isBusy("createQuote") ? "Publishing..." : "Encrypt & Publish"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
