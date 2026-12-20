import { createPublicClient, fallback, http } from "viem";
import { bscTestnet } from "viem/chains";
import { COFFER_RFQ_ABI, COFFER_VAULT_ABI } from "./abis";
import {
  BSC_TESTNET_CHAIN_ID,
  BSC_TESTNET_RPC_FALLBACKS,
  BSC_TESTNET_RPC_URL,
  CONTRACTS,
  ZAMA_TESTNET_RELAYER_URL,
} from "./contracts";

export const bscPublicClient = createPublicClient({
  chain: bscTestnet,
  transport: fallback(
    Array.from(new Set(BSC_TESTNET_RPC_FALLBACKS)).map((url) =>
      http(url, { timeout: 8_000, retryCount: 2, retryDelay: 300 }),
    ),
  ),
});

export interface SerializedVault {
  vaultId: number;
  owner: `0x${string}`;
  active: boolean;
  receiptCount: number;
  createdAt: number;
  label: string;
  encBalance: `0x${string}`;
  encTotalSpent: `0x${string}`;
  solvencyPending: boolean;
  pendingThreshold: string;
  pendingSolventHandle: `0x${string}`;
  certifiedThreshold: string;
  certifiedSolvent: boolean;
  certifiedAt: number;
  rfqOperatorApproved: boolean;
  agents: `0x${string}`[];
  receiptIds: number[];
}

export interface SerializedReceipt {
  receiptId: number;
  vaultId: number;
  agent: `0x${string}`;
  recipient: `0x${string}`;
  timestamp: number;
  memoHash: `0x${string}`;
  encRequested: `0x${string}`;
  encExecuted: `0x${string}`;
  encApproved: `0x${string}`;
}

export interface SerializedAgentPolicy {
  vaultId: number;
  agent: `0x${string}`;
  enabled: boolean;
  revealStatusToAgent: boolean;
  epochDuration: number;
  currentEpochId: number;
  encPerTxLimit: `0x${string}`;
  encEpochLimit: `0x${string}`;
  encTotalAllowance: `0x${string}`;
  encMinTreasuryFloor: `0x${string}`;
  encSpentInEpoch: `0x${string}`;
  encSpentTotal: `0x${string}`;
}

export interface SerializedQuote {
  quoteId: number;
  vaultId: number;
  filledVaultId: number;
  receiptId: number;
  vendor: `0x${string}`;
  filledBy: `0x${string}`;
  createdAt: number;
  expiresAt: number;
  settledAt: number;
  settled: boolean;
  cancelled: boolean;
  title: string;
  summary: string;
  specHash: `0x${string}`;
  encAskPrice: `0x${string}`;
  encMaxBid: `0x${string}`;
  encClearedPrice: `0x${string}`;
  encCleared: `0x${string}`;
}

export async function fetchVaultDetail(vaultId: number): Promise<SerializedVault | null> {
  if (!Number.isInteger(vaultId) || vaultId <= 0) return null;
  const id = BigInt(vaultId);
  const [v, rfqApproved, agents, receiptIds] = await Promise.all([
    bscPublicClient.readContract({
      address: CONTRACTS.cofferVault,
      abi: COFFER_VAULT_ABI,
      functionName: "getVault",
      args: [id],
    }),
    bscPublicClient.readContract({
      address: CONTRACTS.cofferVault,
      abi: COFFER_VAULT_ABI,
      functionName: "rfqOperators",
      args: [id, CONTRACTS.cofferRfq],
    }),
    bscPublicClient.readContract({
      address: CONTRACTS.cofferVault,
      abi: COFFER_VAULT_ABI,
      functionName: "getVaultAgents",
      args: [id],
    }),
    bscPublicClient.readContract({
      address: CONTRACTS.cofferVault,
      abi: COFFER_VAULT_ABI,
      functionName: "getVaultReceiptIds",
      args: [id],
    }),
  ]);

  if (!v.active) return null;
  return {
    vaultId,
    owner: v.owner,
    active: v.active,
    receiptCount: Number(v.receiptCount),
    createdAt: Number(v.createdAt),
    label: v.label,
    encBalance: v.encBalance,
    encTotalSpent: v.encTotalSpent,
    solvencyPending: v.solvencyPending,
    pendingThreshold: v.pendingThreshold.toString(),
    pendingSolventHandle: v.pendingSolventHandle,
    certifiedThreshold: v.certifiedThreshold.toString(),
    certifiedSolvent: v.certifiedSolvent,
    certifiedAt: Number(v.certifiedAt),
    rfqOperatorApproved: Boolean(rfqApproved),
    agents: [...agents],
    receiptIds: receiptIds.map((r) => Number(r)),
  };
}

export async function fetchReceiptDetail(receiptId: number): Promise<SerializedReceipt | null> {
  if (!Number.isInteger(receiptId) || receiptId <= 0) return null;
  const r = await bscPublicClient.readContract({
    address: CONTRACTS.cofferVault,
    abi: COFFER_VAULT_ABI,
    functionName: "getReceipt",
    args: [BigInt(receiptId)],
  });
  if (r.receiptId === 0n) return null;
  return {
    receiptId: Number(r.receiptId),
    vaultId: Number(r.vaultId),
    agent: r.agent,
    recipient: r.recipient,
    timestamp: Number(r.timestamp),
    memoHash: r.memoHash,
    encRequested: r.encRequested,
    encExecuted: r.encExecuted,
    encApproved: r.encApproved,
  };
}

