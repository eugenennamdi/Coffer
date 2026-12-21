// Pure faucet policy, origin validation, trusted IP extraction, and atomic rate limiter.
// Zero framework or RPC dependencies so unit tests run directly with node --test.

export const FAUCET_CLAIM_WEI = 5_000_000_000_000_000n; // 0.005 tBNB
export const FAUCET_CLAIM_TBNB = "0.005";
export const FAUCET_MAX_RECIPIENT_WEI = 4_000_000_000_000_000n; // 0.004 tBNB
export const FAUCET_COOLDOWN_MS = 24 * 60 * 60 * 1000;
export const FAUCET_CHALLENGE_TTL_MS = 5 * 60 * 1000;

const CLOCK_SKEW_MS = 60 * 1000;

export function buildFaucetClaimMessage(checksumAddress: string, timestampMs: number): string {
  return [
    "Coffer Testnet Gas Faucet",
    `Claim ${FAUCET_CLAIM_TBNB} free tBNB on BNB Smart Chain Testnet (chain 97)`,
    `Wallet: ${checksumAddress}`,
    `Issued: ${timestampMs}`,
  ].join("\n");
}

export function isChallengeTimestampFresh(
  timestampMs: number,
  nowMs = Date.now(),
  ttlMs = FAUCET_CHALLENGE_TTL_MS,
): boolean {
  if (!Number.isSafeInteger(timestampMs) || timestampMs <= 0) return false;
  if (timestampMs > nowMs + CLOCK_SKEW_MS) return false;
  return nowMs - timestampMs <= ttlMs;
}

/**
 * Blocks cross-origin CSRF and bare script POSTs missing Origin/Sec-Fetch-Site.
 */
export function isAllowedFaucetOrigin(
  origin: string | null,
  host: string | null,
  secFetchSite?: string | null,
  configuredOrigin?: string | null,
): boolean {
  if (!origin) {
    return secFetchSite === "same-origin";
  }
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }

  const isLocalHost = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  if (parsed.protocol !== "https:" && !(isLocalHost && parsed.protocol === "http:")) {
    return false;
  }

  if (configuredOrigin) {
    try {
      if (new URL(configuredOrigin).origin === parsed.origin) return true;
    } catch {
      // ignore invalid configuredOrigin
    }
  }

  if (host && parsed.host.toLowerCase() === host.toLowerCase()) {
    return true;
  }

  return false;
}

/**
 * Extracts client IP from trusted proxy headers.
 * Uses the rightmost X-Forwarded-For hop (proxy-appended) rather than the
 * attacker-controlled leftmost value.
 */
export function extractTrustedClientIp(
  headers: { get(name: string): string | null },
  fallback = "unknown",
): string {
  const vercelIp = headers.get("x-vercel-forwarded-for");
  if (vercelIp) {
    const first = vercelIp.split(",").map((s) => s.trim()).filter(Boolean).pop();
    if (first) return first;
  }

  const cfIp = headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;

  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const xff = headers.get("x-forwarded-for");
  if (xff) {
    const rightmost = xff.split(",").map((s) => s.trim()).filter(Boolean).pop();
    if (rightmost) return rightmost;
  }

  return fallback;
}

interface ReservationRecord {
  token: number;
  address: string;
  ip: string;
  at: number;
}

export type ReserveResult =
  | { ok: true; token: number }
  | { ok: false; reason: "address" | "ip" | "global"; retryHours: number };

// ponytail: in-memory per-instance rate limiter (acceptable ceiling for a small-balance
// testnet demo faucet; upgrade path is Upstash Redis / Vercel KV if deployed multi-region).
export class FaucetRateLimiter {
  private readonly cooldownMs: number;
  private readonly ipDailyCap: number;
  private readonly globalDailyCap: number;
  private nextToken = 1;
  private records: ReservationRecord[] = [];

  constructor(
    cooldownMs = FAUCET_COOLDOWN_MS,
    options: { ipDailyCap?: number; globalDailyCap?: number } = {},
  ) {
    this.cooldownMs = cooldownMs;
    this.ipDailyCap = options.ipDailyCap ?? 8;
    this.globalDailyCap = options.globalDailyCap ?? 100;
  }

  private prune(nowMs: number) {
    this.records = this.records.filter((r) => nowMs - r.at < this.cooldownMs);
  }

  check(address: string, ip: string, nowMs = Date.now()): { ok: true } | { ok: false; reason: "address" | "ip" | "global"; retryHours: number } {
    this.prune(nowMs);
    const addrLower = address.toLowerCase();

    const addrRec = this.records.find((r) => r.address === addrLower);
    if (addrRec) {
      const retryHours = Math.max(1, Math.ceil((this.cooldownMs - (nowMs - addrRec.at)) / 3_600_000));
      return { ok: false, reason: "address", retryHours };
    }

    const ipCount = this.records.filter((r) => r.ip === ip).length;
    if (ipCount >= this.ipDailyCap) {
      return { ok: false, reason: "ip", retryHours: Math.ceil(this.cooldownMs / 3_600_000) };
    }

    if (this.records.length >= this.globalDailyCap) {
      return { ok: false, reason: "global", retryHours: Math.ceil(this.cooldownMs / 3_600_000) };
    }

    return { ok: true };
  }

  reserve(address: string, ip: string, nowMs = Date.now()): ReserveResult {
    const verdict = this.check(address, ip, nowMs);
    if (!verdict.ok) return verdict;
    const token = this.nextToken++;
    this.records.push({ token, address: address.toLowerCase(), ip, at: nowMs });
    return { ok: true, token };
  }

  release(token: number): void {
    const idx = this.records.findIndex((r) => r.token === token);
    if (idx >= 0) this.records.splice(idx, 1);
  }
}
