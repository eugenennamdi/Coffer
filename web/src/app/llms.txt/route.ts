import { NextResponse } from "next/server";
import {
  BSC_TESTNET_CHAIN_ID,
  BSC_TESTNET_RPC_URL,
  CONTRACTS,
  VERIFICATION_LINKS,
  ZAMA_TESTNET_RELAYER_URL,
} from "@/lib/contracts";

export async function GET() {
  const body = `# Coffer — Confidential AI Agent Treasuries, Blind FHE Policy Firewalls & Homomorphic Sealed RFQs

> Ownerless, immutable, 0% fee confidential treasury infrastructure on BNB Smart Chain Testnet (chainId ${BSC_TESTNET_CHAIN_ID}) powered by Zama Protocol (FHEVM) and ERC-7984 cUSDC.

## Verified Contracts (BNB Smart Chain Testnet — chainId 97)
- CofferVault: ${CONTRACTS.cofferVault} (${VERIFICATION_LINKS.bscScanVault})
- CofferRFQ: ${CONTRACTS.cofferRfq} (${VERIFICATION_LINKS.bscScanRfq})
- cUSDCMock (ERC-7984, 6 decimals): ${CONTRACTS.cusdcMock}
- USDCMock (ERC-20, 6 decimals, permissionless mint): ${CONTRACTS.usdcMock}
- RPC (archive-capable): ${BSC_TESTNET_RPC_URL}
- Zama Testnet Relayer: ${ZAMA_TESTNET_RELAYER_URL}
- Gas Note: Always broadcast legacy transactions with gasPrice = 1000000000 wei (1 gwei) on BSC Testnet.

## Core Capabilities
1. Blind 4-Rule FHE Policy Firewall: encPerTxLimit, encEpochLimit, encTotalAllowance, and encMinTreasuryFloor remain encrypted euint64 ciphertexts. Over-limit agent spends resolve obliviously to encrypted 0 with zero revert and zero cap leakage.
2. Homomorphic Two-Sided Sealed RFQ Clearing: Computes dealClears = (maxBid >= ask) && policyApproved and settles atomically at overflow-free midpoint (bid & ask) + ((bid ^ ask) >> 1) in ERC-7984 cUSDC.
3. Selective Disclosure: 1-bit Zama KMS Solvency Certificates (vaultBalance >= threshold) and Scoped Auditor View Keys (Balance, Receipt, Policy scopes).

## Machine-Readable Endpoints
- MCP Server (JSON-RPC 2.0): POST /api/mcp (GET /api/mcp for discovery)
- Agent Skill Guide: GET /skill.md
- OpenAPI 3.1 Specification: GET /openapi.json
- Live On-Chain Snapshot: GET /api/state
- Vault Detail: GET /api/vaults/{id}
- Sealed Quotes: GET /api/quotes?status=open
`;

  return new NextResponse(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
