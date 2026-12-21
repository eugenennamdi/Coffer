"use client";

import { useEffect, useState } from "react";
import {
  useAccount,
  useBalance,
  usePublicClient,
  useReadContract,
  useSignMessage,
  useSwitchChain,
  useWriteContract,
} from "wagmi";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { formatEther, getAddress, maxUint256 } from "viem";
import {
  ArrowSquareOut,
  CheckCircle,
  Coins,
  Eye,
  EyeSlash,
  GasPump,
  LockKey,
  X,
} from "@phosphor-icons/react";
import { CUSDC_MOCK_ABI, USDC_MOCK_ABI } from "@/lib/abis";
import {
  BSC_TESTNET_CHAIN_ID,
  BSC_TESTNET_GAS_PRICE,
  CONTRACTS,
  MAX_UINT48,
  TBNB_FAUCET_URL,
  txExplorerUrl,
} from "@/lib/contracts";
import {
  FAUCET_CLAIM_TBNB,
  FAUCET_MAX_RECIPIENT_WEI,
  buildFaucetClaimMessage,
} from "@/lib/faucet";
import {
  formatErrorMessage,
  formatUsdcAtomic,
  isZeroHandle,
  parseUsdcAtomic,
  shortenHex,
} from "@/lib/format";
import { withAutoReauth, wrapWriteContract } from "@/lib/wallet";
import { useWalletBalance } from "./BalanceContext";
import { StatusNotice } from "./StatusNotice";

interface ShieldModalProps {
  open: boolean;
  onClose: () => void;
}

interface ProgressState {
  step: number;
  total: number;
  label: string;
}

interface MintedSummary {
  amountFormatted: string;
  txHash: string;
}

interface FaucetInfo {
  enabled: boolean;
  claimAmountTbnb: string;
  availableClaims?: number;
}

