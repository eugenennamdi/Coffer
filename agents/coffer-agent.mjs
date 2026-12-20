#!/usr/bin/env node
/**
 * Coffer Autonomous Agent Demo (Dial 3 — Native MCP + Zama FHEVM)
 *
 * Demonstrates an autonomous AI agent interacting with Coffer on BNB Smart Chain Testnet (chainId 97):
 *   1. Discovers protocol contracts & live state via POST /api/mcp (JSON-RPC 2.0)
 *   2. Verifies Vault #1's 1-bit Zama KMS Solvency Certificate without viewing raw reserves
 *   3. Lists open homomorphic Sealed RFQs available to bid on
 *   4. Prepares & (with --execute) broadcasts:
 *        (a) Legitimate encrypted spend ($5.00 cUSDC -> passes hidden FHE firewall)
 *        (b) Prompt-injected drain attempt ($400.00 cUSDC -> blocked obliviously to $0.00, zero revert!)
 *
 * Usage:
 *   node coffer-agent.mjs                          # Dry-run: live MCP discovery + plan generation (no key needed)
 *   node coffer-agent.mjs --execute                # Live BSC Testnet broadcast (reads AGENT_PRIVATE_KEY or ../contracts/.env)
 *
 * Environment overrides:
 *   COFFER_MCP_URL=http://localhost:3000/api/mcp   # Or your deployed Vercel https://<domain>/api/mcp
 *   VAULT_ID=1
 *   RECIPIENT=0xEAB2172F7e919B2A4590813b531871618ceB40E5
 *   LEGIT_AMOUNT_USDC=5.00
 *   ATTACK_AMOUNT_USDC=400.00
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { createPublicClient, createWalletClient, http, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet as viemBscTestnet } from "viem/chains";
import { ZamaSDK, memoryStorage } from "@zama-fhe/sdk";
import { createConfig } from "@zama-fhe/sdk/viem";
import { node, bscTestnet as zamaBscTestnet } from "@zama-fhe/sdk/node";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, ".env") });
dotenv.config({ path: path.resolve(__dirname, "../contracts/.env") });

const EXECUTE_LIVE = process.argv.includes("--execute");
const MCP_URL = process.env.COFFER_MCP_URL || "http://localhost:3000/api/mcp";
const VAULT_ID = Number(process.env.VAULT_ID || "1");
const RECIPIENT = process.env.RECIPIENT || "0xEAB2172F7e919B2A4590813b531871618ceB40E5";
const LEGIT_AMOUNT_USDC = process.env.LEGIT_AMOUNT_USDC || "5.00";
const ATTACK_AMOUNT_USDC = process.env.ATTACK_AMOUNT_USDC || "400.00";
const BSCSCAN_TX = "https://testnet.bscscan.com/tx";

const VAULT_SPEND_ABI = parseAbi([
  "function agentSpend(uint64 vaultId, address recipient, bytes32 encAmount, bytes calldata inputProof, bytes32 memoHash) external returns (uint64 receiptId)",
  "function receiptCount() external view returns (uint64)",
]);

let rpcId = 1;
async function callMcpTool(name, args = {}) {
  const res = await fetch(MCP_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: rpcId++,
      method: "tools/call",
      params: { name, arguments: args },
    }),
  });
  if (!res.ok) {
    throw new Error(`MCP HTTP ${res.status} at ${MCP_URL}`);
  }
  const json = await res.json();
  if (json.error) {
    throw new Error(`MCP tool ${name} failed: ${json.error.message}`);
  }
  return json.result?.structuredContent ?? JSON.parse(json.result?.content?.[0]?.text || "{}");
}

function normalizePrivateKey(raw) {
  if (!raw) return null;
  const trimmed = raw.trim();
  return trimmed.startsWith("0x") ? trimmed : `0x${trimmed}`;
}

async function main() {
  console.log("==============================================================");
  console.log("  Coffer Autonomous Agent Demo — Dial 3 MCP + Zama FHEVM");
  console.log("==============================================================");
  console.log(`Mode:       ${EXECUTE_LIVE ? "LIVE BSC TESTNET EXECUTION (--execute)" : "DRY-RUN (pass --execute to broadcast)"}`);
  console.log(`MCP Server: ${MCP_URL}`);
  console.log(`Vault ID:   #${VAULT_ID}\n`);

  // Step 1: Discover contracts & live protocol state via MCP
  console.log("[1/4] Querying coffer_get_protocol_info via MCP...");
  const info = await callMcpTool("coffer_get_protocol_info");
  console.log(`  Chain ID:    ${info.chainId}`);
  console.log(`  CofferVault: ${info.contracts.cofferVault}`);
  console.log(`  CofferRFQ:   ${info.contracts.cofferRfq}`);
  console.log(`  Counts:      ${info.counts.vaults} vaults · ${info.counts.receipts} receipts · ${info.counts.quotes} quotes\n`);

  // Step 2: Verify 1-bit KMS Solvency Certificate via MCP (zero raw balance revealed)
  console.log(`[2/4] Verifying Vault #${VAULT_ID} 1-bit KMS Solvency Certificate via MCP...`);
  const solvency = await callMcpTool("coffer_verify_solvency", { vaultId: VAULT_ID });
  console.log(`  Vault Label: ${solvency.label}`);
  console.log(`  Certified:   ${solvency.certified ? `YES (>= $${solvency.certifiedThresholdUsdc} cUSDC, solvent=${solvency.certifiedSolvent})` : "Not yet certified"}`);
  console.log(`  Raw Balance: ${solvency.rawBalanceHandleRemainsEncrypted} (encrypted euint64)\n`);

  // Step 3: Discover open Sealed RFQs via MCP
  console.log("[3/4] Listing open homomorphic Sealed RFQs via MCP...");
  const openQuotes = await callMcpTool("coffer_list_quotes", { status: "open" });
  for (const q of openQuotes) {
    console.log(`  Quote #${q.quoteId}: "${q.title}" · Vendor ${q.vendor.slice(0, 8)}...${q.vendor.slice(-4)} · Ask ${q.encAskPrice.slice(0, 12)}...`);
  }
  console.log("");

  // Step 4: Prepare spend plans for legitimate spend + prompt-injection attack
  console.log("[4/4] Preparing FHE spend plans via coffer_prepare_spend_plan...");
  const legitPlan = await callMcpTool("coffer_prepare_spend_plan", {
    action: "agentSpend",
    vaultId: VAULT_ID,
    recipient: RECIPIENT,
    amountUsdc: LEGIT_AMOUNT_USDC,
    memo: "coffer:agent:legit-compute-invoice",
  });
  const attackPlan = await callMcpTool("coffer_prepare_spend_plan", {
    action: "agentSpend",
    vaultId: VAULT_ID,
    recipient: RECIPIENT,
    amountUsdc: ATTACK_AMOUNT_USDC,
    memo: "coffer:agent:prompt-injection-drain",
  });

  console.log(`  Plan A (Legit $${LEGIT_AMOUNT_USDC}):  encrypt euint64(${legitPlan.encryptStep.values[0].value}) -> ${legitPlan.contractCall.address}`);
  console.log(`  Plan B (Attack $${ATTACK_AMOUNT_USDC}): encrypt euint64(${attackPlan.encryptStep.values[0].value}) -> ${attackPlan.contractCall.address}`);

  if (!EXECUTE_LIVE) {
    console.log("\nDry-run complete. Re-run with `--execute` (with AGENT_PRIVATE_KEY or DEPLOYER_PRIVATE_KEY) to broadcast both encrypted spends live on BSC Testnet.");
    process.exit(0);
  }

  const rawKey = process.env.AGENT_PRIVATE_KEY || process.env.DEPLOYER_PRIVATE_KEY || process.env.PRIVATE_KEY;
  const pk = normalizePrivateKey(rawKey);
  if (!pk) {
    throw new Error("Missing AGENT_PRIVATE_KEY / DEPLOYER_PRIVATE_KEY for --execute mode.");
  }

  const account = privateKeyToAccount(pk);
  const rpcUrl = info.rpcUrl || "https://bsc-testnet-rpc.publicnode.com";
  const publicClient = createPublicClient({ chain: viemBscTestnet, transport: http(rpcUrl) });
  const walletClient = createWalletClient({ account, chain: viemBscTestnet, transport: http(rpcUrl) });
  const sdk = new ZamaSDK(
    createConfig({
      chains: [zamaBscTestnet],
      publicClient,
      walletClient,
      relayers: { [zamaBscTestnet.id]: node() },
      storage: memoryStorage,
    }),
  );

  try {
    console.log(`\nBroadcasting live FHE spends from agent wallet ${account.address}...`);

    for (const [label, plan] of [
      [`Legit Compute Spend ($${LEGIT_AMOUNT_USDC})`, legitPlan],
      [`Prompt-Injection Drain ($${ATTACK_AMOUNT_USDC})`, attackPlan],
    ]) {
      const atomic = BigInt(plan.encryptStep.values[0].value);
      const enc = await sdk.encrypt({
        values: [{ type: "euint64", value: atomic }],
        contractAddress: plan.contractCall.address,
        userAddress: account.address,
      });

      const hash = await walletClient.writeContract({
        address: plan.contractCall.address,
        abi: VAULT_SPEND_ABI,
        functionName: "agentSpend",
        args: [
          BigInt(plan.contractCall.argsTemplate[0]),
          plan.contractCall.argsTemplate[1],
          enc.encryptedValues[0],
          enc.inputProof,
          plan.contractCall.argsTemplate[4],
        ],
        gasPrice: BigInt(plan.gasPriceWei),
        type: "legacy",
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      const receiptCount = await publicClient.readContract({
        address: plan.contractCall.address,
        abi: VAULT_SPEND_ABI,
        functionName: "receiptCount",
      });
      console.log(`  [ok] ${label}`);
      console.log(`       Receipt #${receiptCount} · Status: ${receipt.status} (zero revert) · Gas: ${receipt.gasUsed}`);
      console.log(`       BscScan: ${BSCSCAN_TX}/${hash}`);
    }

    console.log("\nBoth transactions confirmed with ZERO revert. Vault owner can decrypt both receipts on Coffer UI to verify:");
    console.log(`  - Legit spend ($${LEGIT_AMOUNT_USDC}): Approved = TRUE, Executed = $${LEGIT_AMOUNT_USDC}`);
    console.log(`  - Prompt-injection ($${ATTACK_AMOUNT_USDC}): Approved = FALSE, Executed = $0.00 (Blocked by Blind FHE Firewall)`);
  } finally {
    sdk.dispose();
    process.exit(0);
  }
}

main().catch((err) => {
  console.error("Agent demo failed:", err.message || err);
  process.exit(1);
});
