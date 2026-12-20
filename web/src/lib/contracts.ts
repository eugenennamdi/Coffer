export const BSC_TESTNET_CHAIN_ID = 97 as const;
export const BSC_TESTNET_RPC_URL =
  process.env.NEXT_PUBLIC_BSC_TESTNET_RPC_URL || "https://bsc-testnet-rpc.publicnode.com";
export const BSC_TESTNET_RPC_FALLBACKS = [
  BSC_TESTNET_RPC_URL,
  "https://data-seed-prebsc-1-s1.bnbchain.org:8545",
  "https://data-seed-prebsc-2-s1.bnbchain.org:8545",
  "https://bsc-testnet.drpc.org",
] as const;
export const ZAMA_TESTNET_RELAYER_URL = "https://relayer.testnet.zama.org";
export const BSCSCAN_TESTNET_URL = "https://testnet.bscscan.com";
export const TBNB_FAUCET_URL = "https://www.bnbchain.org/en/testnet-faucet";

// BSC Testnet publicnode reports 0 gwei EIP-1559 base fee; always quote 1 gwei legacy gas
export const BSC_TESTNET_GAS_PRICE = 1_000_000_000n;
export const MAX_UINT48 = 281474976710655;
export const USDC_DECIMALS = 6;
export const USDC_UNIT = 1_000_000n;

export const CONTRACTS = {
  cofferVault: (process.env.NEXT_PUBLIC_COFFER_VAULT_ADDRESS ||
    "0xA5af77fb1ec81c1bb9026294Cc67f3D30eBc5128") as `0x${string}`,
  cofferRfq: (process.env.NEXT_PUBLIC_COFFER_RFQ_ADDRESS ||
    "0xAab3e27AFdeB4E9E28E9D9aFcE257DCffb2d9255") as `0x${string}`,
  cusdcMock: "0xbD875FBC6048461f703691793049Da082CeF9e78" as `0x${string}`,
  usdcMock: "0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC" as `0x${string}`,
  zamaAcl: "0x9Adac873Ae2f737AF011f0778305Cff0B220ac36" as `0x${string}`,
  zamaExecutor: "0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08" as `0x${string}`,
  zamaInputVerifier: "0xDd378841F0125656b97818d9d371e1027Df4c424" as `0x${string}`,
  zamaKmsVerifier: "0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB" as `0x${string}`,
  demoOwner: "0x1d1d2baD9f532220ab143798940bdC7B0b26cAdD" as `0x${string}`,
  demoVendor: "0xEAB2172F7e919B2A4590813b531871618ceB40E5" as `0x${string}`,
} as const;

export const VERIFICATION_LINKS = {
  bscScanVault: `${BSCSCAN_TESTNET_URL}/address/${CONTRACTS.cofferVault}#code`,
  bscScanRfq: `${BSCSCAN_TESTNET_URL}/address/${CONTRACTS.cofferRfq}#code`,
  sourcifyVault: `https://sourcify.dev/#/lookup/${CONTRACTS.cofferVault}`,
  sourcifyRfq: `https://sourcify.dev/#/lookup/${CONTRACTS.cofferRfq}`,
  livePromptInjectionTx: `${BSCSCAN_TESTNET_URL}/tx/0xba12e0cb1d8d3e8e6b2a443dfc261666cc8dc5409a1b64ae013e65b39d47b4dc`,
  liveMidpointRfqTx: `${BSCSCAN_TESTNET_URL}/tx/0x28f909705424ed1c0d5c8f93e76a568d420cf362df35614ad41b4b42441ec02a`,
  liveSolvencyFinalizeTx: `${BSCSCAN_TESTNET_URL}/tx/0x7131c858b59cdb191f8e853b9babd3f9958ad6da486b0d9fb12b79e779a895eb`,
} as const;

export interface SeededReceiptMeta {
  title: string;
  summary: string;
  outcomeBadge: string;
  outcomeTone: "green" | "red" | "blue";
  txHash: `0x${string}`;
}

