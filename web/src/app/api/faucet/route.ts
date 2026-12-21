import { NextResponse, type NextRequest } from "next/server";
import {
  createPublicClient,
  createWalletClient,
  fallback,
  formatEther,
  getAddress,
  http,
  isAddress,
  recoverMessageAddress,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import {
  BSC_TESTNET_CHAIN_ID,
  BSC_TESTNET_GAS_PRICE,
  BSC_TESTNET_RPC_FALLBACKS,
  addressExplorerUrl,
  txExplorerUrl,
} from "@/lib/contracts";
import {
  FAUCET_CLAIM_TBNB,
  FAUCET_CLAIM_WEI,
  FAUCET_COOLDOWN_MS,
  FAUCET_MAX_RECIPIENT_WEI,
  FaucetRateLimiter,
  buildFaucetClaimMessage,
  extractTrustedClientIp,
  isAllowedFaucetOrigin,
  isChallengeTimestampFresh,
} from "@/lib/faucet";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GAS_BUFFER_WEI = 100_000n * BSC_TESTNET_GAS_PRICE;
const INFO_CACHE_TTL_MS = 15_000;

const transport = fallback(
  Array.from(new Set(BSC_TESTNET_RPC_FALLBACKS)).map((url) =>
    http(url, { timeout: 8_000, retryCount: 1, retryDelay: 250 }),
  ),
);

const publicClient = createPublicClient({
  chain: bscTestnet,
  transport,
});

function getDispenserAccount() {
  const rawKey = process.env.FAUCET_PRIVATE_KEY?.trim();
  if (!rawKey) return null;
  const normalized = rawKey.startsWith("0x") ? rawKey : `0x${rawKey}`;
  if (!/^0x[0-9a-fA-F]{64}$/.test(normalized)) return null;
  return privateKeyToAccount(normalized as `0x${string}`);
}

const rateLimiter = new FaucetRateLimiter(FAUCET_COOLDOWN_MS, {
  ipDailyCap: 8,
  globalDailyCap: 100,
});

let sendQueue: Promise<unknown> = Promise.resolve();
let infoCache: {
  at: number;
  payload: Record<string, unknown>;
} | null = null;

async function readFaucetInfo() {
  const account = getDispenserAccount();
  if (!account) {
    return {
      enabled: false,
      claimAmountTbnb: FAUCET_CLAIM_TBNB,
      cooldownHours: Math.round(FAUCET_COOLDOWN_MS / 3_600_000),
    };
  }
  const balance = await publicClient.getBalance({ address: account.address });
  const availableClaims = Number(balance / (FAUCET_CLAIM_WEI + GAS_BUFFER_WEI));
  return {
    enabled: true,
    dispenser: account.address,
    balanceTbnb: Number(formatEther(balance)).toFixed(4),
    claimAmountTbnb: FAUCET_CLAIM_TBNB,
    cooldownHours: Math.round(FAUCET_COOLDOWN_MS / 3_600_000),
    availableClaims: Math.max(0, availableClaims),
    explorerUrl: addressExplorerUrl(account.address),
  };
}

export async function GET() {
  try {
    if (!infoCache || Date.now() - infoCache.at > INFO_CACHE_TTL_MS) {
      infoCache = { at: Date.now(), payload: await readFaucetInfo() };
    }
    return NextResponse.json(infoCache.payload, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("[Coffer] GET /api/faucet failed:", err);
    return NextResponse.json(
      { enabled: false, claimAmountTbnb: FAUCET_CLAIM_TBNB, cooldownHours: 24 },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export async function POST(req: NextRequest) {
  const account = getDispenserAccount();
  if (!account) {
    return NextResponse.json(
      { error: "Sponsored gas faucet is not configured on this server. Use the BNB Testnet Faucet link instead." },
      { status: 503 },
    );
  }

  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  const secFetchSite = req.headers.get("sec-fetch-site");
  if (!isAllowedFaucetOrigin(origin, host, secFetchSite, process.env.NEXT_PUBLIC_APP_ORIGIN ?? null)) {
    return NextResponse.json({ error: "Origin not allowed." }, { status: 403 });
  }

  const rawBody = await req.text();
  if (rawBody.length > 4096) {
    return NextResponse.json({ error: "Request body too large." }, { status: 413 });
  }

  let parsed: { address?: unknown; timestamp?: unknown; signature?: unknown };
  try {
    parsed = JSON.parse(rawBody || "{}");
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  if (typeof parsed.address !== "string" || !isAddress(parsed.address)) {
    return NextResponse.json({ error: "Connect a valid wallet address first." }, { status: 400 });
  }
  const checksumAddress = getAddress(parsed.address);

  const timestamp = Number(parsed.timestamp);
  if (!isChallengeTimestampFresh(timestamp)) {
    return NextResponse.json({ error: "Claim signature expired. Click Claim again." }, { status: 400 });
  }

  if (typeof parsed.signature !== "string" || !/^0x[0-9a-fA-F]{130}$/.test(parsed.signature)) {
    return NextResponse.json({ error: "Wallet signature is required to claim sponsored tBNB." }, { status: 400 });
  }

  let recovered: `0x${string}`;
  try {
    recovered = await recoverMessageAddress({
      message: buildFaucetClaimMessage(checksumAddress, timestamp),
      signature: parsed.signature as `0x${string}`,
    });
  } catch {
    return NextResponse.json({ error: "Invalid wallet signature." }, { status: 401 });
  }

  if (recovered.toLowerCase() !== checksumAddress.toLowerCase()) {
    return NextResponse.json(
      { error: "Signature does not match the connected wallet address." },
      { status: 401 },
    );
  }

  // Prevent funded wallets from draining the demo dispenser without burning a cooldown slot.
  try {
    const recipientBalance = await publicClient.getBalance({ address: checksumAddress });
    if (recipientBalance >= FAUCET_MAX_RECIPIENT_WEI) {
      return NextResponse.json(
        {
          error: `Your wallet already holds ${Number(formatEther(recipientBalance)).toFixed(4)} tBNB — plenty for testing Coffer.`,
        },
        { status: 409 },
      );
    }
  } catch (err) {
    console.warn("[Coffer] Recipient balance precheck failed:", err);
  }

  const clientIp = extractTrustedClientIp(req.headers);
  const reservation = rateLimiter.reserve(checksumAddress, clientIp);
  if (!reservation.ok) {
    const msg =
      reservation.reason === "address"
        ? `This wallet already claimed sponsored tBNB. Try again in ~${reservation.retryHours}h.`
        : reservation.reason === "ip"
          ? `This network hit its daily faucet limit. Try again in ~${reservation.retryHours}h.`
          : "The daily demo faucet budget is reached. Use the BNB Testnet Faucet link instead.";
    return NextResponse.json({ error: msg }, { status: 429 });
  }

  // Serialize sends so concurrent requests never collide on the dispenser nonce.
  const job = sendQueue.then(async () => {
    const chainId = await publicClient.getChainId();
    if (chainId !== BSC_TESTNET_CHAIN_ID) {
      throw new Error("Faucet RPC is not connected to BSC Testnet.");
    }
    const dispenserBalance = await publicClient.getBalance({ address: account.address });
    if (dispenserBalance < FAUCET_CLAIM_WEI + GAS_BUFFER_WEI) {
      throw new Error("Sponsored faucet is temporarily empty. Use the BNB Testnet Faucet link.");
    }

    const walletClient = createWalletClient({
      account,
      chain: bscTestnet,
      transport,
    });

    const hash = await walletClient.sendTransaction({
      to: checksumAddress,
      value: FAUCET_CLAIM_WEI,
      gas: 21_000n,
      gasPrice: BSC_TESTNET_GAS_PRICE,
    });

    const receipt = await publicClient.waitForTransactionReceipt({
      hash,
      confirmations: 1,
    });
    if (receipt.status !== "success") {
      throw new Error("Faucet transfer reverted on BSC Testnet.");
    }
    infoCache = null;
    return hash;
  });
  sendQueue = job.catch(() => {});

  try {
    const txHash = (await job) as `0x${string}`;
    return NextResponse.json({
      ok: true,
      address: checksumAddress,
      amount: FAUCET_CLAIM_TBNB,
      txHash,
      explorerUrl: txExplorerUrl(txHash),
    });
  } catch (err) {
    rateLimiter.release(reservation.token);
    console.error("[Coffer] POST /api/faucet send failed:", err);
    const message =
      err instanceof Error && err.message.length <= 160
        ? err.message
        : "Sponsored gas transfer failed. Please try again.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
