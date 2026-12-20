"use client";

import { useState } from "react";
import { Check, Copy, DownloadSimple, Eye, LockKey, ShieldCheck } from "@phosphor-icons/react";
import { CofferAppIcon, CofferLockup, CofferMark } from "./CofferMark";

interface Swatch {
  name: string;
  role: string;
  hex: string;
  token: string;
  darkText?: boolean;
  border?: boolean;
}

const CORE_PALETTE: Swatch[] = [
  {
    name: "Vault Obsidian",
    role: "Primary ink, structural controls, dark hardware chrome",
    hex: "#0C0E12",
    token: "--color-ink",
  },
  {
    name: "Reserve Pine",
    role: "Signature sovereign accent, encrypted core, KMS solvency seal",
    hex: "#0C4A3E",
    token: "--color-brand",
  },
  {
    name: "Architectural Alabaster",
    role: "Primary canvas ground — warm mineral neutral with zero glare",
    hex: "#F3F3F0",
    token: "--color-ground",
    darkText: true,
    border: true,
  },
  {
    name: "Machined Porcelain",
    role: "Elevated solid data cards & liquid glass base",
    hex: "#FFFFFF",
    token: "--color-surface",
    darkText: true,
    border: true,
  },
  {
    name: "Optical Sapphire",
    role: "FHE ciphertext handles, zero-revert proofs, KMS ACL verification",
    hex: "#1A4E8A",
    token: "--color-cipher",
  },
  {
    name: "Venetian Crimson",
    role: "Adversarial firewall blocks, prompt-injection zeroed spends, ACL denial",
    hex: "#9E2A2B",
    token: "--color-danger",
  },
];

const GLASS_LAYERS = [
  {
    name: "Floating Header & Navigation Chrome",
    usage: "Applied ONLY to elevated translucent chrome over scrolling content",
    spec: "rgba(255,255,255,0.74) · blur(24px) saturate(185%) · inset 0 1px 0 rgba(255,255,255,0.92)",
    rule: "Solid #FFFFFF fallback under prefers-reduced-transparency.",
  },
  {
    name: "Recessed Pill Track & Elevated Glass Capsule",
    usage: "Active navigation tab & Deposit/Withdraw segmented controls",
    spec: "Track: rgba(12,14,18,0.045) inset · Capsule: #FFFFFF + specular top rim",
    rule: "Immediate spatial depth without harsh flat black rectangles.",
  },
  {
    name: "Machined Porcelain Cards (Zero Blur)",
    usage: "All financial metrics, ciphertext handles, and policy forms",
    spec: "Solid #FFFFFF · 16px outer / 10px nested concentric radii · 1px hairline",
    rule: "Never blur scrolling data cards — keeps 60fps and AAA numerical contrast.",
  },
];

