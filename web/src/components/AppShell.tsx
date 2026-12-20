"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { ArrowSquareOut, Coins, Question, Swatches, Wallet } from "@phosphor-icons/react";
import { CONTRACTS, VERIFICATION_LINKS } from "@/lib/contracts";
import { shortenHex } from "@/lib/format";
import { CofferLockup, CofferMark } from "./CofferMark";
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
    <div className="flex min-h-[100dvh] flex-col bg-[#F3F3F0] text-[#0C0E12]">
      {/* Functional Apple Liquid Glass Sticky Navigation Chrome */}
      <header className="glass-header sticky top-0 z-40 h-16">
        <div className="mx-auto flex h-full max-w-[1360px] items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-4 xl:gap-6">
            <Link
              href="/"
              className="group flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-lg py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C4A3E]/30"
            >
              <CofferLockup markSize={24} tone="light" wordmarkClassName="text-[18px]" />
              <span className="hidden items-center gap-1.5 rounded-full border border-[#0C4A3E]/15 bg-[#EBF3F0]/90 px-2.5 py-0.5 font-mono text-[10px] font-medium tracking-[0.04em] text-[#0C4A3E] xl:inline-flex">
                <span className="h-1.5 w-1.5 rounded-full bg-[#0C4A3E]" />
                BSC 97 · FHEVM
              </span>
            </Link>

            <nav aria-label="Primary navigation" className="segmented-track hidden lg:inline-flex">
              {NAV_ITEMS.map((item) => {
                const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`segmented-pill ${active ? "segmented-pill-active" : ""}`}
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
              className="btn-secondary hidden !h-8 !rounded-full !px-3 !py-0 !text-xs xl:inline-flex"
            >
              <Question size={14} weight="bold" />
              <span>How it works</span>
            </button>

            <button
              type="button"
              onClick={() => setShieldOpen(true)}
              aria-label="Shield cUSDC"
              className="btn-secondary !h-8 !rounded-full !px-2.5 !py-0 !text-xs sm:!px-3.5"
            >
              <Coins size={14} weight="bold" className="text-[#0C4A3E]" />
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
                      className="btn-primary !h-8 !rounded-full !px-3 !py-0 !text-xs sm:!px-4"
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
                      className="btn-danger-outline !h-8 !rounded-full !px-3 !py-0 !text-xs"
                    >
                      Switch to BSC 97
                    </button>
                  );
                }

                return (
                  <button
                    type="button"
                    onClick={openAccountModal}
                    className="btn-primary !h-8 !rounded-full !px-3 !py-0 font-mono !text-xs sm:!px-3.5"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-[#3EC498]" />
                    <span>{account?.displayName}</span>
                  </button>
                );
              }}
            </ConnectButton.Custom>
          </div>
        </div>
      </header>

      {/* Compact single-row translucent mobile & tablet tab strip — fits 390px cleanly without clipping */}
      <div className="glass-mobile-nav px-3 py-2 lg:hidden">
        <nav aria-label="Mobile navigation" className="segmented-track grid w-full grid-cols-5">
          {NAV_ITEMS.map((item) => {
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`segmented-pill !px-1 !py-1.5 text-center !text-[11px] ${
                  active ? "segmented-pill-active" : ""
                }`}
              >
                {item.shortLabel}
              </Link>
            );
          })}
        </nav>
      </div>

      <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-6 sm:py-8">{children}</main>

      <footer className="border-t border-black/[0.075] bg-white">
        <div className="mx-auto flex max-w-[1360px] flex-col gap-3 px-4 py-5 text-xs text-[#5A5E66] sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="inline-flex items-center gap-2 font-medium text-[#0C0E12]">
              <CofferMark size={16} tone="light" />
              <span>Coffer Protocol</span>
              <span className="font-normal text-[#5A5E66]">— Sealed capital. Controlled disclosure.</span>
            </span>
            <a
              href={VERIFICATION_LINKS.bscScanVault}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono text-[11px] hover:text-[#0C4A3E]"
            >
              Vault {shortenHex(CONTRACTS.cofferVault, 6, 4)} <ArrowSquareOut size={11} />
            </a>
            <a
              href={VERIFICATION_LINKS.bscScanRfq}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono text-[11px] hover:text-[#0C4A3E]"
            >
              RFQ {shortenHex(CONTRACTS.cofferRfq, 6, 4)} <ArrowSquareOut size={11} />
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-4 font-mono text-[11px]">
            <Link
              href="/brand"
              className={`inline-flex items-center gap-1 font-sans font-medium transition hover:text-[#0C4A3E] ${
                pathname === "/brand" ? "text-[#0C4A3E]" : "text-[#0C0E12]"
              }`}
            >
              <Swatches size={13} weight="bold" />
              Brand Kit
            </Link>
            <Link href="/llms.txt" className="hover:text-[#0C0E12]">
              /llms.txt
            </Link>
            <Link href="/skill.md" className="hover:text-[#0C0E12]">
              /skill.md
            </Link>
            <Link href="/openapi.json" className="hover:text-[#0C0E12]">
              /openapi.json
            </Link>
            <Link href="/api/mcp" className="hover:text-[#0C0E12]">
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
