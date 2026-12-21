"use client";

import { useEffect, useState } from "react";
import { Code } from "@phosphor-icons/react";

const DEFAULT_ORIGIN = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || "https://coffer.finance";

export function McpCurlExamples() {
  const [origin, setOrigin] = useState(DEFAULT_ORIGIN);

  useEffect(() => {
    if (typeof window !== "undefined" && window.location.origin) {
      setOrigin(window.location.origin);
    }
  }, []);

  const mcpUrl = `${origin}/api/mcp`;

  return (
    <>
      <p className="mt-3 text-xs leading-relaxed text-[#585D65]">
        Autonomous AI agents can inspect vaults, enumerate open sealed RFQs, verify 1-bit KMS solvency certificates,
        and prepare legacy-gas BSC Testnet transactions directly via JSON-RPC 2.0 at{" "}
        <code className="whitespace-nowrap rounded bg-black/[0.05] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#0B0E11]">
          {`POST ${mcpUrl}`}
        </code>
        .
      </p>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="card-subtle p-4">
          <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase text-[#585D65]">
            <Code size={13} /> List MCP Tools
          </div>
          <pre className="mt-2 overflow-x-auto font-mono text-[11px] leading-relaxed text-[#0B0E11]">
            {`curl -s -X POST ${mcpUrl} \\
  -H "Content-Type: application/json" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`}
          </pre>
        </div>

        <div className="card-subtle p-4">
          <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase text-[#585D65]">
            <Code size={13} /> Verify Vault #1 KMS Solvency Certificate
          </div>
          <pre className="mt-2 overflow-x-auto font-mono text-[11px] leading-relaxed text-[#0B0E11]">
            {`curl -s -X POST ${mcpUrl} \\
  -H "Content-Type: application/json" \\
  -d '{
    "jsonrpc":"2.0","id":2,"method":"tools/call",
    "params":{"name":"coffer_verify_solvency","arguments":{"vaultId":1}}
  }'`}
          </pre>
        </div>
      </div>
    </>
  );
}
