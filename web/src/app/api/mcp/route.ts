import { NextRequest, NextResponse } from "next/server";
import { isAddress, keccak256, toHex } from "viem";
import {
  BSC_TESTNET_CHAIN_ID,
  BSC_TESTNET_GAS_PRICE,
  BSC_TESTNET_RPC_URL,
  CONTRACTS,
  MEASURED_HCU_BENCHMARKS,
  VERIFICATION_LINKS,
  ZAMA_TESTNET_RELAYER_URL,
} from "@/lib/contracts";
import { formatUsdcAtomic, parseUsdcAtomic } from "@/lib/format";
import { fetchProtocolSnapshot, fetchQuoteDetail, fetchVaultDetail } from "@/lib/onchain";

export const dynamic = "force-dynamic";

const MCP_SERVER_INFO = {
  name: "coffer-fhevm-mcp",
  version: "1.0.0",
};

const MCP_TOOLS = [
  {
    name: "coffer_get_protocol_info",
    description:
      "Returns verified BNB Smart Chain Testnet (chainId 97) contract addresses, Zama FHEVM relayer URL, measured HCU budgets, and live vault/receipt/quote counts.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "coffer_get_vault",
    description:
      "Inspect a Coffer confidential vault by numeric vaultId: owner, encrypted euint64 balance/spend handles, enabled agents, receipt IDs, and 1-bit KMS solvency certification.",
    inputSchema: {
      type: "object",
      properties: { vaultId: { type: "integer", minimum: 1 } },
      required: ["vaultId"],
    },
  },
  {
    name: "coffer_list_quotes",
    description:
      "List homomorphic sealed RFQ quotes from CofferRFQ on BSC Testnet. Filter by status: open, settled, or all.",
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["open", "settled", "all"], default: "open" },
      },
    },
  },
  {
    name: "coffer_verify_solvency",
    description:
      "Verify a vault's on-chain 1-bit Zama KMS Solvency Certificate (certifiedSolvent, certifiedThreshold, certifiedAt) without revealing raw encrypted reserves.",
    inputSchema: {
      type: "object",
      properties: { vaultId: { type: "integer", minimum: 1 } },
      required: ["vaultId"],
    },
  },
  {
    name: "coffer_prepare_spend_plan",
    description:
      "Validate inputs and produce an unsigned FHE encryption & BSC Testnet legacy-gas transaction plan for either CofferVault.agentSpend or CofferRFQ.fillQuote.",
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["agentSpend", "fillQuote"] },
        vaultId: { type: "integer", minimum: 1 },
        amountUsdc: { type: "string", description: "Human-readable cUSDC amount (e.g. '15.50')" },
        recipient: { type: "string", description: "Required for agentSpend (0x address)" },
        memo: { type: "string", description: "Optional memo tag for agentSpend" },
        quoteId: { type: "integer", minimum: 1, description: "Required for fillQuote" },
      },
      required: ["action", "vaultId", "amountUsdc"],
    },
  },
];

function jsonRpcResult(id: unknown, result: unknown) {
  return NextResponse.json({ jsonrpc: "2.0", id: id ?? null, result });
}

function jsonRpcError(id: unknown, code: number, message: string, status = 200) {
  return NextResponse.json({ jsonrpc: "2.0", id: id ?? null, error: { code, message } }, { status });
}

export async function GET() {
  return NextResponse.json({
    protocol: "Model Context Protocol (JSON-RPC 2.0 over HTTP POST)",
    endpoint: "/api/mcp",
    serverInfo: MCP_SERVER_INFO,
    chainId: BSC_TESTNET_CHAIN_ID,
    contracts: CONTRACTS,
    tools: MCP_TOOLS,
    discovery: {
      llmsTxt: "/llms.txt",
      skillMd: "/skill.md",
      openApi: "/openapi.json",
    },
  });
}

