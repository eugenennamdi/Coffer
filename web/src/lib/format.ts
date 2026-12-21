const MAX_UINT64 = (1n << 64n) - 1n;
const ZERO_HANDLE = "0x0000000000000000000000000000000000000000000000000000000000000000";

/**
 * Parses a human-readable USDC decimal string (e.g. "25.5", "100", "0.000001")
 * into 6-decimal atomic uint64 units. Throws on invalid/negative/overflow values.
 */
export function parseUsdcAtomic(raw: string): bigint {
  const cleaned = raw.trim().replace(/[$,_\s]/g, "");
  if (!cleaned) {
    throw new Error("Amount is required");
  }
  if (!/^\d+(\.\d{0,6})?$/.test(cleaned)) {
    throw new Error("Enter a non-negative amount with up to 6 decimals");
  }
  const [wholePart, fracPart = ""] = cleaned.split(".");
  const paddedFrac = fracPart.padEnd(6, "0");
  const atomic = BigInt(wholePart) * 1_000_000n + BigInt(paddedFrac);
  if (atomic > MAX_UINT64) {
    throw new Error("Amount exceeds uint64 ceiling");
  }
  return atomic;
}

/**
 * Formats 6-decimal atomic cUSDC value into crisp tabular string (e.g. "461.50").
 */
export function formatUsdcAtomic(atomic: bigint | number | string, maxFractionDigits = 2): string {
  const val = typeof atomic === "bigint" ? atomic : BigInt(atomic);
  const negative = val < 0n;
  const abs = negative ? -val : val;
  const whole = abs / 1_000_000n;
  const frac = (abs % 1_000_000n).toString().padStart(6, "0");

  const trimmed = frac.replace(/0+$/, "");
  const fracDigits = Math.max(maxFractionDigits, trimmed.length);
  const shownFrac = frac.slice(0, Math.min(6, fracDigits)).padEnd(maxFractionDigits, "0");
  const wholeFormatted = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");

  return `${negative ? "-" : ""}${wholeFormatted}.${shownFrac}`;
}

export function formatUsdcInput(atomic: bigint): string {
  const abs = atomic < 0n ? -atomic : atomic;
  const whole = abs / 1_000_000n;
  const frac = (abs % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return frac ? `${whole.toString()}.${frac}` : whole.toString();
}

export function shortenHex(value: string | undefined | null, head = 6, tail = 4): string {
  if (!value) return "—";
  if (value.length <= head + tail + 2) return value;
  return `${value.slice(0, head + 2)}...${value.slice(-tail)}`;
}

export function isZeroHandle(handle: string | undefined | null): boolean {
  if (!handle) return true;
  return handle.toLowerCase() === ZERO_HANDLE;
}

export function decodeDecryptedBigInt(val: unknown): bigint {
  if (typeof val === "bigint") return val;
  if (typeof val === "number") return BigInt(val);
  if (typeof val === "boolean") return val ? 1n : 0n;
  if (typeof val === "string") return BigInt(val);
  return 0n;
}

export function decodeDecryptedBool(val: unknown): boolean {
  if (typeof val === "boolean") return val;
  if (typeof val === "bigint") return val !== 0n;
  if (typeof val === "number") return val !== 0;
  if (typeof val === "string") return val !== "0" && val !== "false" && val !== "";
  return false;
}

/**
 * Reference overflow-free two-sided RFQ midpoint clearing math:
 * matches CofferRFQ.sol `(a & b) + ((a ^ b) >> 1)` identically across all uint64 values.
 */
export function computeOverflowFreeMidpoint(askAtomic: bigint, bidAtomic: bigint): {
  matches: boolean;
  midpoint: bigint;
} {
  if (bidAtomic < askAtomic) {
    return { matches: false, midpoint: 0n };
  }
  const midpoint = (bidAtomic & askAtomic) + ((bidAtomic ^ askAtomic) >> 1n);
  return { matches: true, midpoint };
}

export function formatRelativeExpiry(expiresAtSec: bigint | number, nowSec = Math.floor(Date.now() / 1000)): string {
  const exp = Number(expiresAtSec);
  const diff = exp - nowSec;
  if (diff <= 0) return "Expired";
  const days = Math.floor(diff / 86400);
  if (days >= 1) return `${days}d ${Math.floor((diff % 86400) / 3600)}h left`;
  const hours = Math.floor(diff / 3600);
  if (hours >= 1) return `${hours}h ${Math.floor((diff % 3600) / 60)}m left`;
  const mins = Math.max(1, Math.floor(diff / 60));
  return `${mins}m left`;
}

export function formatTimestamp(unixSec: bigint | number): string {
  const n = Number(unixSec);
  if (!n) return "—";
  return (
    new Date(n * 1000).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: "UTC",
    }) + " UTC"
  );
}

