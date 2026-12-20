import { NextResponse } from "next/server";
import { BSC_TESTNET_CHAIN_ID, CONTRACTS } from "@/lib/contracts";

export async function GET() {
  const spec = {
    openapi: "3.1.0",
    info: {
      title: "Coffer Protocol API & MCP Server",
      version: "1.0.0",
      description:
        "Read live confidential AI agent treasury state, verify 1-bit Zama KMS solvency certificates, inspect homomorphic sealed RFQs, and invoke MCP tools on BNB Smart Chain Testnet (chainId 97).",
    },
    "x-coffer-contracts": {
      chainId: BSC_TESTNET_CHAIN_ID,
      ...CONTRACTS,
    },
    paths: {
      "/api/state": {
        get: {
          summary: "Get live protocol snapshot",
          responses: { "200": { description: "Live vaults, receipts, quotes, and contract metadata" } },
        },
      },
      "/api/vaults/{id}": {
        get: {
          summary: "Get confidential vault detail and receipts",
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "integer", minimum: 1 } },
            { name: "agent", in: "query", required: false, schema: { type: "string" } },
          ],
          responses: {
            "200": { description: "Vault ciphertext handles, solvency badge, receipts, and optional policy metadata" },
            "404": { description: "Vault not found" },
          },
        },
      },
      "/api/quotes": {
        get: {
          summary: "List homomorphic sealed RFQ quotes",
          parameters: [
            {
              name: "status",
              in: "query",
              required: false,
              schema: { type: "string", enum: ["open", "settled", "all"] },
            },
          ],
          responses: { "200": { description: "Sealed RFQ quotes" } },
        },
      },
      "/api/mcp": {
        get: {
          summary: "MCP server discovery and tool schema list",
          responses: { "200": { description: "MCP tool definitions" } },
        },
        post: {
          summary: "Execute JSON-RPC 2.0 MCP method (initialize, tools/list, tools/call)",
          responses: { "200": { description: "JSON-RPC 2.0 response" } },
        },
      },
    },
  };

  return NextResponse.json(spec);
}