export const SEEDED_RECEIPT_CONTEXT: Record<number, SeededReceiptMeta> = {
  1: {
    title: "Approved Compute Spend",
    summary: "Legitimate $18.50 cUSDC agent payment within Vault #1's hidden $25 per-tx guardrail.",
    outcomeBadge: "KMS Seed Verified · $18.50 Executed",
    outcomeTone: "green",
    txHash: "0x36ec25d5a1849514bf349daa88e5ca7141fc09a3b33db0582bc22d729ae81b00",
  },
  2: {
    title: "Blocked Prompt-Injection Drain ($450)",
    summary:
      "Adversarial $450.00 drain exceeded Vault #1's hidden $25 cap — zero revert, encrypted $0.00 transferred.",
    outcomeBadge: "KMS Seed Verified · $0.00 Blocked",
    outcomeTone: "red",
    txHash: "0xba12e0cb1d8d3e8e6b2a443dfc261666cc8dc5409a1b64ae013e65b39d47b4dc",
  },
  3: {
    title: "Sealed RFQ #1 Midpoint Settlement",
    summary: "Vendor ask ($16) + Agent max bid ($24) cleared homomorphically at exact $20.00 midpoint.",
    outcomeBadge: "KMS Seed Verified · $20.00 Midpoint",
    outcomeTone: "blue",
    txHash: "0x28f909705424ed1c0d5c8f93e76a568d420cf362df35614ad41b4b42441ec02a",
  },
};

export const MEASURED_HCU_BENCHMARKS = [
  {
    operation: "deposit()",
    measuredTx: 693_064,
    targetTx: 1_200_000,
    zamaTxCap: 20_000_000,
    measuredDepth: 369_000,
    zamaDepthCap: 5_000_000,
    notes: "Includes ERC-7984 silent-zero transferFrom + balance add",
  },
  {
    operation: "withdraw()",
    measuredTx: 900_064,
    targetTx: 1_200_000,
    zamaTxCap: 20_000_000,
    measuredDepth: 576_000,
    zamaDepthCap: 5_000_000,
    notes: "Oblivious balance check + select + ERC-7984 transfer",
  },
  {
    operation: "setAgentPolicy()",
    measuredTx: 32,
    targetTx: 800_000,
    zamaTxCap: 20_000_000,
    measuredDepth: 32,
    zamaDepthCap: 5_000_000,
    notes: "4 encrypted caps batched in 1 ZK input proof",
  },
  {
    operation: "agentSpend()",
    measuredTx: 2_427_096,
    targetTx: 2_500_000,
    zamaTxCap: 20_000_000,
    measuredDepth: 813_000,
    zamaDepthCap: 5_000_000,
    notes: "Overflow-safe 4-rule blind FHE firewall + ERC-7984 transfer",
  },
  {
    operation: "fillQuote()",
    measuredTx: 2_923_096,
    targetTx: 4_000_000,
    zamaTxCap: 20_000_000,
    measuredDepth: 1_098_000,
    zamaDepthCap: 5_000_000,
    notes: "Overflow-free midpoint + 4-rule firewall + atomic ERC-7984",
  },
  {
    operation: "requestSolvencyProof()",
    measuredTx: 116_000,
    targetTx: 500_000,
    zamaTxCap: 20_000_000,
    measuredDepth: 116_000,
    zamaDepthCap: 5_000_000,
    notes: "Single scalar FHE.ge(encBalance, threshold) -> 1-bit ebool",
  },
] as const;

export const CONTRACT_BYTECODE_SIZES = [
  { contract: "CofferVault.sol", runtimeBytes: 14_193, initcodeBytes: 15_067, limitBytes: 24_576 },
  { contract: "CofferRFQ.sol", runtimeBytes: 8_435, initcodeBytes: 9_301, limitBytes: 24_576 },
] as const;

export function txExplorerUrl(hash: string): string {
  return `${BSCSCAN_TESTNET_URL}/tx/${hash}`;
}

export function addressExplorerUrl(addr: string): string {
  return `${BSCSCAN_TESTNET_URL}/address/${addr}`;
}
