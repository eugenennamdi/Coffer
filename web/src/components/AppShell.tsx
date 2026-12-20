"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { ArrowSquareOut, Coins, Question, ShieldCheck, Vault, Wallet } from "@phosphor-icons/react";
import { CONTRACTS, VERIFICATION_LINKS } from "@/lib/contracts";
import { shortenHex } from "@/lib/format";
import { ShieldModal } from "./ShieldModal";
import { HowItWorksModal } from "./HowItWorksModal";

const NAV_ITEMS = [
  { href: "/", label: "Vault & Firewall", shortLabel: "Vault" },
  { href: "/rfq", label: "Sealed RFQ", shortLabel: "RFQ" },
  { href: "/disclosure", label: "Disclosure", shortLabel: "Disclosure" },
  { href: "/docs", label: "Docs", shortLabel: "Docs" },
  { href: "/security", label: "Security", shortLabel: "Security" },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);
  const [shieldOpen, setShieldOpen] = useState(false);
  const [howOpen, setHowOpen] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#F5F5F5] text-[#111111]">
      <header className="sticky top-0 z-40 h-16 border-b border-black/[0.07] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-full max-w-[1360px] items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-4 xl:gap-6">
            <Link href="/" className="flex shrink-0 items-center gap-2 whitespace-nowrap">
              <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#111111] text-white">
                <Vault size={15} weight="bold" />
              </span>
              <span className="text-sm font-semibold tracking-tight text-[#111111]">Coffer</span>
              <span className="hidden rounded border border-black/[0.08] bg-[#F5F5F5] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#6B6B70] xl:inline">
                BSC 97 · FHEVM
              </span>
            </Link>

            <nav aria-label="Primary navigation" className="hidden items-center gap-1 lg:flex">
              {NAV_ITEMS.map((item) => {
                const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition ${
                      active
                        ? "bg-[#111111] text-white"
                        : "text-[#6B6B70] hover:bg-black/[0.04] hover:text-[#111111]"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setHowOpen(true)}
              aria-label="How it works"
              className="btn-secondary hidden !h-8 !px-2.5 !py-0 !text-xs xl:inline-flex"
            >
              <Question size={14} weight="bold" />
              <span>How it works</span>
            </button>

            <button
              type="button"
              onClick={() => setShieldOpen(true)}
              aria-label="Shield cUSDC"
              className="btn-secondary !h-8 !px-2.5 !py-0 !text-xs sm:!px-3"
            >
              <Coins size={14} weight="bold" />
              <span className="sm:hidden">Shield</span>
              <span className="hidden sm:inline">Shield cUSDC</span>
            </button>

            <ConnectButton.Custom>
              {({ account, chain, openAccountModal, openChainModal, openConnectModal }) => {
                const connected = mounted && Boolean(account && chain);
                if (!connected) {
                  return (
                    <button
                      type="button"
                      onClick={openConnectModal}
                      className="btn-primary !h-8 !px-2.5 !py-0 !text-xs sm:!px-3.5"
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
                      className="btn-danger-outline !h-8 !px-2.5 !py-0 !text-xs"
                    >
                      Switch to BSC 97
                    </button>
                  );
                }

                return (
                  <button
                    type="button"
                    onClick={openAccountModal}
                    className="btn-primary !h-8 !px-2.5 !py-0 font-mono !text-xs sm:!px-3"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-[#7BE087]" />
                    <span>{account?.displayName}</span>
                  </button>
                );
              }}
            </ConnectButton.Custom>
          </div>
        </div>
      </header>

      {/* Compact single-row mobile & tablet tab strip — fits 390px cleanly without clipping */}
      <div className="border-b border-black/[0.07] bg-white px-3 py-2 lg:hidden">
        <nav aria-label="Mobile navigation" className="grid grid-cols-5 gap-1">
          {NAV_ITEMS.map((item) => {
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`whitespace-nowrap rounded-md px-1.5 py-1.5 text-center text-xs font-medium transition ${
                  active ? "bg-[#111111] text-white" : "text-[#6B6B70] hover:bg-black/[0.04]"
                }`}
              >
                {item.shortLabel}
              </Link>
            );
          })}
        </nav>
      </div>

      <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-6 sm:py-8">{children}</main>

      <footer className="border-t border-black/[0.07] bg-white">
        <div className="mx-auto flex max-w-[1360px] flex-col gap-3 px-4 py-5 text-xs text-[#6B6B70] sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#111111]">
              <ShieldCheck size={14} weight="bold" />
              Coffer Protocol — Ownerless, Immutable, 0% Fee
            </span>
            <a
              href={VERIFICATION_LINKS.bscScanVault}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono hover:text-[#111111]"
            >
              Vault {shortenHex(CONTRACTS.cofferVault, 6, 4)} <ArrowSquareOut size={11} />
            </a>
            <a
              href={VERIFICATION_LINKS.bscScanRfq}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono hover:text-[#111111]"
            >
              RFQ {shortenHex(CONTRACTS.cofferRfq, 6, 4)} <ArrowSquareOut size={11} />
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-4 font-mono text-[11px]">
            <Link href="/llms.txt" className="hover:text-[#111111]">
              /llms.txt
            </Link>
            <Link href="/skill.md" className="hover:text-[#111111]">
              /skill.md
            </Link>
            <Link href="/openapi.json" className="hover:text-[#111111]">
              /openapi.json
            </Link>
            <Link href="/api/mcp" className="hover:text-[#111111]">
              /api/mcp
            </Link>
          </div>
        </div>
      </footer>

      <ShieldModal open={shieldOpen} onClose={() => setShieldOpen(false)} />
      <HowItWorksModal open={howOpen} onClose={() => setHowOpen(false)} />
    </div>
  );
}