export async function fetchAgentPolicy(vaultId: number, agent: `0x${string}`): Promise<SerializedAgentPolicy> {
  const p = await bscPublicClient.readContract({
    address: CONTRACTS.cofferVault,
    abi: COFFER_VAULT_ABI,
    functionName: "getAgentPolicy",
    args: [BigInt(vaultId), agent],
  });
  return {
    vaultId,
    agent,
    enabled: p.enabled,
    revealStatusToAgent: p.revealStatusToAgent,
    epochDuration: Number(p.epochDuration),
    currentEpochId: Number(p.currentEpochId),
    encPerTxLimit: p.encPerTxLimit,
    encEpochLimit: p.encEpochLimit,
    encTotalAllowance: p.encTotalAllowance,
    encMinTreasuryFloor: p.encMinTreasuryFloor,
    encSpentInEpoch: p.encSpentInEpoch,
    encSpentTotal: p.encSpentTotal,
  };
}

export async function fetchQuoteDetail(quoteId: number): Promise<SerializedQuote | null> {
  if (!Number.isInteger(quoteId) || quoteId <= 0) return null;
  const q = await bscPublicClient.readContract({
    address: CONTRACTS.cofferRfq,
    abi: COFFER_RFQ_ABI,
    functionName: "getQuote",
    args: [BigInt(quoteId)],
  });
  if (q.quoteId === 0n) return null;
  return {
    quoteId: Number(q.quoteId),
    vaultId: Number(q.vaultId),
    filledVaultId: Number(q.filledVaultId),
    receiptId: Number(q.receiptId),
    vendor: q.vendor,
    filledBy: q.filledBy,
    createdAt: Number(q.createdAt),
    expiresAt: Number(q.expiresAt),
    settledAt: Number(q.settledAt),
    settled: q.settled,
    cancelled: q.cancelled,
    title: q.title,
    summary: q.summary,
    specHash: q.specHash,
    encAskPrice: q.encAskPrice,
    encMaxBid: q.encMaxBid,
    encClearedPrice: q.encClearedPrice,
    encCleared: q.encCleared,
  };
}

// ponytail: lightweight in-memory last-good snapshot fallback (single-node process scope; replace with Redis/KV for multi-region failover)
let lastGoodSnapshot: Awaited<ReturnType<typeof fetchProtocolSnapshotLive>> | null = null;

async function fetchProtocolSnapshotLive(maxItems = 25) {
  const [vaultCountRaw, receiptCountRaw, quoteCountRaw] = await Promise.all([
    bscPublicClient.readContract({
      address: CONTRACTS.cofferVault,
      abi: COFFER_VAULT_ABI,
      functionName: "vaultCount",
    }),
    bscPublicClient.readContract({
      address: CONTRACTS.cofferVault,
      abi: COFFER_VAULT_ABI,
      functionName: "receiptCount",
    }),
    bscPublicClient.readContract({
      address: CONTRACTS.cofferRfq,
      abi: COFFER_RFQ_ABI,
      functionName: "quoteCount",
    }),
  ]);

  const vaultCount = Number(vaultCountRaw);
  const receiptCount = Number(receiptCountRaw);
  const quoteCount = Number(quoteCountRaw);

  const vaultStart = Math.max(1, vaultCount - maxItems + 1);
  const receiptStart = Math.max(1, receiptCount - maxItems + 1);
  const quoteStart = Math.max(1, quoteCount - maxItems + 1);

  const [vaultsRaw, receiptsRaw, quotesRaw] = await Promise.all([
    Promise.all(
      Array.from({ length: Math.max(0, vaultCount - vaultStart + 1) }, (_, idx) => fetchVaultDetail(vaultStart + idx)),
    ),
    Promise.all(
      Array.from({ length: Math.max(0, receiptCount - receiptStart + 1) }, (_, idx) =>
        fetchReceiptDetail(receiptStart + idx),
      ),
    ),
    Promise.all(
      Array.from({ length: Math.max(0, quoteCount - quoteStart + 1) }, (_, idx) => fetchQuoteDetail(quoteStart + idx)),
    ),
  ]);

  return {
    protocol: "Coffer",
    network: "BNB Smart Chain Testnet",
    chainId: BSC_TESTNET_CHAIN_ID,
    rpcUrl: BSC_TESTNET_RPC_URL,
    relayerUrl: ZAMA_TESTNET_RELAYER_URL,
    contracts: CONTRACTS,
    counts: {
      vaults: vaultCount,
      receipts: receiptCount,
      quotes: quoteCount,
    },
    vaults: vaultsRaw.filter((v): v is SerializedVault => v !== null),
    receipts: receiptsRaw.filter((r): r is SerializedReceipt => r !== null).reverse(),
    quotes: quotesRaw.filter((q): q is SerializedQuote => q !== null).reverse(),
  };
}

export async function fetchProtocolSnapshot(maxItems = 25) {
  try {
    const snap = await fetchProtocolSnapshotLive(maxItems);
    lastGoodSnapshot = snap;
    return snap;
  } catch (err) {
    if (lastGoodSnapshot) return lastGoodSnapshot;
    console.error("[Coffer] All BSC Testnet RPCs unreachable during SSR:", err);
    return {
      protocol: "Coffer",
      network: "BNB Smart Chain Testnet",
      chainId: BSC_TESTNET_CHAIN_ID,
      rpcUrl: BSC_TESTNET_RPC_URL,
      relayerUrl: ZAMA_TESTNET_RELAYER_URL,
      contracts: CONTRACTS,
      counts: { vaults: 0, receipts: 0, quotes: 0 },
      vaults: [] as SerializedVault[],
      receipts: [] as SerializedReceipt[],
      quotes: [] as SerializedQuote[],
    };
  }
}