export function BrandKitShowcase({ hasBrandBoard }: { hasBrandBoard: boolean }) {
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const [glassTab, setGlassTab] = useState<"vault" | "rfq" | "disclosure">("vault");

  function copyValue(val: string) {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(val);
    }
    setCopiedHex(val);
    setTimeout(() => setCopiedHex((curr) => (curr === val ? null : curr)), 1600);
  }

  return (
    <div className="space-y-8">
      {/* Hero Brand Statement */}
      <section className="flex flex-col gap-5 border-b border-black/[0.08] pb-7 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <div className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-[#0C4A3E]">
            Brand Architecture · Identity System v1.0
          </div>
          <h1 className="mt-2 text-4xl font-semibold tracking-[-0.04em] text-[#0C0E12] sm:text-5xl">
            Sealed capital. Controlled disclosure.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#5A5E66]">
            Coffer&apos;s visual language fuses Swiss private-bank custody, recessed architectural coffers, and
            functional Apple Liquid Glass — engineered to communicate quiet sovereign control with disciplined
            architectural restraint.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a href="/brand/coffer-mark.svg" download className="btn-secondary !h-9 !text-xs">
            <DownloadSimple size={14} weight="bold" /> Mark SVG
          </a>
          <a href="/brand/coffer-mark-dark.svg" download className="btn-secondary !h-9 !text-xs">
            <DownloadSimple size={14} weight="bold" /> Dark SVG
          </a>
          <a href="/brand/coffer-lockup.svg" download className="btn-primary !h-9 !text-xs">
            <DownloadSimple size={14} weight="bold" /> Lockup SVG
          </a>
        </div>
      </section>

      {/* Studio 3x3 Brand Identity Board (Generated via Nano Banana) */}
      {hasBrandBoard && (
        <section className="card-arch overflow-hidden p-4 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#0C4A3E]">
                00 · Master Brand Board
              </div>
              <h2 className="mt-0.5 text-base font-semibold tracking-[-0.02em] text-[#0C0E12]">
                Coffer 3×3 Visual System Overview
              </h2>
            </div>
            <a href="/brand/coffer-brand-kit.png" download className="btn-secondary !h-8 !text-xs">
              <DownloadSimple size={13} weight="bold" /> Download PNG
            </a>
          </div>
          <div className="overflow-hidden rounded-xl border border-black/[0.07] bg-[#F3F3F0]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/coffer-brand-kit.png"
              alt="Coffer 3x3 Brand Identity System Board"
              className="h-auto w-full object-cover"
            />
          </div>
        </section>
      )}

      {/* 01 · Mark Construction & Etymology */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="card-arch flex flex-col overflow-hidden lg:col-span-7">
          <div className="border-b border-black/[0.07] px-6 py-4">
            <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#0C4A3E]">
              01 · Primary Symbol — The Concentric Coffer Seal
            </div>
            <h2 className="mt-0.5 text-base font-semibold tracking-[-0.02em] text-[#0C0E12]">
              Mathematical Construction on 8×8 Swiss Grid
            </h2>
          </div>

          <div className="grid flex-1 grid-cols-1 sm:grid-cols-2">
            {/* Blueprint Construction Grid */}
            <div className="relative flex min-h-[17rem] flex-col items-center justify-center border-b border-black/[0.06] bg-[#F3F3F0] p-6 sm:border-r sm:border-b-0">
              <div
                className="pointer-events-none absolute inset-0 opacity-50"
                style={{
                  backgroundImage:
                    "linear-gradient(to right, rgba(12,14,18,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(12,14,18,0.05) 1px, transparent 1px)",
                  backgroundSize: "16px 16px",
                }}
              />
              <CofferMark size={144} tone="light" showGrid />
              <div className="mt-3 font-mono text-[10px] uppercase tracking-[0.12em] text-[#5A5E66]">
                48×48 Monolith · 7px Moat · 16px Aperture
              </div>
            </div>

            {/* Dark Obsidian & Reserve Pine Lockup Pair */}
            <div className="grid grid-rows-2">
              <div className="flex flex-col items-center justify-center bg-[#0C0E12] p-5">
                <CofferLockup markSize={34} tone="dark" wordmarkClassName="text-[28px]" />
                <span className="mt-2 font-mono text-[10px] uppercase tracking-[0.12em] text-white/45">
                  Obsidian Surface
                </span>
              </div>
              <div className="flex flex-col items-center justify-center bg-[#0C4A3E] p-5">
                <CofferLockup markSize={34} tone="pine" wordmarkClassName="text-[28px]" />
                <span className="mt-2 font-mono text-[10px] uppercase tracking-[0.12em] text-white/60">
                  Sovereign Reserve Pine
                </span>
              </div>
            </div>
          </div>

          {/* Optical Scale Stress Test */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-black/[0.07] bg-[#F8F8F6] px-6 py-4">
            <div className="text-xs font-medium text-[#5A5E66]">Optical Legibility Test</div>
            <div className="flex items-center gap-3">
              {[16, 24, 32, 48].map((sz) => (
                <div key={sz} className="flex flex-col items-center gap-1">
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-black/[0.07] bg-white">
                    <CofferMark size={sz} tone="light" />
                  </div>
                  <span className="font-mono text-[10px] text-[#7C8089]">{sz}px</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Conceptual Pillars & Hardware App Icons */}
        <div className="card-arch flex flex-col justify-between p-6 lg:col-span-5">
          <div>
            <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#0C4A3E]">
              02 · Architectural Rationale
            </div>
            <h2 className="mt-0.5 text-base font-semibold tracking-[-0.02em] text-[#0C0E12]">
              Every Millimeter Encodes the Protocol
            </h2>

            <div className="mt-4 space-y-3 text-xs leading-relaxed text-[#5A5E66]">
              <div className="card-subtle p-3.5">
                <div className="font-semibold text-[#0C0E12]">Outer C-Chamber — Blind Policy Firewall</div>
                <p className="mt-1">
                  A 10-unit continuous concentric shell with strictly matched outer (13u) and inner (4u) curvature.
                  Inspired by Roman architectural coffers and Swiss bullion vaults.
                </p>
              </div>
              <div className="card-subtle p-3.5">
                <div className="font-semibold text-[#0C0E12]">Suspended Reserve Core — Encrypted euint64</div>
                <p className="mt-1">
                  The 14×14 Reserve Pine monolith never touches the perimeter, separated by an exact 7-unit protective
                  moat representing zero-knowledge FHEVM isolation.
                </p>
              </div>
              <div className="card-subtle p-3.5">
                <div className="font-semibold text-[#0C0E12]">16-Unit Right Aperture — Selective 1-Bit Disclosure</div>
                <p className="mt-1">
                  Exactly one-third of the vault height opens on the right meridian — forming an unmistakable{" "}
                  <strong className="text-[#0C0E12]">C</strong> while expressing KMS 1-bit solvency and scoped view keys.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-5 border-t border-black/[0.07] pt-5">
            <div className="mb-3 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#7C8089]">
              Apple-Calibrated App Icons (180px · Squircle Radii)
            </div>
            <div className="flex items-center gap-4">
              <div className="flex flex-col items-center gap-1.5">
                <CofferAppIcon variant="obsidian" size="md" />
                <span className="font-mono text-[10px] text-[#5A5E66]">Obsidian</span>
              </div>
              <div className="flex flex-col items-center gap-1.5">
                <CofferAppIcon variant="titanium" size="md" />
                <span className="font-mono text-[10px] text-[#5A5E66]">Titanium</span>
              </div>
              <div className="flex flex-col items-center gap-1.5">
                <CofferAppIcon variant="pine" size="md" />
                <span className="font-mono text-[10px] text-[#5A5E66]">Reserve Pine</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 03 · Color Architecture */}
      <section className="card-arch p-6">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-black/[0.07] pb-4">
          <div>
            <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#0C4A3E]">
              03 · Calibrated Institutional Palette
            </div>
            <h2 className="mt-0.5 text-base font-semibold tracking-[-0.02em] text-[#0C0E12]">
              Swiss Custody Restraint — Click Any Swatch to Copy Hex
            </h2>
          </div>
          <span className="font-mono text-[11px] text-[#7C8089]">All text pairings verified WCAG AA / AAA</span>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {CORE_PALETTE.map((swatch) => {
            const copied = copiedHex === swatch.hex;
            return (
              <button
                key={swatch.hex}
                type="button"
                onClick={() => copyValue(swatch.hex)}
                className="group overflow-hidden rounded-xl border border-black/[0.08] bg-white text-left transition hover:border-black/20 active:scale-[0.985]"
              >
                <div
                  className={`flex h-24 items-end justify-between p-4 ${swatch.border ? "border-b border-black/[0.07]" : ""}`}
                  style={{ backgroundColor: swatch.hex }}
                >
                  <span
                    className={`font-mono text-xs font-semibold tracking-[0.04em] ${
                      swatch.darkText ? "text-[#0C0E12]" : "text-white"
                    }`}
                  >
                    {swatch.hex}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-medium ${
                      swatch.darkText ? "bg-black/[0.06] text-[#0C0E12]" : "bg-white/15 text-white"
                    }`}
                  >
                    {copied ? <Check size={11} weight="bold" /> : <Copy size={11} />}
                    {copied ? "Copied" : "Copy"}
                  </span>
                </div>
                <div className="p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#0C0E12]">{swatch.name}</span>
                    <code className="font-mono text-[10px] text-[#7C8089]">{swatch.token}</code>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#5A5E66]">{swatch.role}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 04 · Typography System & Optical Scale */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="card-arch p-6 lg:col-span-7">
          <div className="border-b border-black/[0.07] pb-4">
            <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#0C4A3E]">
              04 · Typography Architecture
            </div>
            <h2 className="mt-0.5 text-base font-semibold tracking-[-0.02em] text-[#0C0E12]">
              Instrument Sans + IBM Plex Mono
            </h2>
          </div>

          <div className="mt-5 divide-y divide-black/[0.06]">
            <div className="pb-4">
              <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#7C8089]">
                Display / 40px · SemiBold · Tracking -0.04em
              </div>
              <div className="mt-1.5 text-3xl font-semibold leading-[1.08] tracking-[-0.04em] text-[#0C0E12] sm:text-4xl">
                Autonomous capital, sealed.
              </div>
            </div>

            <div className="py-4">
              <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#7C8089]">
                Section Title / 18px · SemiBold · Tracking -0.025em
              </div>
              <div className="mt-1 text-lg font-semibold tracking-[-0.025em] text-[#0C0E12]">
                4-Rule Blind FHE Policy Firewall &amp; Sealed Midpoint Settlement
              </div>
            </div>

            <div className="py-4">
              <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#7C8089]">
                Body / 14px · Regular · Leading 1.6 · Graphite #5A5E66
              </div>
              <p className="mt-1 text-sm leading-relaxed text-[#5A5E66]">
                Every policy limit and balance lives as an encrypted euint64 ciphertext. Over-limit requests resolve
                obliviously to encrypted zero with zero revert and zero information leakage.
              </p>
            </div>

            <div className="pt-4">
              <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#7C8089]">
                Telemetry / IBM Plex Mono · Tabular Figures
              </div>
              <div className="mt-2 rounded-lg border border-black/[0.07] bg-[#F8F8F6] px-3.5 py-2.5 font-mono text-xs tabular-nums text-[#0C0E12]">
                VAULT #01 · 0xA5af...5128 · $461.50 cUSDC · HCU 2,427,096 (12.14%)
              </div>
            </div>
          </div>
        </div>

        {/* 05 · Functional Liquid Glass Material System */}
        <div className="card-arch flex flex-col justify-between p-6 lg:col-span-5">
          <div>
            <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#0C4A3E]">
              05 · Materiality — Functional Apple Liquid Glass
            </div>
            <h2 className="mt-0.5 text-base font-semibold tracking-[-0.02em] text-[#0C0E12]">
              Restraint Over Novelty
            </h2>

            {/* Interactive Glass Surface Demonstration */}
            <div className="mt-4 overflow-hidden rounded-xl border border-black/[0.07] bg-gradient-to-br from-[#DFE8E4] via-[#F3F3F0] to-[#DCE6F1] p-4">
              <div className="glass-surface flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5">
                <CofferMark size={22} tone="light" />
                <div className="segmented-track">
                  {(
                    [
                      { id: "vault", label: "Vault" },
                      { id: "rfq", label: "RFQ" },
                      { id: "disclosure", label: "KMS" },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setGlassTab(t.id)}
                      className={`segmented-pill !px-3 !py-1 !text-[11px] ${glassTab === t.id ? "segmented-pill-active" : ""}`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <span className="badge-pill bg-[#EBF3F0] text-[#0C4A3E]">
                  <ShieldCheck size={11} weight="fill" /> Live
                </span>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="badge-pill bg-[#EBF3F0] text-[#0C4A3E]">
                  <ShieldCheck size={11} weight="fill" /> KMS Solvent
                </span>
                <span className="badge-pill bg-[#EAF2FA] text-[#1A4E8A]">
                  <LockKey size={11} weight="bold" /> Zero-Revert FHE
                </span>
                <span className="badge-pill bg-[#FCECED] text-[#9E2A2B]">
                  <Eye size={11} weight="bold" /> ACL Denied
                </span>
              </div>
            </div>

            <div className="mt-4 space-y-2.5">
              {GLASS_LAYERS.map((layer) => (
                <div key={layer.name} className="card-subtle p-3">
                  <div className="text-xs font-semibold text-[#0C0E12]">{layer.name}</div>
                  <div className="mt-0.5 text-[11px] text-[#5A5E66]">{layer.usage}</div>
                  <div className="mt-1 font-mono text-[10px] text-[#0C4A3E]">{layer.rule}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
