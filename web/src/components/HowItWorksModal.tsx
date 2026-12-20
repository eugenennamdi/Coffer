"use client";

import { Key, LockKey, Scales, ShieldCheck, X } from "@phosphor-icons/react";
import { CofferMark } from "./CofferMark";

interface HowItWorksModalProps {
  open: boolean;
  onClose: () => void;
}

const STEPS = [
  {
    index: "01",
    icon: LockKey,
    title: "Fund a Confidential Vault",
    body: "Click Shield cUSDC to mint and wrap 100 Test USDC into ERC-7984 cUSDC, create a vault, and deposit encrypted capital. Balances remain euint64 ciphertexts on BSC Testnet.",
  },
  {
    index: "02",
    icon: ShieldCheck,
    title: "Arm the Blind FHE Policy Firewall",
    body: "Encrypt 4 spending caps in one batched proof: Per-Tx Limit, Epoch Limit, Total Allowance, and Reserve Floor. Even the delegated agent cannot decrypt its own caps.",
  },
  {
    index: "03",
    icon: Scales,
    title: "Simulate Prompt-Injection & Sealed RFQ",
    body: "Fire a $500 drain attempt against a hidden $20 cap: zero revert, zero leak, encrypted $0.00 executed. Then clear a two-sided sealed RFQ at exact encrypted midpoint (bid + ask) / 2.",
  },
  {
    index: "04",
    icon: Key,
    title: "Control What You Reveal",
    body: "Publish a 1-bit Zama KMS Solvency Certificate (balance >= threshold) without revealing total reserves, or grant scoped Balance, Receipt, or Policy view keys to an auditor.",
  },
];

export function HowItWorksModal({ open, onClose }: HowItWorksModalProps) {
  if (!open) return null;

  return (
    <div
      className="glass-scrim fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="how-modal-title"
    >
      <div className="glass-sheet w-full max-w-xl p-6">
        <div className="flex items-start justify-between gap-4 border-b border-black/[0.075] pb-4">
          <div className="flex items-start gap-3">
            <CofferMark size={28} tone="light" className="mt-0.5 shrink-0" />
            <div>
              <h2 id="how-modal-title" className="text-base font-semibold tracking-[-0.02em] text-[#0C0E12]">
                How Coffer Works — 60-Second Judge Walkthrough
              </h2>
              <p className="mt-0.5 text-xs text-[#5A5E66]">
                Why ONLY Fully Homomorphic Encryption solves agent ceiling extraction and 3-party sealed clearing.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-full p-1.5 text-[#5A5E66] transition hover:bg-black/[0.06] hover:text-[#0C0E12]"
          >
            <X size={17} />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {STEPS.map((step) => {
            const Icon = step.icon;
            return (
              <div key={step.index} className="card-subtle p-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-semibold text-[#0C4A3E]">{step.index}</span>
                  <Icon size={16} weight="bold" className="text-[#0C0E12]" />
                </div>
                <h3 className="mt-2 text-sm font-semibold tracking-[-0.015em] text-[#0C0E12]">{step.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-[#5A5E66]">{step.body}</p>
              </div>
            );
          })}
        </div>

        <div className="mt-5 flex items-center justify-between border-t border-black/[0.075] pt-4 text-xs text-[#5A5E66]">
          <span>Single-wallet demo supported via self-delegated Demo Agent toggle.</span>
          <button type="button" onClick={onClose} className="btn-primary !rounded-full !px-4 !py-1.5 !text-xs">
            Enter Terminal
          </button>
        </div>
      </div>
    </div>
  );
}