export function ShieldModal({ open, onClose }: ShieldModalProps) {
  const { address, chainId, isConnected, connector } = useAccount();
  const { openConnectModal } = useConnectModal();
  const { switchChainAsync } = useSwitchChain();
  const publicClient = usePublicClient({ chainId: BSC_TESTNET_CHAIN_ID });
  const { writeContractAsync: rawWriteContractAsync } = useWriteContract();
  const writeContractAsync = wrapWriteContract(connector, rawWriteContractAsync);
  const { signMessageAsync } = useSignMessage();
  const {
    cusdcHandle,
    walletCusdcBalance,
    revealingWallet,
    revealWalletBalance,
    hideWalletBalance,
    refreshWalletBalanceAfterTx,
  } = useWalletBalance();

  const [amountInput, setAmountInput] = useState("100");
  const [busyKeys, setBusyKeys] = useState<Record<string, boolean>>({});
  const isBusy = (key: string) => Boolean(busyKeys[key]);
  const setKeyBusy = (key: string, active: boolean) =>
    setBusyKeys((prev) => (Boolean(prev[key]) === active ? prev : { ...prev, [key]: active }));
  const [progress, setProgress] = useState<ProgressState | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [faucetInfo, setFaucetInfo] = useState<FaucetInfo | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);
  const [mintedSummary, setMintedSummary] = useState<MintedSummary | null>(null);
  const [lastTx, setLastTx] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: tbnbBalance, refetch: refetchTbnb } = useBalance({
    address,
    chainId: BSC_TESTNET_CHAIN_ID,
    query: { enabled: Boolean(open && address) },
  });

  const { data: usdcBalance, refetch: refetchUsdc } = useReadContract({
    address: CONTRACTS.usdcMock,
    abi: USDC_MOCK_ABI,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    chainId: BSC_TESTNET_CHAIN_ID,
    query: { enabled: Boolean(open && address) },
  });

  const { data: usdcAllowance, refetch: refetchAllowance } = useReadContract({
    address: CONTRACTS.usdcMock,
    abi: USDC_MOCK_ABI,
    functionName: "allowance",
    args: address ? [address, CONTRACTS.cusdcMock] : undefined,
    chainId: BSC_TESTNET_CHAIN_ID,
    query: { enabled: Boolean(open && address) },
  });

  const { data: vaultOperatorEnabled, refetch: refetchOperator } = useReadContract({
    address: CONTRACTS.cusdcMock,
    abi: CUSDC_MOCK_ABI,
    functionName: "isOperator",
    args: address ? [address, CONTRACTS.cofferVault] : undefined,
    chainId: BSC_TESTNET_CHAIN_ID,
    query: { enabled: Boolean(open && address) },
  });

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetch("/api/faucet", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data) setFaucetInfo(data as FaucetInfo);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    setElapsedSec(0);
    if (!progress) return;
    const startedAt = Date.now();
    const id = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [progress]);

  if (!open) return null;

  const tbnbWei = tbnbBalance?.value ?? null;
  const hasEnoughGas = tbnbWei !== null && tbnbWei >= FAUCET_MAX_RECIPIENT_WEI;
  const tbnbFormatted = tbnbWei !== null ? Number(formatEther(tbnbWei)).toFixed(4) : null;

  function handleClose() {
    setMintedSummary(null);
    setInfoNotice(null);
    setError(null);
    setProgress(null);
    onClose();
  }

  async function ensureBscTestnet(): Promise<boolean> {
    if (!isConnected || !address || !publicClient) {
      openConnectModal?.();
      return false;
    }
    if (chainId !== BSC_TESTNET_CHAIN_ID) {
      await switchChainAsync({ chainId: BSC_TESTNET_CHAIN_ID });
    }
    return true;
  }

  async function runClaimSponsoredGas() {
    setError(null);
    setInfoNotice(null);
    try {
      if (!isConnected || !address) {
        openConnectModal?.();
        return;
      }
      setKeyBusy("faucet", true);
      const checksumAddress = getAddress(address);
      const timestamp = Date.now();
      const message = buildFaucetClaimMessage(checksumAddress, timestamp);

      setProgress({ step: 1, total: 1, label: "Sign free gas claim in your wallet (0 gas)" });
      const signature = await withAutoReauth(connector, () => signMessageAsync({ message }));

      setProgress({ step: 1, total: 1, label: `Sending ${FAUCET_CLAIM_TBNB} free tBNB on BSC Testnet` });
      const res = await fetch("/api/faucet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: checksumAddress, timestamp, signature }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data.error === "string" ? data.error : "Sponsored gas claim failed.");
      }

      setLastTx(data.txHash ?? null);
      await refetchTbnb().catch(() => {});
      setFaucetInfo((prev) =>
        prev && typeof prev.availableClaims === "number"
          ? { ...prev, availableClaims: Math.max(0, prev.availableClaims - 1) }
          : prev,
      );
      setProgress(null);
      setInfoNotice(`Sent ${data.amount ?? FAUCET_CLAIM_TBNB} free tBNB to your wallet.`);
    } catch (err) {
      console.error("[Coffer] sponsored gas claim failed:", err);
      setProgress(null);
      setError(formatErrorMessage(err));
    } finally {
      setKeyBusy("faucet", false);
    }
  }

  async function runOneClickShield() {
    setError(null);
    setInfoNotice(null);
    setMintedSummary(null);
    setLastTx(null);
    try {
      if (!(await ensureBscTestnet())) return;
      const atomic = parseUsdcAtomic(amountInput);
      if (atomic <= 0n) throw new Error("Enter an amount greater than 0.");

      const formatted = formatUsdcAtomic(atomic);
      const hadZeroBeforeMint = !cusdcHandle || isZeroHandle(cusdcHandle) || walletCusdcBalance === 0n;

      setKeyBusy("shield", true);

      // Read live balances/allowances once so repeat runs skip already-completed approvals.
      const [liveUsdc, liveAllowance, liveOperator] = await Promise.all([
        refetchUsdc().then((r) => r.data ?? usdcBalance ?? 0n),
        refetchAllowance().then((r) => r.data ?? usdcAllowance ?? 0n),
        refetchOperator().then((r) => r.data ?? vaultOperatorEnabled ?? false),
      ]);

      const needMint = liveUsdc < atomic;
      const needApprove = liveAllowance < atomic;
      const needOperator = !liveOperator;
      const totalSteps = (needMint ? 1 : 0) + (needApprove ? 1 : 0) + 1 + (needOperator ? 1 : 0);
      let currentStep = 0;

      if (needMint) {
        currentStep += 1;
        setProgress({ step: currentStep, total: totalSteps, label: `Minting $${formatted} test USDC` });
        const mintHash = await writeContractAsync({
          chainId: BSC_TESTNET_CHAIN_ID,
          address: CONTRACTS.usdcMock,
          abi: USDC_MOCK_ABI,
          functionName: "mint",
          args: [address!, atomic],
          gasPrice: BSC_TESTNET_GAS_PRICE,
        });
        setLastTx(mintHash);
        await publicClient!.waitForTransactionReceipt({ hash: mintHash });
      }

      if (needApprove) {
        currentStep += 1;
        setProgress({ step: currentStep, total: totalSteps, label: "Approving private cUSDC wrap (one-time)" });
        const appHash = await writeContractAsync({
          chainId: BSC_TESTNET_CHAIN_ID,
          address: CONTRACTS.usdcMock,
          abi: USDC_MOCK_ABI,
          functionName: "approve",
          args: [CONTRACTS.cusdcMock, maxUint256],
          gasPrice: BSC_TESTNET_GAS_PRICE,
        });
        setLastTx(appHash);
        await publicClient!.waitForTransactionReceipt({ hash: appHash });
      }

      currentStep += 1;
      setProgress({ step: currentStep, total: totalSteps, label: `Shielding $${formatted} into private cUSDC` });
      const wrapHash = await writeContractAsync({
        chainId: BSC_TESTNET_CHAIN_ID,
        address: CONTRACTS.cusdcMock,
        abi: CUSDC_MOCK_ABI,
        functionName: "wrap",
        args: [address!, atomic],
        gasPrice: BSC_TESTNET_GAS_PRICE,
      });
      setLastTx(wrapHash);
      await publicClient!.waitForTransactionReceipt({ hash: wrapHash });

      let finalHash = wrapHash;
      if (needOperator) {
        currentStep += 1;
        setProgress({ step: currentStep, total: totalSteps, label: "Enabling Coffer vault deposits" });
        const opHash = await writeContractAsync({
          chainId: BSC_TESTNET_CHAIN_ID,
          address: CONTRACTS.cusdcMock,
          abi: CUSDC_MOCK_ABI,
          functionName: "setOperator",
          args: [CONTRACTS.cofferVault, MAX_UINT48],
          gasPrice: BSC_TESTNET_GAS_PRICE,
        });
        finalHash = opHash;
        setLastTx(opHash);
        await publicClient!.waitForTransactionReceipt({ hash: opHash });
      }

      await Promise.all([
        refetchUsdc(),
        refetchAllowance(),
        refetchOperator(),
        refetchTbnb(),
        refreshWalletBalanceAfterTx({ mintedAtomic: atomic, hadZeroBeforeMint }),
      ]).catch(() => {});
      setProgress(null);
      setMintedSummary({ amountFormatted: formatted, txHash: finalHash });
    } catch (err) {
      console.error("[Coffer] shield failed:", err);
      setProgress(null);
      setError(formatErrorMessage(err));
    } finally {
      setKeyBusy("shield", false);
    }
  }

  async function runEnableOperatorOnly() {
    setError(null);
    setInfoNotice(null);
    try {
      if (!(await ensureBscTestnet())) return;
      setKeyBusy("operator", true);
      setProgress({ step: 1, total: 1, label: "Enabling Coffer vault deposits" });
      const hash = await writeContractAsync({
        chainId: BSC_TESTNET_CHAIN_ID,
        address: CONTRACTS.cusdcMock,
        abi: CUSDC_MOCK_ABI,
        functionName: "setOperator",
        args: [CONTRACTS.cofferVault, MAX_UINT48],
        gasPrice: BSC_TESTNET_GAS_PRICE,
      });
      setLastTx(hash);
      await publicClient!.waitForTransactionReceipt({ hash });
      await refetchOperator().catch(() => {});
      setProgress(null);
      setInfoNotice("Vault deposit access enabled.");
    } catch (err) {
      console.error("[Coffer] setOperator failed:", err);
      setProgress(null);
      setError(formatErrorMessage(err));
    } finally {
      setKeyBusy("operator", false);
    }
  }

  async function runToggleCusdcVisibility() {
    setError(null);
    setInfoNotice(null);
    if (walletCusdcBalance !== null) {
      hideWalletBalance();
      return;
    }
    try {
      setProgress({ step: 1, total: 1, label: "Decrypting private balance via Zama KMS" });
      const clear = await revealWalletBalance();
      setProgress(null);
      if (clear !== null) {
        setInfoNotice("Private cUSDC balance revealed locally in your browser.");
      }
    } catch (err) {
      console.error("[Coffer] decrypt cUSDC failed:", err);
      setProgress(null);
      setError(formatErrorMessage(err));
    }
  }

  return (
    <div
      className="glass-scrim fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shield-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="glass-sheet w-full max-w-lg p-6">
        <div className="flex items-start justify-between gap-4 border-b border-black/[0.075] pb-4">
          <div>
            <div className="flex items-center gap-2">
              <Coins size={18} weight="bold" className="text-[#0A5C46]" />
              <h2 id="shield-modal-title" className="text-base font-semibold tracking-[-0.02em] text-[#0B0E11]">
                Get confidential cUSDC
              </h2>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#585D65]">
              Mint testnet USDC, wrap 1:1 into private cUSDC, and enable vault deposits in one step.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close modal"
            className="rounded-full p-1.5 text-[#585D65] transition hover:bg-black/[0.06] hover:text-[#0B0E11]"
          >
            <X size={17} />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3">
          <div className="card-subtle p-4">
            <div className="text-xs font-medium text-[#585D65]">Public USDC</div>
            <div className="mt-1.5 font-mono text-lg font-semibold tabular-nums text-[#0B0E11]">
              {usdcBalance !== undefined ? `$${formatUsdcAtomic(usdcBalance)}` : "—"}
            </div>
          </div>
          <div className="card-subtle p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="whitespace-nowrap text-xs font-medium text-[#585D65]">Private cUSDC</span>
              <button
                type="button"
                onClick={runToggleCusdcVisibility}
                disabled={revealingWallet}
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-black/10 bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#0B0E11] transition hover:bg-black/[0.04] disabled:opacity-40"
              >
                {walletCusdcBalance !== null ? <EyeSlash size={12} /> : <Eye size={12} />}
                {revealingWallet ? "Revealing..." : walletCusdcBalance !== null ? "Hide" : "Reveal"}
              </button>
            </div>
            <div className="mt-1.5">
              {walletCusdcBalance !== null ? (
                <div className="font-mono text-lg font-semibold tabular-nums text-[#0B0E11]">
                  ${formatUsdcAtomic(walletCusdcBalance)}
                </div>
              ) : cusdcHandle && !isZeroHandle(cusdcHandle) ? (
                <div>
                  <div className="flex items-center gap-1.5 text-lg font-semibold tracking-[-0.02em] text-[#0B0E11]">
                    <LockKey size={15} weight="bold" className="text-[#0A5C46]" />
                    <span>Sealed</span>
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-[#848A94]">
                    Handle {shortenHex(cusdcHandle, 4, 4)}
                  </div>
                </div>
              ) : (
                <div className="font-mono text-lg font-semibold tabular-nums text-[#0B0E11]">$0.00</div>
              )}
            </div>
          </div>
        </div>

        {/* Sponsored Testnet Gas Row */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-black/[0.07] bg-[#F7F7F4] px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <GasPump size={15} weight="bold" className={hasEnoughGas ? "text-[#0A5C46]" : "text-[#8A5600]"} />
            <div>
              <span className="font-medium text-[#0B0E11]">Testnet gas</span>
              {tbnbFormatted !== null && (
                <span className="ml-2 font-mono text-[11px] tabular-nums text-[#585D65]">
                  {tbnbFormatted} tBNB
                </span>
              )}
            </div>
          </div>

          {hasEnoughGas ? (
            <span className="badge-pill bg-[#E8F4EF] text-[#0A5C46]">Ready</span>
          ) : faucetInfo?.enabled ? (
            <button
              type="button"
              onClick={runClaimSponsoredGas}
              disabled={isBusy("faucet") || isBusy("shield") || faucetInfo.availableClaims === 0}
              className="btn-secondary !h-8 !rounded-full !px-3.5 !py-0 !text-xs"
            >
              {isBusy("faucet")
                ? "Sending..."
                : isConnected
                  ? `Claim ${faucetInfo.claimAmountTbnb} free tBNB`
                  : "Connect for free tBNB"}
            </button>
          ) : (
            <a
              href={TBNB_FAUCET_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-[#0A5C46] hover:underline"
            >
              BNB Testnet Faucet <ArrowSquareOut size={11} />
            </a>
          )}
        </div>

        <div className="mt-2.5 flex items-center justify-between rounded-xl border border-black/[0.07] bg-[#F7F7F4] px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            {vaultOperatorEnabled ? (
              <CheckCircle size={16} weight="fill" className="text-[#0A5C46]" />
            ) : (
              <LockKey size={16} className="text-[#8A5600]" />
            )}
            <span className="font-medium text-[#0B0E11]">Vault deposit access</span>
          </div>
          {vaultOperatorEnabled ? (
            <span className="badge-pill bg-[#E8F4EF] text-[#0A5C46]">Enabled</span>
          ) : (
            <button
              type="button"
              onClick={runEnableOperatorOnly}
              disabled={isBusy("operator") || isBusy("shield")}
              className="btn-secondary !h-8 !rounded-full !px-3.5 !py-0 !text-xs"
            >
              {isBusy("operator") ? "Enabling..." : "Enable"}
            </button>
          )}
        </div>

        {/* Dedicated Success Confirmation View after Minting */}
        {mintedSummary ? (
          <div className="mt-5 rounded-2xl border border-[#0A5C46]/18 bg-[#E8F4EF]/65 p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0A5C46] text-white">
                  <CheckCircle size={17} weight="fill" />
                </span>
                <div>
                  <div className="text-sm font-semibold tracking-[-0.015em] text-[#0B0E11]">
                    ${mintedSummary.amountFormatted} cUSDC shielded
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#585D65]">
                    Your confidential balance is minted and ready to deposit into any Coffer vault.
                  </p>
                </div>
              </div>
              <a
                href={txExplorerUrl(mintedSummary.txHash)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#0A5C46]/20 bg-white px-2.5 py-1 font-mono text-[11px] font-medium text-[#0A5C46] transition hover:border-[#0A5C46]/40"
              >
                BscScan <ArrowSquareOut size={11} />
              </a>
            </div>

            <div className="mt-4 flex items-center justify-end gap-2 border-t border-[#0A5C46]/10 pt-4">
              <button
                type="button"
                onClick={() => {
                  setMintedSummary(null);
                  setLastTx(null);
                  setError(null);
                }}
                className="btn-secondary !h-9 !rounded-full !px-4 !text-xs"
              >
                Mint more
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="btn-primary !h-9 !rounded-full !px-5 !text-xs"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5">
            <label htmlFor="shield-amount" className="block text-xs font-medium text-[#0B0E11]">
              Amount to mint &amp; shield (cUSDC)
            </label>
            <div className="mt-1.5 flex gap-2">
              <input
                id="shield-amount"
                type="text"
                inputMode="decimal"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="100"
                disabled={isBusy("shield")}
                className="input-field !h-10 font-mono tabular-nums"
              />
              <button
                type="button"
                onClick={runOneClickShield}
                disabled={isBusy("shield") || isBusy("faucet")}
                className="btn-primary !h-10 shrink-0 !px-5"
              >
                {isBusy("shield") ? "Processing..." : isConnected ? "Mint & Shield" : "Connect to Shield"}
              </button>
            </div>
            <p className="mt-2 text-[11px] text-[#585D65]">
              {faucetInfo?.enabled ? (
                <>
                  Sponsored gas: 1 claim per wallet/day ({faucetInfo.availableClaims ?? 0} claims left) ·{" "}
                  <a
                    href={TBNB_FAUCET_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-0.5 font-medium text-[#0A5C46] hover:underline"
                  >
                    Official faucet <ArrowSquareOut size={10} />
                  </a>
                </>
              ) : (
                <>
                  Need gas on BSC Testnet?{" "}
                  <a
                    href={TBNB_FAUCET_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-0.5 font-medium text-[#0A5C46] underline underline-offset-2"
                  >
                    BNB Testnet Faucet <ArrowSquareOut size={11} />
                  </a>
                </>
              )}
            </p>
          </div>
        )}

        {/* Premium Live Step Progress Card */}
        {progress && (
          <div className="mt-4 rounded-2xl border border-[#0A5C46]/15 bg-[#F7F7F4] p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[#0A5C46]">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#0A5C46]" />
                  {progress.total > 1 ? `Step ${progress.step} of ${progress.total}` : "In progress"}
                  {elapsedSec >= 2 && <span className="tabular-nums text-[#585D65]">· {elapsedSec}s</span>}
                </div>
                <div className="mt-1 text-xs font-medium text-[#0B0E11]">{progress.label}</div>
              </div>
              {lastTx && (
                <a
                  href={txExplorerUrl(lastTx)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-black/[0.08] bg-white px-2.5 py-1 font-mono text-[11px] font-medium text-[#585D65] transition hover:text-[#0B0E11]"
                >
                  {shortenHex(lastTx, 4, 4)} <ArrowSquareOut size={11} />
                </a>
              )}
            </div>
            {progress.total > 1 && (
              <div className="mt-3 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${progress.total}, minmax(0, 1fr))` }}>
                {Array.from({ length: progress.total }, (_, idx) => (
                  <div
                    key={idx}
                    className={`h-1 rounded-full transition-colors duration-300 ${
                      idx < progress.step ? "bg-[#0A5C46]" : "bg-black/[0.08]"
                    }`}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Secondary Info Toast (Enable / Reveal / Gas confirmation) */}
        {infoNotice && !mintedSummary && !progress && (
          <div className="mt-4">
            <StatusNotice
              variant="inset"
              banner={{ kind: "ok", text: infoNotice, tx: lastTx ?? undefined }}
              onDismiss={() => setInfoNotice(null)}
            />
          </div>
        )}

        {error && (
          <div className="mt-4">
            <StatusNotice variant="inset" banner={{ kind: "error", text: error }} onDismiss={() => setError(null)} />
          </div>
        )}
      </div>
    </div>
  );
}
