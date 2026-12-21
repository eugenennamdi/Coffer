"use client";

import "@rainbow-me/rainbowkit/styles.css";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RainbowKitProvider, connectorsForWallets, lightTheme } from "@rainbow-me/rainbowkit";
import {
  braveWallet,
  injectedWallet,
  metaMaskWallet,
  phantomWallet,
  rabbyWallet,
  walletConnectWallet,
} from "@rainbow-me/rainbowkit/wallets";
import { WagmiProvider, createConfig as createWagmiConfig, fallback, http, useWalletClient } from "wagmi";
import { bscTestnet as viemBscTestnet } from "wagmi/chains";
import { bscTestnet as zamaBscTestnet, memoryStorage } from "@zama-fhe/sdk";
import { createConfig as createZamaConfig } from "@zama-fhe/sdk/viem";
import { web as zamaWebRelayer } from "@zama-fhe/sdk/web";
import { ZamaProvider, useZamaSDK } from "@zama-fhe/react-sdk";
import { createPublicClient, createWalletClient } from "viem";
import { BSC_TESTNET_CHAIN_ID, BSC_TESTNET_RPC_FALLBACKS, BSC_TESTNET_RPC_URL } from "@/lib/contracts";
import { WalletBalanceProvider } from "./BalanceContext";

const bscTestnetChain = {
  ...viemBscTestnet,
  rpcUrls: {
    default: { http: [BSC_TESTNET_RPC_URL] },
  },
};

const rawWalletConnectProjectId = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID?.trim() || "";
const hasValidWalletConnectProjectId = /^[a-f0-9]{32}$/i.test(rawWalletConnectProjectId);

// Avoid WalletConnect Cloud / Reown AppKit 403/400 console noise unless a real 32-hex projectId is provided.
// EIP-6963 browser wallets (MetaMask, Rabby, Brave, Phantom, OKX, Coinbase Extension) work natively via injectedWallet.
const connectors = connectorsForWallets(
  hasValidWalletConnectProjectId
    ? [
        {
          groupName: "Recommended",
          wallets: [injectedWallet, metaMaskWallet, rabbyWallet, walletConnectWallet],
        },
      ]
    : [
        {
          groupName: "Browser Wallets",
          wallets: [injectedWallet, rabbyWallet, braveWallet, phantomWallet],
        },
      ],
  {
    appName: "Coffer — Confidential AI Agent Treasuries",
    projectId: hasValidWalletConnectProjectId ? rawWalletConnectProjectId : "00000000000000000000000000000000",
  },
);

const bscFallbackTransport = fallback(
  Array.from(new Set(BSC_TESTNET_RPC_FALLBACKS)).map((url) =>
    http(url, { batch: true, timeout: 6_000, retryCount: 1, retryDelay: 250 }),
  ),
);

const wagmiConfig = createWagmiConfig({
  chains: [bscTestnetChain],
  connectors,
  transports: {
    [bscTestnetChain.id]: bscFallbackTransport,
  },
  ssr: true,
});

const fallbackPublicClient = createPublicClient({
  chain: bscTestnetChain,
  transport: bscFallbackTransport,
});

const fallbackWalletClient = createWalletClient({
  chain: bscTestnetChain,
  transport: http(BSC_TESTNET_RPC_URL),
});

const cofferZamaChain = {
  ...zamaBscTestnet,
  network: BSC_TESTNET_RPC_URL,
} as const;

const swissRainbowTheme = lightTheme({
  accentColor: "#0A5C46",
  accentColorForeground: "#FFFFFF",
  borderRadius: "medium",
  fontStack: "system",
  overlayBlur: "small",
});

function ZamaPrewarmer() {
  const sdk = useZamaSDK();
  const warmedSdkRef = useRef<unknown>(null);

  useEffect(() => {
    if (typeof window === "undefined" || warmedSdkRef.current === sdk) return;
    warmedSdkRef.current = sdk;

    let cancelled = false;
    const warm = () => {
      if (cancelled) return;
      // Pre-fetch BSC Testnet FHE public keys and initialize decryption WASM while idle
      // so the first encrypt/decrypt click skips cold-start latency.
      void sdk.relayer.fetchFheEncryptionKeyBytes().catch(() => {});
      void sdk.relayer.generateTransportKeyPair().catch(() => {});
    };

    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    if (typeof w.requestIdleCallback === "function") {
      const idleId = w.requestIdleCallback(warm, { timeout: 1500 });
      return () => {
        cancelled = true;
        w.cancelIdleCallback?.(idleId);
      };
    }

    const timerId = window.setTimeout(warm, 700);
    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [sdk]);

  return null;
}

function ZamaWagmiBridge({ children }: { children: ReactNode }) {
  const { data: walletClient } = useWalletClient({ chainId: BSC_TESTNET_CHAIN_ID });
  const walletAddress = walletClient?.account?.address ?? "";
  const walletClientRef = useRef(walletClient);
  walletClientRef.current = walletClient;

  // Recreate ZamaSDK ONLY when the connected account actually changes so the
  // encrypt Web Worker, FHE key cache, and KMS permits stay warm across actions.
  const zamaConfig = useMemo(() => {
    const activeWalletClient = walletAddress ? walletClientRef.current : undefined;
    return createZamaConfig({
      chains: [cofferZamaChain],
      publicClient: fallbackPublicClient,
      walletClient: activeWalletClient ?? fallbackWalletClient,
      relayers: {
        [cofferZamaChain.id]: zamaWebRelayer({
          offloadEncrypt: "auto",
          batchRpcCalls: true,
        }),
      },
      ...(typeof window === "undefined" ? { storage: memoryStorage } : {}),
    });
  }, [walletAddress]);

  return (
    <ZamaProvider config={zamaConfig}>
      <ZamaPrewarmer />
      <WalletBalanceProvider>{children}</WalletBalanceProvider>
    </ZamaProvider>
  );
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 10_000,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <RainbowKitProvider theme={swissRainbowTheme} modalSize="compact" initialChain={bscTestnetChain}>
          <ZamaWagmiBridge>{children}</ZamaWagmiBridge>
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
