"use client";

import { useEffect, useState } from "react";
import { useAccount, useSwitchChain } from "wagmi";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { ArrowsLeftRight, ShieldCheck, Wallet } from "@phosphor-icons/react";
import { BSC_TESTNET_CHAIN_ID } from "@/lib/contracts";

interface WalletReadinessBarProps {
  hint?: string;
}

export function WalletReadinessBar({ hint }: WalletReadinessBarProps) {
  const { isConnected, chainId } = useAccount();
  const { openConnectModal } = useConnectModal();
  const { switchChainAsync, isPending } = useSwitchChain();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Render consistent disconnected readiness bar on SSR and until mounted, then adapt
  const showDisconnected = !mounted || !isConnected;
  const showWrongChain = mounted && isConnected && chainId !== BSC_TESTNET_CHAIN_ID;

  if (!showDisconnected && !showWrongChain) {
    return null;
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-black/[0.08] bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-2.5 text-xs leading-relaxed text-[#111111] sm:items-center">
        <ShieldCheck size={16} weight="bold" className="mt-0.5 shrink-0 text-[#1D5E8C] sm:mt-0" />
        <span>
          {showWrongChain
            ? "Connected wallet is on another network. Switch to BNB Smart Chain Testnet (chain 97) to encrypt or decrypt FHE ciphertexts."
            : hint ||
              "Connect any EVM wallet on BSC Testnet (97) to encrypt transactions, mint free cUSDC, or test live KMS ACL denial."}
        </span>
      </div>

      {showWrongChain ? (
        <button
          type="button"
          disabled={isPending}
          onClick={() => void switchChainAsync({ chainId: BSC_TESTNET_CHAIN_ID })}
          className="btn-primary !h-8 shrink-0 !px-3 !text-xs"
        >
          <ArrowsLeftRight size={14} weight="bold" />
          {isPending ? "Switching..." : "Switch to BSC Testnet"}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => openConnectModal?.()}
          className="btn-primary !h-8 shrink-0 !px-3 !text-xs"
        >
          <Wallet size={14} weight="bold" />
          Connect Wallet
        </button>
      )}
    </div>
  );
}
