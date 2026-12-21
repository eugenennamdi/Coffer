import type { ReactNode } from "react";
import { CheckCircle, Cpu, LockKey, ShieldCheck } from "@phosphor-icons/react/dist/ssr";
import { FirewallCompare } from "@/components/FirewallCompare";
import { CONTRACT_BYTECODE_SIZES, MEASURED_HCU_BENCHMARKS } from "@/lib/contracts";

const BOUNDARY_MATRIX = [
  {
    handle: "vault.encBalance & encTotalSpent",
    owner: "Yes",
    blindAgent: "Denied",
    statusAgent: "Denied",
    vendor: "Denied",
    auditor: "Balance Scope",
    publicObs: "Denied",
  },
  {
    handle: "policy.encPerTxLimit / Epoch / Total / Floor",
    owner: "Yes",
    blindAgent: "Denied",
    statusAgent: "Denied",
    vendor: "Denied",
    auditor: "Policy Scope",
    publicObs: "Denied",
  },
  {
    handle: "policy.encSpentInEpoch & encSpentTotal",
    owner: "Yes",
    blindAgent: "Denied",
    statusAgent: "Denied",
    vendor: "Denied",
    auditor: "Policy Scope",
    publicObs: "Denied",
  },
  {
    handle: "receipt.encRequested (direct agentSpend)",
    owner: "Yes",
    blindAgent: "Yes (own)",
    statusAgent: "Yes (own)",
    vendor: "Denied",
    auditor: "Receipt Scope",
    publicObs: "Denied",
  },
  {
    handle: "receipt.encExecuted",
    owner: "Yes",
    blindAgent: "Denied",
    statusAgent: "Denied",
    vendor: "Yes (payout)",
    auditor: "Receipt Scope",
    publicObs: "Denied",
  },
  {
    handle: "receipt.encApproved",
    owner: "Yes",
    blindAgent: "Denied",
    statusAgent: "Yes (opt-in)",
    vendor: "Denied",
    auditor: "Receipt Scope",
    publicObs: "Denied",
  },
  {
    handle: "quote.encAskPrice",
    owner: "Denied",
    blindAgent: "Denied",
    statusAgent: "Denied",
    vendor: "Yes (own)",
    auditor: "Denied",
    publicObs: "Denied",
  },
  {
    handle: "quote.encMaxBid",
    owner: "Yes",
    blindAgent: "Yes (own)",
    statusAgent: "Yes (own)",
    vendor: "Denied",
    auditor: "Denied",
    publicObs: "Denied",
  },
  {
    handle: "quote.encCleared & encClearedPrice",
    owner: "Yes",
    blindAgent: "Denied",
    statusAgent: "Yes (opt-in)",
    vendor: "Yes",
    auditor: "Cleared Scope",
    publicObs: "Denied",
  },
  {
    handle: "vault.pendingSolventHandle (1-bit ebool)",
    owner: "Public 1-Bit",
    blindAgent: "Public 1-Bit",
    statusAgent: "Public 1-Bit",
    vendor: "Public 1-Bit",
    auditor: "Public 1-Bit",
    publicObs: "Public 1-Bit",
  },
];

function InlineCode({ children }: { children: string }) {
  return (
    <code className="rounded bg-black/[0.05] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#0B0E11]">
      {children}
    </code>
  );
}

