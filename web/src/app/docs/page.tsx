import Link from "next/link";
import { headers } from "next/headers";
import { ArrowSquareOut, BookOpen, Code, Cube, ShieldCheck, Terminal } from "@phosphor-icons/react/dist/ssr";
import {
  BSC_TESTNET_RPC_URL,
  CONTRACTS,
  VERIFICATION_LINKS,
  ZAMA_TESTNET_RELAYER_URL,
  addressExplorerUrl,
} from "@/lib/contracts";

export const dynamic = "force-dynamic";

const COMPARISON_ROWS = [
  {
    capability: "Hide spending caps from vendors & prompt-injected agents",
    plaintext: "Public on BscScan — vendors price to $19.99, agents drain $49.99",
    zkOnly: "Prover must know the owner's caps to generate a witness",
    coffer: "All 4 caps stored as euint64; agent computes blindly without ACL",
  },
  {
    capability: "Over-limit spend protection without leaking cap bounds",
    plaintext: "Reverts leak exact ceiling via binary search",
    zkOnly: "Proof failure leaks limit breach to agent",
    coffer: "Oblivious FHE.select(approved, req, 0) — zero revert, zero leak",
  },
  {
    capability: "3-party sealed RFQ midpoint (Owner policy + Vendor ask + Agent bid)",
    plaintext: "Impossible — asks and max bids exposed publicly",
    zkOnly: "Impossible — no single prover holds all 3 private inputs",
    coffer: "Homomorphic (bid >= ask) && policyApproved clears at (bid+ask)/2",
  },
  {
    capability: "Selective solvency & scoped compliance auditing",
    plaintext: "All-or-nothing public transparency",
    zkOnly: "Custom circuits per auditor query",
    coffer: "1-bit KMS Solvency Badge + native Zama ACL Balance/Receipt/Policy keys",
  },
];

const CONTRACT_LIST = [
  {
    name: "CofferVault",
    role: "Encrypted treasury, 4-rule blind firewall, solvency & ACL",
    addr: CONTRACTS.cofferVault,
    verify: VERIFICATION_LINKS.bscScanVault,
  },
  {
    name: "CofferRFQ",
    role: "Homomorphic two-sided sealed midpoint RFQ desk",
    addr: CONTRACTS.cofferRfq,
    verify: VERIFICATION_LINKS.bscScanRfq,
  },
  {
    name: "cUSDCMock (ERC-7984)",
    role: "Zama confidential 1:1 wrapper over USDCMock (6 dec)",
    addr: CONTRACTS.cusdcMock,
    verify: addressExplorerUrl(CONTRACTS.cusdcMock),
  },
  {
    name: "USDCMock (ERC-20)",
    role: "Permissionless testnet USDC faucet token (6 dec)",
    addr: CONTRACTS.usdcMock,
    verify: addressExplorerUrl(CONTRACTS.usdcMock),
  },
  {
    name: "Zama ACL",
    role: "Ciphertext decryption permission registry (BSC 97)",
    addr: CONTRACTS.zamaAcl,
    verify: addressExplorerUrl(CONTRACTS.zamaAcl),
  },
  {
    name: "Zama FHEVMExecutor",
    role: "Homomorphic coprocessor gateway (Protocol ID 10001)",
    addr: CONTRACTS.zamaExecutor,
    verify: addressExplorerUrl(CONTRACTS.zamaExecutor),
  },
];

function InlineCode({ children }: { children: string }) {
  return (
    <code className="rounded bg-black/[0.05] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#0C0E12]">
      {children}
    </code>
  );
}

