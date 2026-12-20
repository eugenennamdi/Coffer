import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import {
  createPublicClient,
  createWalletClient,
  http,
  keccak256,
  toHex,
  parseAbi,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet as viemBscTestnet } from "viem/chains";
import { ZamaSDK, memoryStorage } from "@zama-fhe/sdk";
import { createConfig } from "@zama-fhe/sdk/viem";
import { node, bscTestnet as zamaBscTestnet } from "@zama-fhe/sdk/node";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const contractsDir = path.resolve(__dirname, "..");

dotenv.config({ path: path.join(contractsDir, ".env") });

const RPC_URL = "https://bsc-testnet-rpc.publicnode.com";
const GAS_PRICE = 1_000_000_000n; // 1 gwei legacy gas (mandatory on BSC Testnet publicnode)
const USDC = 1_000_000n;

const ADDRESSES = {
  chainId: 97,
  usdcMock: "0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC",
  cusdcMock: "0xbD875FBC6048461f703691793049Da082CeF9e78",
  cofferVault: "0xA5af77fb1ec81c1bb9026294Cc67f3D30eBc5128",
  cofferRfq: "0xAab3e27AFdeB4E9E28E9D9aFcE257DCffb2d9255",
  vaultDeployTx: "0x7f08f67ca074dfb33ecb775246b67af849cb9530fb446395614822e11432c8e9",
  rfqDeployTx: "0x1975db02fa4486671800c17409eeedeb02329244728a2c4ad8d9b371d1baf6b8",
};

const usdcAbi = parseAbi([
  "function mint(address to, uint256 amount) external",
  "function approve(address spender, uint256 amount) external returns (bool)",
  "function balanceOf(address account) external view returns (uint256)",
]);

const cusdcAbi = parseAbi([
  "function wrap(address to, uint256 amount) external",
  "function setOperator(address operator, uint48 until) external",
  "function isOperator(address holder, address spender) external view returns (bool)",
  "function confidentialBalanceOf(address account) external view returns (bytes32)",
]);

const vaultArtifact = JSON.parse(
  fs.readFileSync(path.join(contractsDir, "out/CofferVault.sol/CofferVault.json"), "utf8"),
);
const rfqArtifact = JSON.parse(
  fs.readFileSync(path.join(contractsDir, "out/CofferRFQ.sol/CofferRFQ.json"), "utf8"),
);

function normalizeKey(raw, name) {
  if (!raw) throw new Error(`Missing ${name} in contracts/.env`);
  return raw.startsWith("0x") ? raw : `0x${raw}`;
}

const ownerAccount = privateKeyToAccount(
  normalizeKey(process.env.DEPLOYER_PRIVATE_KEY || process.env.PRIVATE_KEY, "DEPLOYER_PRIVATE_KEY"),
);
const vendorAccount = privateKeyToAccount(
  normalizeKey(process.env.BOT2_PRIVATE_KEY || process.env.DEPLOYER_PRIVATE_KEY, "BOT2_PRIVATE_KEY"),
);

const publicClient = createPublicClient({
  chain: viemBscTestnet,
  transport: http(RPC_URL),
});

const ownerWallet = createWalletClient({
  account: ownerAccount,
  chain: viemBscTestnet,
  transport: http(RPC_URL),
});

const vendorWallet = createWalletClient({
  account: vendorAccount,
  chain: viemBscTestnet,
  transport: http(RPC_URL),
});

const ownerSdk = new ZamaSDK(
  createConfig({
    chains: [zamaBscTestnet],
    publicClient,
    walletClient: ownerWallet,
    relayers: { [zamaBscTestnet.id]: node() },
    storage: memoryStorage,
  }),
);

const vendorSdk = new ZamaSDK(
  createConfig({
    chains: [zamaBscTestnet],
    publicClient,
    walletClient: vendorWallet,
    relayers: { [zamaBscTestnet.id]: node() },
    storage: memoryStorage,
  }),
);