const HARDENINGS: Array<{ title: string; detail: ReactNode }> = [
  {
    title: "ERC-7984 Silent-Zero Deposit Inflation Defense",
    detail: (
      <>
        CofferVault credits strictly the <InlineCode>received</InlineCode> euint64 handle returned by{" "}
        <InlineCode>CUSDC.confidentialTransferFrom</InlineCode>. An attacker with $10 cUSDC attempting a $1,000,000
        deposit receives silent encrypted 0 credit, verified in both unit and live BSC Testnet fork tests.
      </>
    ),
  },
  {
    title: "Overflow-Proof uint64 Blind Policy Math",
    detail: (
      <>
        Modular <InlineCode>FHE.add</InlineCode> wraps silently on uint64 overflow. Coffer proves{" "}
        <InlineCode>0 &lt;= spentEpoch &lt;= spentTotal</InlineCode> across all transitions and guards{" "}
        <InlineCode>FHE.ge(nextTotal, encSpentTotal)</InlineCode> plus{" "}
        <InlineCode>FHE.ge(encBalance, req) &amp;&amp; FHE.ge(balance - req, floor)</InlineCode> — verified across 128
        fuzz runs covering full 64-bit extremes.
      </>
    ),
  },
  {
    title: "Overflow-Free Homomorphic Midpoint",
    detail: (
      <>
        CofferRFQ computes <InlineCode>floor((bid + ask) / 2)</InlineCode> via{" "}
        <InlineCode>(bid &amp; ask) + ((bid ^ ask) &gt;&gt; 1)</InlineCode>, preventing uint64 wrap across all{" "}
        <InlineCode>2^64</InlineCode> inputs while saving HCU — verified across 128 fuzz runs.
      </>
    ),
  },
  {
    title: "One-Shot Anti-Oracle RFQ & Ask-Leak Prevention",
    detail: (
      <>
        <InlineCode>fillQuote</InlineCode> sets <InlineCode>settled = true</InlineCode> unconditionally before calling
        CofferVault, killing repeated binary-search probing of vendor asks. Policy-rejected RFQs store{" "}
        <InlineCode>encRequested = actual</InlineCode> (0) in SpendReceipt so non-clearing vendor asks never leak even
        to the vault owner.
      </>
    ),
  },
  {
    title: "Operator Ciphertext ACL & Solvency Freshness",
    detail: (
      <>
        <InlineCode>executePolicySpendFromOperator</InlineCode> checks{" "}
        <InlineCode>Impl.isAllowed(handle, msg.sender)</InlineCode> to block foreign ciphertext probing. Any balance
        mutation invalidates <InlineCode>solvencyPending</InlineCode> so a vault cannot request solvency proof,
        withdraw funds, and finalize a stale proof.
      </>
    ),
  },
  {
    title: "Ownerless, Immutable & Zero-Fee Architecture",
    detail: (
      <>
        Neither <InlineCode>CofferVault</InlineCode> nor <InlineCode>CofferRFQ</InlineCode> includes admin keys,
        upgrade proxies, pause switches, or protocol fees. Every vault is isolated on-chain and governed strictly by
        its owner&apos;s encrypted policy rules.
      </>
    ),
  },
];

function badgeClass(val: string) {
  if (val === "Denied") return "bg-[#FDEEEF] text-[#A3272B]";
  if (val.startsWith("Yes") || val === "Public 1-Bit") return "bg-[#E8F4EF] text-[#0A5C46]";
  return "bg-[#EAF2FC] text-[#184E8C]";
}

