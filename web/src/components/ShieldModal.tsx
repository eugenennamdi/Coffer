"use client";

import { useState } from "react";
import { useAccount, usePublicClient, useReadContract, useSwitchChain, useWriteContract } from "wagmi";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import {
  ArrowSquareOut,
  CheckCircle,
  Coins,
  Eye,
  LockKey,
  ShieldCheck,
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
  decodeDecryptedBigInt,
  formatErrorMessage,
  formatUsdcAtomic,
  isZeroHandle,
  parseUsdcAtomic,
  shortenHex,
} from "@/lib/format";
import { wrapWriteContract } from "@/lib/wallet";

interface ShieldModalProps {
  open: boolean;
  onClose: () => void;
}

export function ShieldModal({ open, onClose }: ShieldModalProps) {
  const { address, chainId, isConnected, connector } = useAccount();
  const { openConnectModal } = useConnectModal();
  const { switchChainAsync } = useSwitchChain();
  const publicClient = usePublicClient({ chainId: BSC_TESTNET_CHAIN_ID });
  const { writeContractAsync: rawWriteContractAsync } = useWriteContract();
  const writeContractAsync = wrapWriteContract(connector, rawWriteContractAsync);
  const sdk = useZamaSDK();

  const [amountInput, setAmountInput] = useState("100");
  const [busyStep, setBusyStep] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [lastTx, setLastTx] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [decryptedCusdc, setDecryptedCusdc] = useState<bigint | null>(null);

  const { data: usdcBalance, refetch: refetchUsdc } = useReadContract({
    address: CONTRACTS.usdcMock,
    abi: USDC_MOCK_ABI,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    chainId: BSC_TESTNET_CHAIN_ID,
    query: { enabled: Boolean(open && address) },
  });

  const { data: cusdcHandle, refetch: refetchCusdc } = useReadContract({
    address: CONTRACTS.cusdcMock,
    abi: CUSDC_MOCK_ABI,
    functionName: "confidentialBalanceOf",
    args: address ? [address] : undefined,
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

  if (!open) return null;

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

  async function runOneClickShield() {
    setError(null);
    setStatusMessage(null);
    setLastTx(null);
    try {
      if (!(await ensureBscTestnet())) return;
      const atomic = parseUsdcAtomic(amountInput);
      if (atomic <= 0n) throw new Error("Enter an amount greater than 0.");

      setBusyStep("mint");
      setStatusMessage(`1/4 Minting ${formatUsdcAtomic(atomic)} test USDC...`);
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

      setBusyStep("approve");
      setStatusMessage("2/4 Approving private cUSDC wrap...");
      const appHash = await writeContractAsync({
        chainId: BSC_TESTNET_CHAIN_ID,
        address: CONTRACTS.usdcMock,
        abi: USDC_MOCK_ABI,
        functionName: "approve",
        args: [CONTRACTS.cusdcMock, atomic],
        gasPrice: BSC_TESTNET_GAS_PRICE,
      });
      setLastTx(appHash);
      await publicClient!.waitForTransactionReceipt({ hash: appHash });

      setBusyStep("wrap");
      setStatusMessage(`3/4 Shielding ${formatUsdcAtomic(atomic)} USDC into private cUSDC...`);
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

      if (!vaultOperatorEnabled) {
        setBusyStep("operator");
        setStatusMessage("4/4 Enabling Coffer vault deposits...");
        const opHash = await writeContractAsync({
          chainId: BSC_TESTNET_CHAIN_ID,
          address: CONTRACTS.cusdcMock,
          abi: CUSDC_MOCK_ABI,
          functionName: "setOperator",
          args: [CONTRACTS.cofferVault, MAX_UINT48],
          gasPrice: BSC_TESTNET_GAS_PRICE,
        });
        setLastTx(opHash);
        await publicClient!.waitForTransactionReceipt({ hash: opHash });
      }

      await Promise.all([refetchUsdc(), refetchCusdc(), refetchOperator()]);
      setDecryptedCusdc(null);
      setStatusMessage(`Shielded ${formatUsdcAtomic(atomic)} private cUSDC. Ready to deposit into any Coffer vault.`);
    } catch (err) {
      setError(formatErrorMessage(err));
    } finally {
      setBusyStep(null);
    }
  }

  async function runEnableOperatorOnly() {
    setError(null);
    setStatusMessage(null);
    try {
      if (!(await ensureBscTestnet())) return;
      setBusyStep("operator");
      setStatusMessage("Enabling Coffer vault deposits...");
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
      await refetchOperator();
      setStatusMessage("CofferVault operator enabled for confidential deposits.");
    } catch (err) {
      setError(formatErrorMessage(err));
    } finally {
      setBusyStep(null);
    }
  }

  async function runDecryptCusdcBalance() {
    setError(null);
    try {
      if (!(await ensureBscTestnet())) return;
      if (!cusdcHandle || isZeroHandle(cusdcHandle)) {
        setDecryptedCusdc(0n);
        return;
      }
      setBusyStep("decrypt");
      setStatusMessage("Requesting EIP-712 user decryption from Zama KMS relayer...");
      const res = await sdk.decryption.decryptValues([
        { encryptedValue: cusdcHandle, contractAddress: CONTRACTS.cusdcMock },
      ]);
      setDecryptedCusdc(decodeDecryptedBigInt(res[cusdcHandle]));
      setStatusMessage("Decrypted wallet cUSDC balance locally via Zama KMS permit.");
    } catch (err) {
      setError(formatErrorMessage(err));
    } finally {
      setBusyStep(null);
    }
  }

  return (
    <div
      className="glass-scrim fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shield-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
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
              Mint free testnet USDC, wrap it 1:1 into encrypted cUSDC, and enable Coffer deposits in one flow.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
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
                onClick={runDecryptCusdcBalance}
                disabled={busyStep !== null}
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-black/10 bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#0B0E11] transition hover:bg-black/[0.04] disabled:opacity-40"
              >
                <Eye size={12} />
                Reveal
              </button>
            </div>
            <div className="mt-1.5 font-mono text-lg font-semibold tabular-nums text-[#0B0E11]">
              {decryptedCusdc !== null
                ? `$${formatUsdcAtomic(decryptedCusdc)}`
                : cusdcHandle && !isZeroHandle(cusdcHandle)
                  ? shortenHex(cusdcHandle, 6, 4)
                  : "$0.00"}
            </div>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between rounded-xl border border-black/[0.07] bg-[#F7F7F4] px-3.5 py-2.5 text-xs">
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
              disabled={busyStep !== null}
              className="btn-secondary !h-8 !rounded-full !px-3.5 !py-0 !text-xs"
            >
              Enable
            </button>
          )}
        </div>

        <div className="mt-4">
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
              className="input-field !h-10 font-mono tabular-nums"
            />
            <button
              type="button"
              onClick={runOneClickShield}
              disabled={busyStep !== null}
              className="btn-primary !h-10 shrink-0"
            >
              <ShieldCheck size={16} weight="bold" />
              {busyStep ? "Processing..." : isConnected ? "Mint & Shield" : "Connect to Shield"}
            </button>
          </div>
          <p className="mt-1.5 text-[11px] text-[#585D65]">
            Need gas on BSC Testnet (chain 97)?{" "}
            <a
              href={TBNB_FAUCET_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-0.5 font-medium text-[#0A5C46] underline underline-offset-2"
            >
              BNB Testnet Faucet <ArrowSquareOut size={11} />
            </a>
          </p>
        </div>

        {statusMessage && (
          <div className="mt-4 rounded-xl border border-[#0A5C46]/20 bg-[#E8F4EF]/80 px-3.5 py-2.5 text-xs text-[#0A5C46]">
            <div>{statusMessage}</div>
            {lastTx && (
              <a
                href={txExplorerUrl(lastTx)}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-flex items-center gap-1 font-mono text-[11px] underline underline-offset-2"
              >
                Tx {shortenHex(lastTx, 8, 6)} <ArrowSquareOut size={11} />
              </a>
            )}
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl border border-[#A3272B]/20 bg-[#FDEEEF] px-3.5 py-2.5 text-xs text-[#A3272B]">
            {error}
          </div>
        )}
      </div>
    </div>
  );
}