async function sendTx(wallet, label, params) {
  const hash = await wallet.writeContract({
    ...params,
    gasPrice: GAS_PRICE,
    type: "legacy",
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") {
    throw new Error(`Tx reverted for ${label}: ${hash}`);
  }
  console.log(`  [ok] ${label} -> ${hash} (gas ${receipt.gasUsed})`);
  return hash;
}

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function decryptPublicWithRetry(sdk, handle, maxAttempts = 12) {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await sdk.decryption.decryptPublicValues([handle]);
      return res;
    } catch (err) {
      if (attempt === maxAttempts) throw err;
      console.log(`  [wait] KMS public decrypt attempt ${attempt}/${maxAttempts} pending (${err.message?.slice(0, 80)})...`);
      await sleep(5000);
    }
  }
}

async function main() {
  console.log("=== Coffer BSC Testnet Live Seeding ===");
  console.log("Owner/Agent:", ownerAccount.address);
  console.log("Vendor:     ", vendorAccount.address);

  const existingVaults = await publicClient.readContract({
    address: ADDRESSES.cofferVault,
    abi: vaultArtifact.abi,
    functionName: "vaultCount",
  });
  if (existingVaults > 0n) {
    throw new Error(`Vault already seeded (vaultCount=${existingVaults}). Refusing duplicate seed.`);
  }

  const txs = {};

  // 1. Mint 1,000 USDCMock, approve, wrap 1:1 into cUSDCMock, and authorize CofferVault operator
  console.log("\n1. Minting & wrapping 1,000 real ERC-7984 cUSDC...");
  txs.mintUsdc = await sendTx(ownerWallet, "USDCMock.mint(1,000)", {
    address: ADDRESSES.usdcMock,
    abi: usdcAbi,
    functionName: "mint",
    args: [ownerAccount.address, 1000n * USDC],
  });
  txs.approveUsdc = await sendTx(ownerWallet, "USDCMock.approve(cUSDC, 1,000)", {
    address: ADDRESSES.usdcMock,
    abi: usdcAbi,
    functionName: "approve",
    args: [ADDRESSES.cusdcMock, 1000n * USDC],
  });
  txs.wrapCusdc = await sendTx(ownerWallet, "cUSDCMock.wrap(1,000)", {
    address: ADDRESSES.cusdcMock,
    abi: cusdcAbi,
    functionName: "wrap",
    args: [ownerAccount.address, 1000n * USDC],
  });

  const isOp = await publicClient.readContract({
    address: ADDRESSES.cusdcMock,
    abi: cusdcAbi,
    functionName: "isOperator",
    args: [ownerAccount.address, ADDRESSES.cofferVault],
  });
  if (!isOp) {
    txs.setCusdcOperator = await sendTx(ownerWallet, "cUSDCMock.setOperator(CofferVault)", {
      address: ADDRESSES.cusdcMock,
      abi: cusdcAbi,
      functionName: "setOperator",
      args: [ADDRESSES.cofferVault, 281474976710655], // max uint48
    });
  }

  // 2. Vault #1: Autonomous Compute Treasury ($500 cUSDC, 4-rule blind firewall)
  console.log("\n2. Creating & funding Vault #1 (Autonomous Compute Treasury)...");
  txs.createVault1 = await sendTx(ownerWallet, "createVaultWithOperator(#1)", {
    address: ADDRESSES.cofferVault,
    abi: vaultArtifact.abi,
    functionName: "createVaultWithOperator",
    args: ["Autonomous Compute Treasury", ADDRESSES.cofferRfq],
  });

  const dep1Enc = await ownerSdk.encrypt({
    values: [{ type: "euint64", value: 500n * USDC }],
    contractAddress: ADDRESSES.cofferVault,
    userAddress: ownerAccount.address,
  });
  txs.depositVault1 = await sendTx(ownerWallet, "deposit(vault #1, enc 500 cUSDC)", {
    address: ADDRESSES.cofferVault,
    abi: vaultArtifact.abi,
    functionName: "deposit",
    args: [1n, dep1Enc.encryptedValues[0], dep1Enc.inputProof],
  });

  const pol1Enc = await ownerSdk.encrypt({
    values: [
      { type: "euint64", value: 25n * USDC },  // perTxLimit: $25
      { type: "euint64", value: 100n * USDC }, // epochLimit: $100 / 24h
      { type: "euint64", value: 300n * USDC }, // totalAllowance: $300
      { type: "euint64", value: 200n * USDC }, // minTreasuryFloor: $200
    ],
    contractAddress: ADDRESSES.cofferVault,
    userAddress: ownerAccount.address,
  });
  txs.setPolicyVault1 = await sendTx(ownerWallet, "setAgentPolicy(vault #1, 4 encrypted caps)", {
    address: ADDRESSES.cofferVault,
    abi: vaultArtifact.abi,
    functionName: "setAgentPolicy",
    args: [
      1n,
      ownerAccount.address,
      86400n,
      true,
      pol1Enc.encryptedValues[0],
      pol1Enc.encryptedValues[1],
      pol1Enc.encryptedValues[2],
      pol1Enc.encryptedValues[3],
      pol1Enc.inputProof,
    ],
  });

  // 3. Live Encrypted Receipts on Vault #1 (1 approved + 1 live blocked prompt-injection attack!)
  console.log("\n3. Executing live agent spend + live prompt-injection drain attack...");
  const spendOkEnc = await ownerSdk.encrypt({
    values: [{ type: "euint64", value: 18_500_000n }], // $18.50
    contractAddress: ADDRESSES.cofferVault,
    userAddress: ownerAccount.address,
  });
  txs.receipt1Approved = await sendTx(ownerWallet, "agentSpend #1 (enc $18.50 -> approved)", {
    address: ADDRESSES.cofferVault,
    abi: vaultArtifact.abi,
    functionName: "agentSpend",
    args: [
      1n,
      vendorAccount.address,
      spendOkEnc.encryptedValues[0],
      spendOkEnc.inputProof,
      keccak256(toHex("coffer:h100-inference-batch-01")),
    ],
  });

  const attackEnc = await ownerSdk.encrypt({
    values: [{ type: "euint64", value: 450n * USDC }], // $450 adversarial drain (> $25 hidden cap!)
    contractAddress: ADDRESSES.cofferVault,
    userAddress: ownerAccount.address,
  });
  txs.receipt2BlockedAttack = await sendTx(ownerWallet, "agentSpend #2 (enc $450 prompt-injection -> oblivious 0)", {
    address: ADDRESSES.cofferVault,
    abi: vaultArtifact.abi,
    functionName: "agentSpend",
    args: [
      1n,
      vendorAccount.address,
      attackEnc.encryptedValues[0],
      attackEnc.inputProof,
      keccak256(toHex("coffer:prompt-injection-drain-attempt")),
    ],
  });

  // 4. Vault #2: Institutional OTC Desk ($300 cUSDC)
  console.log("\n4. Creating & funding Vault #2 (Institutional OTC Desk)...");
  txs.createVault2 = await sendTx(ownerWallet, "createVaultWithOperator(#2)", {
    address: ADDRESSES.cofferVault,
    abi: vaultArtifact.abi,
    functionName: "createVaultWithOperator",
    args: ["Institutional OTC Desk", ADDRESSES.cofferRfq],
  });
  const dep2Enc = await ownerSdk.encrypt({
    values: [{ type: "euint64", value: 300n * USDC }],
    contractAddress: ADDRESSES.cofferVault,
    userAddress: ownerAccount.address,
  });
  txs.depositVault2 = await sendTx(ownerWallet, "deposit(vault #2, enc 300 cUSDC)", {
    address: ADDRESSES.cofferVault,
    abi: vaultArtifact.abi,
    functionName: "deposit",
    args: [2n, dep2Enc.encryptedValues[0], dep2Enc.inputProof],
  });
  const pol2Enc = await ownerSdk.encrypt({
    values: [
      { type: "euint64", value: 50n * USDC },
      { type: "euint64", value: 150n * USDC },
      { type: "euint64", value: 250n * USDC },
      { type: "euint64", value: 100n * USDC },
    ],
    contractAddress: ADDRESSES.cofferVault,
    userAddress: ownerAccount.address,
  });
  txs.setPolicyVault2 = await sendTx(ownerWallet, "setAgentPolicy(vault #2, 4 encrypted caps)", {
    address: ADDRESSES.cofferVault,
    abi: vaultArtifact.abi,
    functionName: "setAgentPolicy",
    args: [
      2n,
      ownerAccount.address,
      86400n,
      true,
      pol2Enc.encryptedValues[0],
      pol2Enc.encryptedValues[1],
      pol2Enc.encryptedValues[2],
      pol2Enc.encryptedValues[3],
      pol2Enc.inputProof,
    ],
  });

  // 5. Sealed RFQs (1 live settled midpoint showcase + 2 active open RFQs for judges!)
  console.log("\n5. Posting & settling live Sealed Midpoint RFQ + 2 active Open RFQs...");
  const q1AskEnc = await vendorSdk.encrypt({
    values: [{ type: "euint64", value: 16n * USDC }], // vendor ask: $16
    contractAddress: ADDRESSES.cofferRfq,
    userAddress: vendorAccount.address,
  });
  txs.createQuote1 = await sendTx(vendorWallet, "createQuote #1 (ask enc $16)", {
    address: ADDRESSES.cofferRfq,
    abi: rfqArtifact.abi,
    functionName: "createQuote",
    args: [
      1n,
      86400n * 7n,
      "NVIDIA H200 Burst — 50M Tokens",
      "Dedicated confidential inference cluster burst settlement.",
      keccak256(toHex("coffer:rfq:h200-burst-50m")),
      q1AskEnc.encryptedValues[0],
      q1AskEnc.inputProof,
    ],
  });

  const q1BidEnc = await ownerSdk.encrypt({
    values: [{ type: "euint64", value: 24n * USDC }], // buyer maxBid: $24 -> midpoint = $20!
    contractAddress: ADDRESSES.cofferRfq,
    userAddress: ownerAccount.address,
  });
  txs.fillQuote1 = await sendTx(ownerWallet, "fillQuote #1 (maxBid enc $24 -> midpoint $20)", {
    address: ADDRESSES.cofferRfq,
    abi: rfqArtifact.abi,
    functionName: "fillQuote",
    args: [1n, 1n, q1BidEnc.encryptedValues[0], q1BidEnc.inputProof],
  });

  const q2AskEnc = await vendorSdk.encrypt({
    values: [{ type: "euint64", value: 12n * USDC }], // open ask: $12
    contractAddress: ADDRESSES.cofferRfq,
    userAddress: vendorAccount.address,
  });
  txs.createQuote2 = await sendTx(vendorWallet, "createQuote #2 (open RFQ, 30d TTL)", {
    address: ADDRESSES.cofferRfq,
    abi: rfqArtifact.abi,
    functionName: "createQuote",
    args: [
      0n,
      86400n * 30n,
      "Dedicated Inference Cluster (24h SLA)",
      "Private 8x H100 inference reservation with sealed clearing price. Open to any Coffer vault.",
      keccak256(toHex("coffer:rfq:h100-sla-24h")),
      q2AskEnc.encryptedValues[0],
      q2AskEnc.inputProof,
    ],
  });

  const q3AskEnc = await vendorSdk.encrypt({
    values: [{ type: "euint64", value: 18n * USDC }], // open ask: $18
    contractAddress: ADDRESSES.cofferRfq,
    userAddress: vendorAccount.address,
  });
  txs.createQuote3 = await sendTx(vendorWallet, "createQuote #3 (open RFQ, 30d TTL)", {
    address: ADDRESSES.cofferRfq,
    abi: rfqArtifact.abi,
    functionName: "createQuote",
    args: [
      0n,
      86400n * 30n,
      "Proprietary Alpha Feed — Institutional Seat",
      "Real-time low-latency market intelligence stream with sealed reserve ask. Open to any Coffer vault.",
      keccak256(toHex("coffer:rfq:alpha-feed-seat")),
      q3AskEnc.encryptedValues[0],
      q3AskEnc.inputProof,
    ],
  });

  // 6. Live 1-Bit KMS Solvency Certificate on Vault #1 (>= $250 cUSDC while balance = $461.50 cUSDC)
  console.log("\n6. Requesting & finalizing live 1-Bit Zama KMS Solvency Certificate on Vault #1...");
  txs.requestSolvency1 = await sendTx(ownerWallet, "requestSolvencyProof(vault #1, $250 threshold)", {
    address: ADDRESSES.cofferVault,
    abi: vaultArtifact.abi,
    functionName: "requestSolvencyProof",
    args: [1n, 250n * USDC],
  });

  const v1Before = await publicClient.readContract({
    address: ADDRESSES.cofferVault,
    abi: vaultArtifact.abi,
    functionName: "getVault",
    args: [1n],
  });
  const solventHandle = v1Before.pendingSolventHandle;
  console.log("  Solvent ebool handle:", solventHandle);

  // Give Zama coprocessor a moment to compute the handle before KMS threshold public decrypt
  await sleep(6000);
  const pubDec = await decryptPublicWithRetry(ownerSdk, solventHandle);
  const clearSolvent = Boolean(pubDec.clearValues[solventHandle]);
  console.log("  Zama KMS clearSolvent:", clearSolvent);

  txs.finalizeSolvency1 = await sendTx(ownerWallet, "finalizeSolvencyProof(vault #1, KMS verified)", {
    address: ADDRESSES.cofferVault,
    abi: vaultArtifact.abi,
    functionName: "finalizeSolvencyProof",
    args: [1n, clearSolvent, pubDec.decryptionProof],
  });

  // 7. Live verification via on-chain reads + real Zama EIP-712 user decryption
  console.log("\n7. Verifying live on-chain state & Zama KMS user decryption...");
  const [v1, r1, r2, q1] = await Promise.all([
    publicClient.readContract({ address: ADDRESSES.cofferVault, abi: vaultArtifact.abi, functionName: "getVault", args: [1n] }),
    publicClient.readContract({ address: ADDRESSES.cofferVault, abi: vaultArtifact.abi, functionName: "getReceipt", args: [1n] }),
    publicClient.readContract({ address: ADDRESSES.cofferVault, abi: vaultArtifact.abi, functionName: "getReceipt", args: [2n] }),
    publicClient.readContract({ address: ADDRESSES.cofferRfq, abi: rfqArtifact.abi, functionName: "getQuote", args: [1n] }),
  ]);

  console.log("  Vault #1 certifiedSolvent:", v1.certifiedSolvent, "threshold:", Number(v1.certifiedThreshold) / 1e6, "cUSDC");

  await sleep(4000);
  const decrypted = await ownerSdk.decryption.decryptValues([
    { encryptedValue: v1.encBalance, contractAddress: ADDRESSES.cofferVault },
    { encryptedValue: r1.encExecuted, contractAddress: ADDRESSES.cofferVault },
    { encryptedValue: r1.encApproved, contractAddress: ADDRESSES.cofferVault },
    { encryptedValue: r2.encRequested, contractAddress: ADDRESSES.cofferVault },
    { encryptedValue: r2.encExecuted, contractAddress: ADDRESSES.cofferVault },
    { encryptedValue: r2.encApproved, contractAddress: ADDRESSES.cofferVault },
    { encryptedValue: q1.encCleared, contractAddress: ADDRESSES.cofferRfq },
    { encryptedValue: q1.encClearedPrice, contractAddress: ADDRESSES.cofferRfq },
  ]);

  const summary = {
    vault1Balance: Number(decrypted[v1.encBalance]) / 1e6,
    receipt1Executed: Number(decrypted[r1.encExecuted]) / 1e6,
    receipt1Approved: Boolean(decrypted[r1.encApproved]),
    receipt2Requested: Number(decrypted[r2.encRequested]) / 1e6,
    receipt2Executed: Number(decrypted[r2.encExecuted]) / 1e6,
    receipt2Approved: Boolean(decrypted[r2.encApproved]),
    quote1Cleared: Boolean(decrypted[q1.encCleared]),
    quote1ClearedPrice: Number(decrypted[q1.encClearedPrice]) / 1e6,
  };
  console.log("  Live KMS Decrypted Verification:", summary);

  // 8. Save public deployment & seed manifest (zero secrets!)
  const manifest = {
    network: "bnb-smart-chain-testnet",
    chainId: 97,
    rpcUrl: RPC_URL,
    relayerUrl: "https://relayer.testnet.zama.org",
    deployedAt: new Date().toISOString(),
    deployer: ownerAccount.address,
    demoVendor: vendorAccount.address,
    contracts: {
      USDCMock: ADDRESSES.usdcMock,
      cUSDCMock: ADDRESSES.cusdcMock,
      CofferVault: ADDRESSES.cofferVault,
      CofferRFQ: ADDRESSES.cofferRfq,
    },
    verification: {
      bscScanVault: `https://testnet.bscscan.com/address/${ADDRESSES.cofferVault}#code`,
      bscScanRfq: `https://testnet.bscscan.com/address/${ADDRESSES.cofferRfq}#code`,
      sourcifyVault: `https://sourcify.dev/#/lookup/${ADDRESSES.cofferVault}`,
      sourcifyRfq: `https://sourcify.dev/#/lookup/${ADDRESSES.cofferRfq}`,
    },
    deployTxs: {
      CofferVault: ADDRESSES.vaultDeployTx,
      CofferRFQ: ADDRESSES.rfqDeployTx,
    },
    seedTxs: txs,
    seededDemoState: {
      vaults: [
        { vaultId: 1, label: "Autonomous Compute Treasury", certifiedThresholdUsdc: 250, certifiedSolvent: v1.certifiedSolvent },
        { vaultId: 2, label: "Institutional OTC Desk" },
      ],
      receipts: [
        { receiptId: 1, vaultId: 1, kind: "approved-spend", verifiedDecrypted: { executedUsdc: summary.receipt1Executed, approved: summary.receipt1Approved } },
        { receiptId: 2, vaultId: 1, kind: "blocked-prompt-injection", verifiedDecrypted: { requestedUsdc: summary.receipt2Requested, executedUsdc: summary.receipt2Executed, approved: summary.receipt2Approved } },
        { receiptId: 3, vaultId: 1, kind: "rfq-midpoint-settlement", verifiedDecrypted: { clearedPriceUsdc: summary.quote1ClearedPrice, cleared: summary.quote1Cleared } },
      ],
      quotes: [
        { quoteId: 1, title: "NVIDIA H200 Burst — 50M Tokens", status: "settled", clearedMidpointUsdc: summary.quote1ClearedPrice },
        { quoteId: 2, title: "Dedicated Inference Cluster (24h SLA)", status: "open", vaultScope: 0 },
        { quoteId: 3, title: "Proprietary Alpha Feed — Institutional Seat", status: "open", vaultScope: 0 },
      ],
    },
  };

  fs.mkdirSync(path.join(contractsDir, "deployments"), { recursive: true });
  const manifestPath = path.join(contractsDir, "deployments/bsc-testnet.json");
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
  console.log("\nSaved deployment manifest:", manifestPath);
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exitCode = 1;
  })
  .finally(() => {
    ownerSdk.dispose();
    vendorSdk.dispose();
    process.exit(process.exitCode ?? 0);
  });