export default function SecurityPage() {
  return (
    <div className="space-y-8">
      <section className="max-w-2xl">
        <div className="inline-flex items-center gap-2 text-xs font-medium text-[#0A5C46]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#0A5C46]" />
          <span>Security &amp; Cryptographic Guarantees</span>
        </div>
        <h1 className="mt-3 text-balance text-4xl font-semibold leading-[1.06] tracking-[-0.042em] text-[#0B0E11] sm:text-[48px]">
          Privacy enforced by math.
        </h1>
        <p className="mt-3.5 max-w-xl text-[15px] leading-relaxed text-[#585D65] sm:text-base">
          No admin keys, no upgrade proxies, zero protocol fees. Verified across 21 Foundry FHEVM tests, 256 fuzz runs,
          and a live BSC Testnet fork.
        </p>
      </section>

      {/* Interactive Public Chain vs. Coffer Blind Firewall Trace Comparison */}
      <FirewallCompare />

      {/* Confidentiality Boundary Matrix */}
      <section className="card-arch p-6">
        <div className="flex items-center gap-2 border-b border-black/[0.07] pb-4">
          <LockKey size={17} weight="bold" />
          <h2 className="text-base font-semibold tracking-tight text-[#0B0E11]">
            Zama ACL Confidentiality Boundary Matrix
          </h2>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-black/[0.08] text-[11px] uppercase tracking-wider text-[#585D65]">
                <th className="py-2.5 pr-4 font-semibold">Encrypted Ciphertext Handle</th>
                <th className="py-2.5 px-2 font-semibold">Owner</th>
                <th className="py-2.5 px-2 font-semibold">Blind Agent</th>
                <th className="py-2.5 px-2 font-semibold">Status Agent</th>
                <th className="py-2.5 px-2 font-semibold">Vendor</th>
                <th className="py-2.5 px-2 font-semibold">Auditor</th>
                <th className="py-2.5 pl-2 font-semibold">Public</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.06]">
              {BOUNDARY_MATRIX.map((row) => (
                <tr key={row.handle}>
                  <td className="py-3 pr-4 font-mono text-[11px] font-medium text-[#0B0E11]">{row.handle}</td>
                  {[row.owner, row.blindAgent, row.statusAgent, row.vendor, row.auditor, row.publicObs].map(
                    (cell, idx) => (
                      <td key={idx} className="py-3 px-2">
                        <span className={`badge-pill ${badgeClass(cell)}`}>{cell}</span>
                      </td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Measured HCU Benchmarks + EIP-170 Sizes */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="card-arch p-6 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.07] pb-4">
            <div className="flex items-center gap-2">
              <Cpu size={17} weight="bold" />
              <h2 className="text-base font-semibold tracking-tight text-[#0B0E11]">
                Measured FHE Compute Budgets
              </h2>
            </div>
            <span className="font-mono text-[11px] text-[#585D65]">Zama Caps: 20M Tx · 5M Depth</span>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-black/[0.08] text-[11px] uppercase tracking-wider text-[#585D65]">
                  <th className="py-2 pr-3 font-semibold">Operation</th>
                  <th className="py-2 px-3 text-right font-semibold">Tx HCU</th>
                  <th className="py-2 px-3 text-right font-semibold">% 20M Cap</th>
                  <th className="py-2 px-3 text-right font-semibold">Depth HCU</th>
                  <th className="py-2 pl-3 font-semibold">Scope</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.06] tabular-nums">
                {MEASURED_HCU_BENCHMARKS.map((row) => (
                  <tr key={row.operation}>
                    <td className="py-3 pr-3 font-mono font-medium text-[#0B0E11]">{row.operation}</td>
                    <td className="py-3 px-3 text-right font-mono font-semibold text-[#0B0E11]">
                      {row.measuredTx.toLocaleString()}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-[#0A5C46]">
                      {((row.measuredTx / row.zamaTxCap) * 100).toFixed(2)}%
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-[#585D65]">
                      {row.measuredDepth.toLocaleString()}
                    </td>
                    <td className="py-3 pl-3 text-[11px] text-[#585D65]">{row.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card-arch flex flex-col justify-between p-6 lg:col-span-4">
          <div>
            <div className="flex items-center gap-2 border-b border-black/[0.07] pb-4">
              <ShieldCheck size={17} weight="bold" />
              <h2 className="text-base font-semibold tracking-tight text-[#0B0E11]">EIP-170 Bytecode Sizes</h2>
            </div>

            <div className="mt-4 space-y-3">
              {CONTRACT_BYTECODE_SIZES.map((c) => {
                const pct = Math.round((c.runtimeBytes / c.limitBytes) * 100);
                return (
                  <div key={c.contract} className="card-subtle p-4">
                    <div className="flex items-center justify-between font-mono text-xs">
                      <span className="font-semibold text-[#0B0E11]">{c.contract}</span>
                      <span className="text-[#0A5C46]">{pct}% of limit</span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/[0.07]">
                      <div className="h-full rounded-full bg-[#0A5C46]" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="mt-2 flex justify-between font-mono text-[11px] tabular-nums text-[#585D65]">
                      <span>{c.runtimeBytes.toLocaleString()} B used</span>
                      <span>{(c.limitBytes - c.runtimeBytes).toLocaleString()} B headroom</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl border border-black/[0.06] bg-[#F7F7F4] p-3.5 text-center">
            <div>
              <div className="font-mono text-sm font-semibold tabular-nums text-[#0A5C46]">21/21</div>
              <div className="mt-0.5 text-[10px] text-[#585D65]">FHEVM tests</div>
            </div>
            <div>
              <div className="font-mono text-sm font-semibold tabular-nums text-[#0B0E11]">256</div>
              <div className="mt-0.5 text-[10px] text-[#585D65]">Fuzz runs</div>
            </div>
            <div>
              <div className="font-mono text-sm font-semibold tabular-nums text-[#0B0E11]">0</div>
              <div className="mt-0.5 text-[10px] text-[#585D65]">Admin keys</div>
            </div>
          </div>
        </div>
      </section>

      {/* Threat Model Hardenings */}
      <section className="card-arch p-6">
        <h2 className="border-b border-black/[0.07] pb-4 text-base font-semibold tracking-tight text-[#0B0E11]">
          Threat Model &amp; Security Invariants
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          {HARDENINGS.map((h) => (
            <div key={h.title} className="card-subtle p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#0B0E11]">
                <CheckCircle size={15} weight="fill" className="shrink-0 text-[#0A5C46]" />
                <span>{h.title}</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#585D65]">{h.detail}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
