import test from "node:test";
import assert from "node:assert/strict";
import {
  computeOverflowFreeMidpoint,
  decodeDecryptedBigInt,
  decodeDecryptedBool,
  formatErrorMessage,
  formatTimestamp,
  formatUsdcAtomic,
  formatUsdcInput,
  formatVaultSelectOption,
  isZeroHandle,
  parseUsdcAtomic,
  shortenHex,
} from "../format.ts";

test("parseUsdcAtomic handles valid decimals, currency symbols, and rejects invalid/overflow", () => {
  assert.equal(parseUsdcAtomic("0"), 0n);
  assert.equal(parseUsdcAtomic("25"), 25_000_000n);
  assert.equal(parseUsdcAtomic("$18.50"), 18_500_000n);
  assert.equal(parseUsdcAtomic("0.000001"), 1n);
  assert.equal(parseUsdcAtomic("1,250.123456"), 1_250_123_456n);

  assert.throws(() => parseUsdcAtomic(""), /required/i);
  assert.throws(() => parseUsdcAtomic("-5"), /non-negative/i);
  assert.throws(() => parseUsdcAtomic("1.1234567"), /up to 6 decimals/i);
  assert.throws(() => parseUsdcAtomic("99999999999999999"), /uint64 ceiling/i);
});

test("formatUsdcAtomic formats 6-decimal values cleanly with thousand separators", () => {
  assert.equal(formatUsdcAtomic(0n), "0.00");
  assert.equal(formatUsdcAtomic(461_500_000n), "461.50");
  assert.equal(formatUsdcAtomic(1_250_000_000n), "1,250.00");
  assert.equal(formatUsdcAtomic(12_345_678n), "12.345678");
  assert.equal(formatUsdcInput(0n), "0");
  assert.equal(formatUsdcInput(100_000_000n), "100");
  assert.equal(formatUsdcInput(18_500_000n), "18.5");
  assert.equal(formatUsdcInput(1_250_123_456n), "1250.123456");
});

test("computeOverflowFreeMidpoint matches exact floor((a+b)/2) even near uint64 max", () => {
  assert.deepEqual(computeOverflowFreeMidpoint(16_000_000n, 24_000_000n), {
    matches: true,
    midpoint: 20_000_000n,
  });
  assert.deepEqual(computeOverflowFreeMidpoint(25_000_000n, 24_000_000n), {
    matches: false,
    midpoint: 0n,
  });

  const maxU64 = (1n << 64n) - 1n;
  const highAsk = maxU64 - 10n;
  const highBid = maxU64 - 1n;
  assert.deepEqual(computeOverflowFreeMidpoint(highAsk, highBid), {
    matches: true,
    midpoint: (highAsk + highBid) / 2n,
  });
});

test("handle helpers, KMS decoders, and ACL error translation", () => {
  assert.equal(isZeroHandle("0x0000000000000000000000000000000000000000000000000000000000000000"), true);
  assert.equal(isZeroHandle("0xae5ed224d157a309b18aaf964929cf7b5cf4844e17ff00000000000000610000"), false);
  assert.equal(shortenHex("0xA5af77fb1ec81c1bb9026294Cc67f3D30eBc5128", 6, 4), "0xA5af77...5128");
  assert.equal(decodeDecryptedBigInt(461500000n), 461500000n);
  assert.equal(decodeDecryptedBool(1n), true);
  assert.equal(decodeDecryptedBool(0n), false);
  assert.match(formatErrorMessage(new Error("NotEntitledError: ACL denied")), /KMS ACL Denied/);
  assert.match(formatErrorMessage(new Error("User rejected the request")), /Signature cancelled/);
  assert.match(
    formatErrorMessage(new Error("The requested method and/or account has not been authorized by the user.")),
    /Wallet permission expired/i,
  );
  assert.match(formatErrorMessage(new Error("execution reverted: AgentNotEnabled()")), /not an enabled agent/i);
  assert.match(formatErrorMessage(new Error("execution reverted: NotVaultOwner()")), /vault's owner/i);
  assert.match(formatErrorMessage(new Error("insufficient funds for gas * price + value")), /Insufficient tBNB/i);
  assert.match(formatErrorMessage(new TypeError("Failed to fetch")), /Network request failed/i);
  assert.match(
    formatErrorMessage({
      message: "Failed to fetch",
      url: "https://relayer.testnet.zama.org/v2/keyurl",
    }),
    /relayer\.testnet\.zama\.org/i,
  );
  assert.match(
    formatErrorMessage({
      shortMessage: "Contract call failed",
      cause: new Error("execution reverted: AgentNotEnabled()"),
    }),
    /not an enabled agent/i,
  );
  assert.match(formatTimestamp(1797782805), /UTC$/);
  assert.equal(formatVaultSelectOption(1, "Autonomous Compute Treasury", 18), "#1 · Autonomous Comput…");
  assert.equal(formatVaultSelectOption(2, "OTC Desk", 18), "#2 · OTC Desk");
});
