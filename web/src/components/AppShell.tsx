"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { ArrowSquareOut, Coins, Swatches, Wallet } from "@phosphor-icons/react";
import { CONTRACTS, VERIFICATION_LINKS } from "@/lib/contracts";
import { formatUsdcAtomic, shortenHex } from "@/lib/format";
import { useWalletBalance } from "./BalanceContext";
import { CofferLockup, CofferMark } from "./CofferMark";
import { ShieldModal } from "./ShieldModal";

const NAV_ITEMS = [
  { href: "/", label: "Treasury" },
  { href: "/rfq", label: "RFQ" },
  { href: "/disclosure", label: "Disclosure" },
  { href: "/security", label: "Security" },
  { href: "/docs", label: "Docs" },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);
  const { walletCusdcBalance, shieldOpen, setShieldOpen } = useWalletBalance();

  useEffect(() => {
    setMounted(true);
  }, []);

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#F6F6F3] text-[#0B0E11]">
      {/* Calm, Airy Translucent Liquid Glass Header */}
      <header className="glass-header sticky top-0 z-40 h-[68px]">
        <div className="mx-auto flex h-full max-w-[1200px] items-center justify-between gap-3 px-4 sm:px-6">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A5C46]/30"
          >
            <CofferLockup markSize={25} tone="light" wordmarkClassName="text-[19px]" />
          </Link>

          <nav aria-label="Primary navigation" className="segmented-track hidden lg:inline-flex">
            {NAV_ITEMS.map((item) => {
              const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch
                  className={`segmented-pill ${active ? "segmented-pill-active" : ""}`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setShieldOpen(true)}
              aria-label="Get cUSDC"
              className={
                mounted && walletCusdcBalance !== null
                  ? "inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full border border-black/[0.08] bg-white px-3 text-xs font-medium text-[#0B0E11] shadow-[0_1px_2px_rgba(11,14,17,0.04)] transition hover:border-black/20 hover:bg-[#F7F7F4] active:scale-[0.975]"
                  : "inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-medium text-[#585D65] transition hover:bg-black/[0.045] hover:text-[#0B0E11] active:scale-[0.975]"
              }
            >
              <Coins size={15} weight="bold" className="text-[#0A5C46]" />
              {mounted && walletCusdcBalance !== null ? (
                <>
                  <span className="font-mono font-semibold tabular-nums">
                    ${formatUsdcAtomic(walletCusdcBalance)}
                  </span>
                  <span className="hidden text-[#585D65] sm:inline">cUSDC</span>
                </>
              ) : (
                <>
                  <span className="sm:hidden">cUSDC</span>
                  <span className="hidden sm:inline">Get cUSDC</span>
                </>
              )}
            </button>

            <ConnectButton.Custom>
              {({ account, chain, openAccountModal, openChainModal, openConnectModal }) => {
                const connected = mounted && Boolean(account && chain);
                if (!connected) {
                  return (
                    <button
                      type="button"
                      onClick={openConnectModal}
                      className="btn-primary !h-9 !rounded-full !px-3.5 !py-0 !text-xs sm:!px-4"
                    >
                      <Wallet size={14} weight="bold" />
                      <span className="sm:hidden">Connect</span>
                      <span className="hidden sm:inline">Connect Wallet</span>
                    </button>
                  );
                }

                if (chain?.unsupported) {
                  return (
                    <button
                      type="button"
                      onClick={openChainModal}
                      className="btn-danger-outline !h-9 !rounded-full !px-3.5 !py-0 !text-xs"
                    >
                      Switch to BSC Testnet
                    </button>
                  );
                }

                return (
                  <button
                    type="button"
                    onClick={openAccountModal}
                    className="btn-ink !h-9 !rounded-full !px-3.5 !py-0 font-mono !text-xs"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-[#34D399]" />
                    <span>{account?.displayName}</span>
                  </button>
                );
              }}
            </ConnectButton.Custom>
          </div>
        </div>
      </header>

      {/* Clean Single-Row Mobile Segmented Strip */}
      <div className="glass-mobile-nav px-3 py-2 lg:hidden">
        <nav aria-label="Mobile navigation" className="segmented-track grid w-full grid-cols-5">
          {NAV_ITEMS.map((item) => {
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch
                className={`segmented-pill !px-1 !py-1.5 text-center !text-[11px] ${
                  active ? "segmented-pill-active" : ""
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>

      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-8 sm:px-6 sm:py-12">{children}</main>

      <footer className="border-t border-black/[0.065] bg-white">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-4 px-4 py-6 text-xs text-[#585D65] sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <span className="inline-flex items-center gap-2 font-medium text-[#0B0E11]">
              <CofferMark size={16} tone="light" />
              Coffer
            </span>
            <span className="text-[#848A94]">Immutable · Zero Fees · BNB Smart Chain Testnet</span>
            <a
              href={VERIFICATION_LINKS.bscScanVault}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono text-[11px] hover:text-[#0A5C46]"
            >
              Vault {shortenHex(CONTRACTS.cofferVault, 6, 4)} <ArrowSquareOut size={11} />
            </a>
            <a
              href={VERIFICATION_LINKS.bscScanRfq}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono text-[11px] hover:text-[#0A5C46]"
            >
              RFQ {shortenHex(CONTRACTS.cofferRfq, 6, 4)} <ArrowSquareOut size={11} />
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-[11px]">
            <Link
              href="/brand"
              className={`inline-flex items-center gap-1 font-medium transition hover:text-[#0A5C46] ${
                pathname === "/brand" ? "text-[#0A5C46]" : "text-[#0B0E11]"
              }`}
            >
              <Swatches size={13} weight="bold" />
              Brand
            </Link>
            <Link href="/llms.txt" className="font-mono hover:text-[#0B0E11]">
              llms.txt
            </Link>
            <Link href="/skill.md" className="font-mono hover:text-[#0B0E11]">
              skill.md
            </Link>
            <Link href="/api/mcp" className="font-mono hover:text-[#0B0E11]">
              MCP
            </Link>
          </div>
        </div>
      </footer>

      <ShieldModal open={shieldOpen} onClose={() => setShieldOpen(false)} />
    </div>
  );
}
