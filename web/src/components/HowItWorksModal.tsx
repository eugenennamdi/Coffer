"use client";

import { Key, LockKey, Scales, ShieldCheck, X } from "@phosphor-icons/react";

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="how-modal-title"
    >
      <div className="card-arch w-full max-w-xl p-6">
        <div className="flex items-start justify-between gap-4 border-b border-black/[0.07] pb-4">
          <div>
            <h2 id="how-modal-title" className="text-base font-semibold tracking-tight text-[#111111]">
              How Coffer Works — 60-Second Judge Walkthrough
            </h2>
            <p className="mt-1 text-xs text-[#6B6B70]">
              Why ONLY Fully Homomorphic Encryption solves agent ceiling extraction and 3-party sealed clearing.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-md p-1 text-[#6B6B70] transition hover:bg-black/[0.05] hover:text-[#111111]"
          >
            <X size={18} />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {STEPS.map((step) => {
            const Icon = step.icon;
            return (
              <div key={step.index} className="card-subtle p-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-semibold text-[#6B6B70]">{step.index}</span>
                  <Icon size={16} weight="bold" className="text-[#111111]" />
                </div>
                <h3 className="mt-2 text-sm font-semibold text-[#111111]">{step.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-[#6B6B70]">{step.body}</p>
              </div>
            );
          })}
        </div>

        <div className="mt-5 flex items-center justify-between border-t border-black/[0.07] pt-4 text-xs text-[#6B6B70]">
          <span>Single-wallet demo supported via self-delegated Demo Agent toggle.</span>
          <button type="button" onClick={onClose} className="btn-primary !py-1.5 !text-xs">
            Enter Terminal
          </button>
        </div>
      </div>
    </div>
  );
}