export default async function DocsPage() {
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host");
  const proto = h.get("x-forwarded-proto") || (host?.startsWith("localhost") || host?.startsWith("127.") ? "http" : "https");
  const origin = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || (host ? `${proto}://${host}` : "http://localhost:3000");
  const mcpUrl = `${origin}/api/mcp`;

  return (
    <div className="space-y-8">
      <section className="border-b border-black/[0.075] pb-6">
        <div className="inline-flex items-start gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[#0C4A3E] sm:items-center">
          <span className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#0C4A3E] sm:mt-0" />
          <span>Architecture &amp; Agent Integration Reference</span>
        </div>
        <h1 className="mt-2 text-3xl font-semibold tracking-[-0.038em] text-[#0C0E12] sm:text-4xl">
          Coffer Protocol Documentation
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#5A5E66]">
          Ownerless, immutable, zero-fee confidential AI agent treasury infrastructure on BNB Smart Chain Testnet (
          <InlineCode>chainId 97</InlineCode>), powered by Zama FHEVM and ERC-7984 cUSDC.
        </p>
      </section>

      {/* Why ONLY FHE Works */}
      <section className="card-arch p-6">
        <div className="flex items-center gap-2 border-b border-black/[0.07] pb-4">
          <BookOpen size={17} weight="bold" />
          <h2 className="text-base font-semibold tracking-tight text-[#0C0E12]">
            Why ONLY Fully Homomorphic Encryption Solves This
          </h2>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-black/[0.08] text-[11px] uppercase tracking-wider text-[#5A5E66]">
                <th className="py-2.5 pr-4 font-semibold">Requirement</th>
                <th className="py-2.5 pr-4 font-semibold">Plaintext Contracts</th>
                <th className="py-2.5 pr-4 font-semibold">ZK-Only Protocols</th>
                <th className="py-2.5 font-semibold text-[#0C0E12]">Coffer (Zama FHEVM)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.06]">
              {COMPARISON_ROWS.map((row) => (
                <tr key={row.capability}>
                  <td className="py-3 pr-4 font-medium text-[#0C0E12]">{row.capability}</td>
                  <td className="py-3 pr-4 text-[#5A5E66]">{row.plaintext}</td>
                  <td className="py-3 pr-4 text-[#5A5E66]">{row.zkOnly}</td>
                  <td className="py-3 font-medium text-[#0C4A3E]">{row.coffer}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Verified BSC Testnet Contracts & Live Seed Proofs */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="card-arch p-6 lg:col-span-8">
          <div className="flex items-center gap-2 border-b border-black/[0.07] pb-4">
            <Cube size={17} weight="bold" />
            <h2 className="text-base font-semibold tracking-tight text-[#0C0E12]">
              Verified BSC Testnet Deployments (<InlineCode>chainId 97</InlineCode>)
            </h2>
          </div>

          <div className="mt-3 divide-y divide-black/[0.06] text-xs">
            {CONTRACT_LIST.map((item) => (
              <div key={item.name} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="font-semibold text-[#0C0E12]">{item.name}</div>
                  <div className="text-[11px] text-[#5A5E66]">{item.role}</div>
                </div>
                <a
                  href={item.verify}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 break-all font-mono text-[11px] text-[#0C0E12] hover:underline"
                >
                  {item.addr} <ArrowSquareOut size={12} className="shrink-0" />
                </a>
              </div>
            ))}
          </div>
        </div>

        <div className="card-arch flex flex-col justify-between p-6 lg:col-span-4">
          <div>
            <div className="flex items-center gap-2 border-b border-black/[0.07] pb-4">
              <ShieldCheck size={17} weight="bold" />
              <h2 className="text-base font-semibold tracking-tight text-[#0C0E12]">Live On-Chain Proof Txs</h2>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <a
                href={VERIFICATION_LINKS.livePromptInjectionTx}
                target="_blank"
                rel="noreferrer"
                className="card-subtle block p-3 transition hover:border-black/20"
              >
                <div className="flex items-center justify-between font-medium text-[#0C0E12]">
                  <span>Blocked $450 Prompt-Injection</span>
                  <ArrowSquareOut size={13} />
                </div>
                <div className="mt-1 text-[11px] text-[#5A5E66]">
                  Zero revert, KMS decrypted: Executed $0.00 / Approved FALSE
                </div>
              </a>

              <a
                href={VERIFICATION_LINKS.liveMidpointRfqTx}
                target="_blank"
                rel="noreferrer"
                className="card-subtle block p-3 transition hover:border-black/20"
              >
                <div className="flex items-center justify-between font-medium text-[#0C0E12]">
                  <span>Sealed Midpoint RFQ Clearing</span>
                  <ArrowSquareOut size={13} />
                </div>
                <div className="mt-1 text-[11px] text-[#5A5E66]">
                  Ask $16 + MaxBid $24 cleared atomically at midpoint $20.00
                </div>
              </a>

              <a
                href={VERIFICATION_LINKS.liveSolvencyFinalizeTx}
                target="_blank"
                rel="noreferrer"
                className="card-subtle block p-3 transition hover:border-black/20"
              >
                <div className="flex items-center justify-between font-medium text-[#0C0E12]">
                  <span>1-Bit KMS Solvency Certificate</span>
                  <ArrowSquareOut size={13} />
                </div>
                <div className="mt-1 text-[11px] text-[#5A5E66]">
                  Vault #1 ≥ $250.00 cUSDC verified via Zama KMS threshold proof
                </div>
              </a>
            </div>
          </div>

          <div className="mt-4 border-t border-black/[0.06] pt-3 font-mono text-[11px] text-[#5A5E66]">
            <div className="break-all">RPC: {BSC_TESTNET_RPC_URL}</div>
            <div className="break-all">Relayer: {ZAMA_TESTNET_RELAYER_URL}</div>
          </div>
        </div>
      </section>

      {/* Dial 3: AI Agent Native MCP & Discovery Reference */}
      <section className="card-arch p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.07] pb-4">
          <div className="flex items-center gap-2">
            <Terminal size={17} weight="bold" />
            <h2 className="text-base font-semibold tracking-tight text-[#0C0E12]">
              Dial 3 — AI Agent Native MCP & Machine Discovery
            </h2>
          </div>
          <div className="flex flex-wrap gap-2 font-mono text-xs">
            <Link href="/llms.txt" className="btn-secondary !py-1 !text-xs">
              /llms.txt
            </Link>
            <Link href="/skill.md" className="btn-secondary !py-1 !text-xs">
              /skill.md
            </Link>
            <Link href="/openapi.json" className="btn-secondary !py-1 !text-xs">
              /openapi.json
            </Link>
          </div>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-[#5A5E66]">
          Autonomous AI agents can inspect vaults, enumerate open sealed RFQs, verify 1-bit KMS solvency certificates,
          and prepare legacy-gas BSC Testnet transactions directly via JSON-RPC 2.0 at{" "}
          <InlineCode>{`POST ${mcpUrl}`}</InlineCode>.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="card-subtle p-4">
            <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase text-[#5A5E66]">
              <Code size={13} /> List MCP Tools
            </div>
            <pre className="mt-2 overflow-x-auto font-mono text-[11px] leading-relaxed text-[#0C0E12]">
              {`curl -s -X POST ${mcpUrl} \\
  -H "Content-Type: application/json" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`}
            </pre>
          </div>

          <div className="card-subtle p-4">
            <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase text-[#5A5E66]">
              <Code size={13} /> Verify Vault #1 KMS Solvency Certificate
            </div>
            <pre className="mt-2 overflow-x-auto font-mono text-[11px] leading-relaxed text-[#0C0E12]">
              {`curl -s -X POST ${mcpUrl} \\
  -H "Content-Type: application/json" \\
  -d '{
    "jsonrpc":"2.0","id":2,"method":"tools/call",
    "params":{"name":"coffer_verify_solvency","arguments":{"vaultId":1}}
  }'`}
            </pre>
          </div>
        </div>
      </section>
    </div>
  );
}
