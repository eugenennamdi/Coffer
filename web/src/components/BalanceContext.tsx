"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useAccount, useReadContract, useSwitchChain } from "wagmi";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import { CUSDC_MOCK_ABI } from "@/lib/abis";
import { BSC_TESTNET_CHAIN_ID, CONTRACTS } from "@/lib/contracts";
import { decodeDecryptedBigInt, isZeroHandle } from "@/lib/format";
import { withAutoReauth } from "@/lib/wallet";

interface WalletBalanceContextValue {
  cusdcHandle: `0x${string}` | undefined;
  hasNonZeroCusdc: boolean;
  walletCusdcBalance: bigint | null;
  hasCusdcPermit: boolean;
  revealingWallet: boolean;
  shieldOpen: boolean;
  setShieldOpen: (open: boolean) => void;
  openShieldModal: () => void;
  revealWalletBalance: () => Promise<bigint | null>;
  hideWalletBalance: () => void;
  refreshWalletBalanceAfterTx: (options?: { mintedAtomic?: bigint; hadZeroBeforeMint?: boolean }) => Promise<void>;
}

const WalletBalanceContext = createContext<WalletBalanceContextValue | null>(null);

export function WalletBalanceProvider({ children }: { children: ReactNode }) {
  const { address, chainId, isConnected, connector } = useAccount();
  const { openConnectModal } = useConnectModal();
  const { switchChainAsync } = useSwitchChain();
  const sdk = useZamaSDK();

  const [shieldOpen, setShieldOpen] = useState(false);
  const [walletCusdcBalance, setWalletCusdcBalance] = useState<bigint | null>(null);
  const [hasCusdcPermit, setHasCusdcPermit] = useState(false);
  const [revealingWallet, setRevealingWallet] = useState(false);

  const { data: cusdcHandle, refetch: refetchCusdcHandle } = useReadContract({
    address: CONTRACTS.cusdcMock,
    abi: CUSDC_MOCK_ABI,
    functionName: "confidentialBalanceOf",
    args: address ? [address] : undefined,
    chainId: BSC_TESTNET_CHAIN_ID,
    query: { enabled: Boolean(address) },
  });

  const hasNonZeroCusdc = Boolean(cusdcHandle && !isZeroHandle(cusdcHandle));

  useEffect(() => {
    setWalletCusdcBalance(null);
    setHasCusdcPermit(false);
  }, [address]);

  const decryptHandle = useCallback(
    async (handle: `0x${string}`): Promise<bigint> => {
      if (isZeroHandle(handle)) return 0n;
      const res = await withAutoReauth(connector, () =>
        sdk.decryption.decryptValues([{ encryptedValue: handle, contractAddress: CONTRACTS.cusdcMock }]),
      );
      return decodeDecryptedBigInt(res[handle]);
    },
    [connector, sdk],
  );

  const revealWalletBalance = useCallback(async (): Promise<bigint | null> => {
    if (!isConnected || !address) {
      openConnectModal?.();
      return null;
    }
    if (chainId !== BSC_TESTNET_CHAIN_ID) {
      await switchChainAsync({ chainId: BSC_TESTNET_CHAIN_ID });
    }
    setRevealingWallet(true);
    try {
      const latest = (await refetchCusdcHandle()).data ?? cusdcHandle;
      if (!latest || isZeroHandle(latest)) {
        setWalletCusdcBalance(0n);
        return 0n;
      }
      const clear = await decryptHandle(latest);
      setWalletCusdcBalance(clear);
      setHasCusdcPermit(true);
      return clear;
    } finally {
      setRevealingWallet(false);
    }
  }, [address, chainId, cusdcHandle, decryptHandle, isConnected, openConnectModal, refetchCusdcHandle, switchChainAsync]);

  const hideWalletBalance = useCallback(() => {
    setWalletCusdcBalance(null);
  }, []);

  const refreshWalletBalanceAfterTx = useCallback(
    async (options?: { mintedAtomic?: bigint; hadZeroBeforeMint?: boolean }) => {
      const refetched = await refetchCusdcHandle().catch(() => null);
      const nextHandle = refetched?.data;

      if (nextHandle && isZeroHandle(nextHandle)) {
        setWalletCusdcBalance(0n);
        return;
      }

      // If the user already granted a cUSDC decryption permit in this session and currently
      // has their balance visible, silently re-decrypt the new on-chain handle (retry once
      // to let the coprocessor settle).
      if (hasCusdcPermit && walletCusdcBalance !== null && nextHandle && !isZeroHandle(nextHandle)) {
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            if (attempt > 0) await new Promise((r) => setTimeout(r, 2000));
            const clear = await decryptHandle(nextHandle);
            setWalletCusdcBalance(clear);
            return;
          } catch {
            // fall through to retry / clear
          }
        }
        setWalletCusdcBalance(null);
        return;
      }

      // Fresh wallet minted from exact 0 -> show exact minted balance immediately without forcing a signature.
      if (options?.hadZeroBeforeMint && options.mintedAtomic !== undefined) {
        setWalletCusdcBalance(options.mintedAtomic);
        return;
      }

      // Without a cached permit, never leave a stale balance displayed after a transfer/mint.
      setWalletCusdcBalance(null);
    },
    [decryptHandle, hasCusdcPermit, refetchCusdcHandle, walletCusdcBalance],
  );

  return (
    <WalletBalanceContext.Provider
      value={{
        cusdcHandle,
        hasNonZeroCusdc,
        walletCusdcBalance,
        hasCusdcPermit,
        revealingWallet,
        shieldOpen,
        setShieldOpen,
        openShieldModal: () => setShieldOpen(true),
        revealWalletBalance,
        hideWalletBalance,
        refreshWalletBalanceAfterTx,
      }}
    >
      {children}
    </WalletBalanceContext.Provider>
  );
}

export function useWalletBalance(): WalletBalanceContextValue {
  const ctx = useContext(WalletBalanceContext);
  if (!ctx) {
    throw new Error("useWalletBalance must be used within WalletBalanceProvider");
  }
  return ctx;
}
