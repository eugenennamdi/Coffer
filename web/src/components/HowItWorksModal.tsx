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
    title: "Fund a sealed vault",
    body: "Mint free test cUSDC and deposit into your vault. Balances stay encrypted on-chain.",
  },
  {
    index: "02",
    icon: ShieldCheck,
    title: "Set blind spending rules",
    body: "Lock per-payment, daily, lifetime, and reserve rules. Your agent can spend without ever reading its own caps.",
  },
  {
    index: "03",
    icon: Scales,
    title: "Block attacks & settle RFQs",
    body: "Over-limit or prompt-injected spends silently settle to $0.00. Matching vendor quotes clear at the exact midpoint.",
  },
  {
    index: "04",
    icon: Key,
    title: "Prove without exposing",
    body: "Publish a 1-bit solvency badge or share read-only view keys with an auditor on demand.",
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
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-sheet w-full max-w-xl p-6 sm:p-7">
        <div className="flex items-start justify-between gap-4 border-b border-black/[0.07] pb-5">
          <div className="flex items-start gap-3">
            <CofferMark size={28} tone="light" className="mt-0.5 shrink-0" />
            <div>
              <h2 id="how-modal-title" className="text-lg font-semibold tracking-[-0.025em] text-[#0B0E11]">
                How Coffer works
              </h2>
              <p className="mt-0.5 text-xs text-[#585D65]">
                Four steps to private, policy-enforced AI treasuries on BSC Testnet.
              </p>
            </div>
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

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {STEPS.map((step) => {
            const Icon = step.icon;
            return (
              <div key={step.index} className="card-subtle p-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-semibold text-[#0A5C46]">{step.index}</span>
                  <Icon size={16} weight="bold" className="text-[#0B0E11]" />
                </div>
                <h3 className="mt-2.5 text-sm font-semibold tracking-[-0.015em] text-[#0B0E11]">{step.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-[#585D65]">{step.body}</p>
              </div>
            );
          })}
        </div>

        <div className="mt-6 flex items-center justify-between border-t border-black/[0.07] pt-4 text-xs text-[#585D65]">
          <span>Works with any single wallet via self-agent demo mode.</span>
          <button type="button" onClick={onClose} className="btn-primary !rounded-full !px-4 !py-1.5 !text-xs">
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
