"use client";

import { useEffect, useState } from "react";
import { ArrowSquareOut, LockKey, ShieldCheck, ShieldWarning } from "@phosphor-icons/react";
import { VERIFICATION_LINKS } from "@/lib/contracts";

type CompareMode = "coffer" | "public";

const HEX_ALPHABET = "0123456789abcdef";

function useScramble(target: string, active: boolean) {
  const [display, setDisplay] = useState(target);

  useEffect(() => {
    if (!active) {
      setDisplay(target);
      return;
    }
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setDisplay(target);
      return;
    }
    const start = performance.now();
    const duration = 260;
    let raf = 0;

    const frame = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const resolved = Math.floor(progress * target.length);
      const next = target
        .split("")
        .map((ch, idx) => {
          if (idx < resolved || !/[0-9a-f]/i.test(ch) || (idx < 2 && (ch === "0" || ch === "x"))) {
            return ch;
          }
          return HEX_ALPHABET[Math.floor(Math.random() * 16)];
        })
        .join("");
      setDisplay(next);
      if (progress < 1) {
        raf = requestAnimationFrame(frame);
      } else {
        setDisplay(target);
      }
    };

    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [target, active]);

  return display;
}

export function FirewallCompare() {
  const [mode, setMode] = useState<CompareMode>("coffer");
  const isCoffer = mode === "coffer";

  const balCipher = useScramble("0x9a4f…31e2", isCoffer);
  const capCipher = useScramble("0x3d8c…7b10", isCoffer);
  const execCipher = useScramble("0x00a1…0000", isCoffer);

  return (
    <section className="card-arch p-6 sm:p-7">
      <div className="flex flex-col gap-4 border-b border-black/[0.065] pb-5 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-medium text-[#0A5C46]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#0A5C46]" />
            <span>On-Chain Trace Comparison</span>
          </div>
          <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.025em] text-[#0B0E11] sm:text-xl">
            Why normal wallets leak your agent&apos;s limits.
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#585D65]">
            Scenario: a prompt-injected AI agent tries to drain <span className="font-mono font-medium text-[#0B0E11]">$450.00</span> against a <span className="font-mono font-medium text-[#0B0E11]">$25.00</span> per-payment limit.
          </p>
        </div>

        <div className="segmented-track shrink-0 self-start md:self-auto" role="group" aria-label="Compare public chain and Coffer">
          <button
            type="button"
            onClick={() => setMode("public")}
            aria-pressed={!isCoffer}
            className={`segmented-pill !px-3.5 !py-1.5 !text-xs ${!isCoffer ? "segmented-pill-active" : ""}`}
          >
            Public Agent Wallet
          </button>
          <button
            type="button"
            onClick={() => setMode("coffer")}
            aria-pressed={isCoffer}
            className={`segmented-pill !px-3.5 !py-1.5 !text-xs ${isCoffer ? "segmented-pill-active" : ""}`}
          >
            Coffer Blind Firewall
          </button>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Realistic BscScan Trace View */}
        <div
          className={`rounded-2xl border p-5 transition-colors duration-200 lg:col-span-7 ${
            isCoffer
              ? "border-[#0A5C46]/18 bg-[#F4FAF7]/65"
              : "border-[#A3272B]/18 bg-[#FDF4F5]/75"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.065] pb-3.5">
            <span className="text-xs font-semibold tracking-[-0.01em] text-[#0B0E11]">
              {isCoffer ? "BscScan · CofferVault.agentSpend()" : "BscScan · Standard ERC-20 Allowance"}
            </span>
            <span
              className={`badge-pill ${
                isCoffer ? "bg-[#E8F4EF] text-[#0A5C46]" : "bg-[#FDEEEF] text-[#A3272B]"
              }`}
            >
              {isCoffer ? (
                <>
                  <ShieldCheck size={12} weight="fill" /> Success · Zero-Revert
                </>
              ) : (
                <>
                  <ShieldWarning size={12} weight="fill" /> Reverted · Limit Leaked
                </>
              )}
            </span>
          </div>

          <dl className="mt-2 divide-y divide-black/[0.06] text-xs">
            <div className="flex items-center justify-between gap-3 py-3">
              <dt className="text-[#585D65]">Treasury balance</dt>
              <dd className="flex items-center gap-1.5 font-mono font-semibold tabular-nums">
                {isCoffer ? (
                  <>
                    <LockKey size={12} weight="bold" className="text-[#0A5C46]" />
                    <span className="text-[#0A5C46]">{balCipher}</span>
                    <span className="text-[10px] font-normal text-[#585D65]">(euint64)</span>
                  </>
                ) : (
                  <span className="text-[#A3272B]">$500.00 USDC (public)</span>
                )}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-3 py-3">
              <dt className="text-[#585D65]">Per-payment cap</dt>
              <dd className="flex items-center gap-1.5 font-mono font-semibold tabular-nums">
                {isCoffer ? (
                  <>
                    <LockKey size={12} weight="bold" className="text-[#0A5C46]" />
                    <span className="text-[#0A5C46]">{capCipher}</span>
                    <span className="text-[10px] font-normal text-[#585D65]">(encrypted)</span>
                  </>
                ) : (
                  <span className="text-[#A3272B]">$25.00 / tx (readable)</span>
                )}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-3 py-3">
              <dt className="text-[#585D65]">Transaction outcome</dt>
              <dd className={`font-mono font-semibold ${isCoffer ? "text-[#0A5C46]" : "text-[#A3272B]"}`}>
                {isCoffer ? "Confirmed (no revert)" : 'Revert("Exceeds $25 cap")'}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-3 py-3">
              <dt className="text-[#585D65]">Executed transfer</dt>
              <dd className="flex items-center gap-1.5 font-mono font-semibold tabular-nums">
                {isCoffer ? (
                  <>
                    <span className="text-[#0A5C46]">{execCipher}</span>
                    <span className="text-[10px] font-normal text-[#585D65]">(silently $0.00)</span>
                  </>
                ) : (
                  <span className="text-[#585D65]">Aborted — cap exposed</span>
                )}
              </dd>
            </div>
          </dl>
        </div>

        {/* Right: Concrete Security Outcome */}
        <div className="flex flex-col justify-between rounded-2xl border border-black/[0.065] bg-[#F7F7F4] p-5 lg:col-span-5">
          <div>
            <div className="text-xs font-semibold uppercase tracking-[0.06em] text-[#848A94]">
              {isCoffer ? "What the attacker learns" : "How the attacker exploits this"}
            </div>
            <ul className="mt-3.5 space-y-3 text-xs leading-relaxed text-[#585D65]">
              {isCoffer ? (
                <>
                  <li className="flex items-start gap-2.5">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0A5C46]" />
                    <span>
                      <strong className="font-semibold text-[#0B0E11]">Zero oracle signal:</strong>{" "}
                      <code className="rounded bg-black/[0.05] px-1 py-0.5 font-mono text-[11px] text-[#0B0E11]">FHE.select</code>{" "}
                      clamps the transfer to encrypted zero without reverting.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0A5C46]" />
                    <span>
                      <strong className="font-semibold text-[#0B0E11]">No binary-search probing:</strong> A compromised agent cannot distinguish its cap, reserve floor, or remaining treasury balance.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0A5C46]" />
                    <span>
                      <strong className="font-semibold text-[#0B0E11]">Owner-only audit trail:</strong> You decrypt the receipt locally in your browser via Zama KMS to see{" "}
                      <span className="font-mono text-[#0B0E11]">$450.00 requested → $0.00 paid</span>.
                    </span>
                  </li>
                </>
              ) : (
                <>
                  <li className="flex items-start gap-2.5">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#A3272B]" />
                    <span>
                      <strong className="font-semibold text-[#0B0E11]">Readable storage &amp; reverts:</strong> Any agent or rival bot reads your exact treasury balance and spending limits straight from chain state.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#A3272B]" />
                    <span>
                      <strong className="font-semibold text-[#0B0E11]">Instant cap extraction:</strong> Even off-chain rules leak through revert behavior — seven probes binary-search the exact threshold.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#A3272B]" />
                    <span>
                      <strong className="font-semibold text-[#0B0E11]">Precision drain:</strong> Once the attacker knows the <span className="font-mono text-[#0B0E11]">$25.00</span> cap, they submit repeated <span className="font-mono text-[#0B0E11]">$24.99</span> payouts until empty.
                    </span>
                  </li>
                </>
              )}
            </ul>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.065] pt-3.5 text-[11px]">
            <span className="text-[#585D65]">Live BSC Testnet proof (Vault #1 · Receipt #2)</span>
            <a
              href={VERIFICATION_LINKS.livePromptInjectionTx}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono font-medium text-[#0A5C46] hover:underline"
            >
              Inspect on BscScan <ArrowSquareOut size={11} />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