export function formatVaultSelectOption(vaultId: number, label: string, maxLabelChars = 18): string {
  const clean = label.trim();
  const short = clean.length > maxLabelChars ? `${clean.slice(0, maxLabelChars - 1).trimEnd()}…` : clean;
  return `#${vaultId} · ${short}`;
}

function extractErrorContext(err: unknown): { primary: string; combined: string; host?: string } {
  const parts: string[] = [];
  let host: string | undefined;
  let cur: unknown = err;
  for (let depth = 0; depth < 4 && cur && typeof cur === "object"; depth++) {
    const e = cur as {
      shortMessage?: string;
      message?: string;
      details?: string;
      url?: string;
      cause?: unknown;
    };
    if (e.shortMessage) parts.push(e.shortMessage);
    if (e.message && e.message !== e.shortMessage) parts.push(e.message);
    if (e.details && e.details !== e.message) parts.push(e.details);
    if (!host && typeof e.url === "string") {
      try {
        host = new URL(e.url).host;
      } catch {
        // ignore non-URL strings
      }
    }
    cur = e.cause;
  }
  const primary = parts[0] || "Transaction failed";
  return { primary, combined: parts.join(" — "), host };
}

export function formatErrorMessage(err: unknown): string {
  if (!err) return "Unknown error";
  if (typeof err === "string") return err;
  const { primary, combined, host } = extractErrorContext(err);
  if (/user rejected|user denied|rejected the request/i.test(combined)) {
    return "Signature cancelled in wallet.";
  }
  if (/has not been authorized by the user|requested method and\/or account|\b4100\b/i.test(combined)) {
    return "Wallet permission expired for this account or BSC Testnet. Disconnect and reconnect your wallet (selecting BSC Testnet) to authorize transactions.";
  }
  if (/AgentNotEnabled/i.test(combined)) {
    return "Your wallet is not an enabled agent on this vault. Create your own vault and enable your wallet under Spending Rules to simulate spends.";
  }
  if (/NotVaultOwner/i.test(combined)) {
    return "Only this vault's owner can perform that action. Create your own vault to manage rules and withdrawals.";
  }
  if (/insufficient funds|exceeds balance|gas \* price|intrinsic gas too low/i.test(combined)) {
    return "Insufficient tBNB for gas on BSC Testnet. Grab free testnet tBNB from the BNB Faucet inside Get cUSDC.";
  }
  if (/NotAllowed|KMS|ACL|not entitled|NotEntitled|reencrypt|decrypt.*denied/i.test(combined)) {
    return "KMS ACL Denied — connected wallet does not hold decryption rights for this ciphertext.";
  }
  if (/failed to fetch|fetch failed|load failed|networkerror|http request failed/i.test(combined)) {
    return host
      ? `Network request to ${host} failed. Check your connection and try again.`
      : "Network request failed while reaching BSC Testnet or Zama's relayer. Check your connection and try again.";
  }
  return primary.length > 220 ? `${primary.slice(0, 220)}...` : primary;
}