export async function POST(req: NextRequest) {
  let body: { id?: unknown; method?: string; params?: Record<string, unknown> };
  try {
    body = await req.json();
  } catch {
    return jsonRpcError(null, -32700, "Parse error: invalid JSON payload", 400);
  }

  const { id, method, params } = body;

  if (method === "initialize") {
    return jsonRpcResult(id, {
      protocolVersion: "2024-11-05",
      serverInfo: MCP_SERVER_INFO,
      capabilities: { tools: {} },
    });
  }

  if (method === "tools/list") {
    return jsonRpcResult(id, { tools: MCP_TOOLS });
  }

  if (method === "tools/call") {
    const toolName = String(params?.name || "");
    const args = (params?.arguments ?? {}) as Record<string, unknown>;

    try {
      let payload: unknown;

      if (toolName === "coffer_get_protocol_info") {
        const snap = await fetchProtocolSnapshot(10);
        payload = {
          chainId: BSC_TESTNET_CHAIN_ID,
          rpcUrl: BSC_TESTNET_RPC_URL,
          relayerUrl: ZAMA_TESTNET_RELAYER_URL,
          contracts: CONTRACTS,
          verification: VERIFICATION_LINKS,
          counts: snap.counts,
          hcuBenchmarks: MEASURED_HCU_BENCHMARKS,
        };
      } else if (toolName === "coffer_get_vault") {
        const vaultId = Number(args.vaultId);
        const vault = await fetchVaultDetail(vaultId);
        if (!vault) {
          return jsonRpcError(id, -32602, `Vault #${vaultId} not found`);
        }
        payload = vault;
      } else if (toolName === "coffer_list_quotes") {
        const status = String(args.status || "open");
        const snap = await fetchProtocolSnapshot(50);
        const nowSec = Math.floor(Date.now() / 1000);
        payload = snap.quotes.filter((q) => {
          if (status === "open") return !q.settled && !q.cancelled && q.expiresAt > nowSec;
          if (status === "settled") return q.settled;
          return true;
        });
      } else if (toolName === "coffer_verify_solvency") {
        const vaultId = Number(args.vaultId);
        const vault = await fetchVaultDetail(vaultId);
        if (!vault) {
          return jsonRpcError(id, -32602, `Vault #${vaultId} not found`);
        }
        payload = {
          vaultId: vault.vaultId,
          label: vault.label,
          certified: vault.certifiedAt > 0,
          certifiedSolvent: vault.certifiedSolvent,
          certifiedThresholdAtomic: vault.certifiedThreshold,
          certifiedThresholdUsdc: formatUsdcAtomic(vault.certifiedThreshold),
          certifiedAt: vault.certifiedAt,
          solvencyPending: vault.solvencyPending,
          rawBalanceHandleRemainsEncrypted: vault.encBalance,
        };
      } else if (toolName === "coffer_prepare_spend_plan") {
        const action = String(args.action || "");
        const vaultId = Number(args.vaultId);
        const vault = await fetchVaultDetail(vaultId);
        if (!vault) {
          return jsonRpcError(id, -32602, `Vault #${vaultId} not found`);
        }
        const atomic = parseUsdcAtomic(String(args.amountUsdc || ""));

        if (action === "agentSpend") {
          const recipient = String(args.recipient || "");
          if (!isAddress(recipient)) {
            return jsonRpcError(id, -32602, "Valid 0x recipient address required for agentSpend");
          }
          const memoStr = String(args.memo || "coffer:mcp-agent-spend");
          payload = {
            chainId: BSC_TESTNET_CHAIN_ID,
            rpcUrl: BSC_TESTNET_RPC_URL,
            relayerUrl: ZAMA_TESTNET_RELAYER_URL,
            txType: "legacy",
            gasPriceWei: BSC_TESTNET_GAS_PRICE.toString(),
            encryptStep: {
              sdkMethod: "sdk.encrypt",
              contractAddress: CONTRACTS.cofferVault,
              values: [{ type: "euint64", value: atomic.toString() }],
            },
            contractCall: {
              address: CONTRACTS.cofferVault,
              functionName: "agentSpend",
              argsTemplate: [
                vaultId,
                recipient,
                "<encryptedValues[0]>",
                "<inputProof>",
                keccak256(toHex(memoStr)),
              ],
            },
            note: "Over-limit spends resolve obliviously to encrypted 0 without reverting or disclosing hidden caps.",
          };
        } else if (action === "fillQuote") {
          const quoteId = Number(args.quoteId);
          const quote = await fetchQuoteDetail(quoteId);
          if (!quote) {
            return jsonRpcError(id, -32602, `Quote #${quoteId} not found`);
          }
          if (quote.settled || quote.cancelled) {
            return jsonRpcError(id, -32602, `Quote #${quoteId} is no longer open`);
          }
          payload = {
            chainId: BSC_TESTNET_CHAIN_ID,
            rpcUrl: BSC_TESTNET_RPC_URL,
            relayerUrl: ZAMA_TESTNET_RELAYER_URL,
            txType: "legacy",
            gasPriceWei: BSC_TESTNET_GAS_PRICE.toString(),
            vaultRfqOperatorApproved: vault.rfqOperatorApproved,
            encryptStep: {
              sdkMethod: "sdk.encrypt",
              contractAddress: CONTRACTS.cofferRfq,
              values: [{ type: "euint64", value: atomic.toString() }],
            },
            contractCall: {
              address: CONTRACTS.cofferRfq,
              functionName: "fillQuote",
              argsTemplate: [quoteId, vaultId, "<encryptedValues[0]>", "<inputProof>"],
            },
            note: "Clears atomically at overflow-free midpoint (maxBid + ask) / 2 iff maxBid >= ask and vault FHE policy approves.",
          };
        } else {
          return jsonRpcError(id, -32602, `Unsupported action: ${action}`);
        }
      } else {
        return jsonRpcError(id, -32601, `Unknown tool: ${toolName}`);
      }

      return jsonRpcResult(id, {
        content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
        structuredContent: payload,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Tool execution failed";
      return jsonRpcError(id, -32603, msg);
    }
  }

  return jsonRpcError(id, -32601, `Method not found: ${String(method)}`);
}
