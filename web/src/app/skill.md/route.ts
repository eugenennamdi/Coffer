import { NextResponse } from "next/server";
import {
  BSC_TESTNET_CHAIN_ID,
  BSC_TESTNET_RPC_URL,
  CONTRACTS,
  ZAMA_TESTNET_RELAYER_URL,
} from "@/lib/contracts";

export async function GET() {
  const md = `---
name: coffer-treasury-agent
description: Interact with Coffer Confidential AI Agent Treasuries, Blind FHE Policy Firewalls, Homomorphic Sealed RFQs, and 1-Bit KMS Solvency Certificates on BNB Smart Chain Testnet (chainId 97).
---

# Coffer Agent Skill

Use this skill when an autonomous AI agent needs to inspect confidential vaults, verify 1-bit Zama KMS solvency proofs, prepare blind FHE spends, or settle two-sided sealed RFQs on BNB Smart Chain Testnet (\`chainId = ${BSC_TESTNET_CHAIN_ID}\`).

## Network & Contracts
- Chain ID: \`${BSC_TESTNET_CHAIN_ID}\`
- RPC URL: \`${BSC_TESTNET_RPC_URL}\`
- Zama Relayer: \`${ZAMA_TESTNET_RELAYER_URL}\`
- \`CofferVault\`: \`${CONTRACTS.cofferVault}\`
- \`CofferRFQ\`: \`${CONTRACTS.cofferRfq}\`
- \`cUSDCMock\` (ERC-7984): \`${CONTRACTS.cusdcMock}\`
- \`USDCMock\` (ERC-20): \`${CONTRACTS.usdcMock}\`
- Gas Requirement: Always send legacy transactions with \`gasPrice: 1_000_000_000n\` (1 gwei).

## MCP Tools (\`POST /api/mcp\`)
1. \`coffer_get_protocol_info\` — Fetch verified contracts, live counts, and measured HCU budgets.
2. \`coffer_get_vault\` — Inspect a vault's encrypted balance handle, agents, receipts, and solvency certificate.
3. \`coffer_list_quotes\` — List open or settled Sealed RFQs from \`CofferRFQ\`.
4. \`coffer_verify_solvency\` — Verify a vault's on-chain 1-bit KMS Solvency Certificate.
5. \`coffer_prepare_spend_plan\` — Build an unsigned Zama SDK encryption + BSC Testnet legacy transaction plan for \`agentSpend\` or \`fillQuote\`.

## Confidentiality Rules for Agents
- Never assume you know the vault owner's hidden policy caps (\`encPerTxLimit\`, \`encEpochLimit\`, \`encTotalAllowance\`, \`encMinTreasuryFloor\`). Agents do not hold Zama ACL decryption rights to those ciphertexts.
- \`agentSpend\` and \`fillQuote\` do not revert on policy violation; they settle obliviously to encrypted \`0\` cUSDC.
- Sealed RFQ fills are one-shot: once settled, a quote cannot be probed again.
`;

  return new NextResponse(md, {
    headers: { "Content-Type": "text/markdown; charset=utf-8" },
  });
}
