import test from "node:test";
import assert from "node:assert/strict";
import {
  FAUCET_CLAIM_TBNB,
  FaucetRateLimiter,
  buildFaucetClaimMessage,
  extractTrustedClientIp,
  isAllowedFaucetOrigin,
  isChallengeTimestampFresh,
} from "../faucet.ts";

test("buildFaucetClaimMessage binds wallet address, chain 97, and timestamp", () => {
  const msg = buildFaucetClaimMessage("0x6534E6236C8EE37dCFCA91891DDda47cA6aa9305", 1_797_800_000_000);
  assert.match(msg, new RegExp(FAUCET_CLAIM_TBNB));
  assert.match(msg, /chain 97/);
  assert.match(msg, /0x6534E6236C8EE37dCFCA91891DDda47cA6aa9305/);
  assert.match(msg, /1797800000000/);
});

test("isChallengeTimestampFresh enforces TTL and rejects far-future/stale timestamps", () => {
  const now = 1_800_000_000_000;
  assert.equal(isChallengeTimestampFresh(now, now), true);
  assert.equal(isChallengeTimestampFresh(now - 299_000, now), true);
  assert.equal(isChallengeTimestampFresh(now + 30_000, now), true);
  assert.equal(isChallengeTimestampFresh(now - 301_000, now), false);
  assert.equal(isChallengeTimestampFresh(now + 120_000, now), false);
  assert.equal(isChallengeTimestampFresh(Number.NaN, now), false);
});

test("isAllowedFaucetOrigin blocks bare requests and foreign origins", () => {
  assert.equal(isAllowedFaucetOrigin("http://localhost:3000", "localhost:3000"), true);
  assert.equal(isAllowedFaucetOrigin("https://coffer.vercel.app", "coffer.vercel.app"), true);
  assert.equal(isAllowedFaucetOrigin("https://evil.example", "coffer.vercel.app"), false);
  assert.equal(isAllowedFaucetOrigin("http://coffer.vercel.app", "coffer.vercel.app"), false);
  // Missing Origin header is rejected unless browser marks Sec-Fetch-Site: same-origin
  assert.equal(isAllowedFaucetOrigin(null, "coffer.vercel.app", null), false);
  assert.equal(isAllowedFaucetOrigin(null, "coffer.vercel.app", "cross-site"), false);
  assert.equal(isAllowedFaucetOrigin(null, "coffer.vercel.app", "same-origin"), true);
  // Configured explicit origin allowlist
  assert.equal(
    isAllowedFaucetOrigin("https://app.coffer.finance", "internal-host", null, "https://app.coffer.finance"),
    true,
  );
});

test("extractTrustedClientIp ignores spoofed leftmost X-Forwarded-For values", () => {
  const mkHeaders = (map) => ({ get: (k) => map[k.toLowerCase()] ?? null });
  assert.equal(
    extractTrustedClientIp(mkHeaders({ "x-forwarded-for": "1.2.3.4, 203.0.113.9" })),
    "203.0.113.9",
  );
  assert.equal(
    extractTrustedClientIp(
      mkHeaders({
        "x-forwarded-for": "1.2.3.4",
        "x-vercel-forwarded-for": "198.51.100.42",
      }),
    ),
    "198.51.100.42",
  );
  assert.equal(extractTrustedClientIp(mkHeaders({})), "unknown");
});

test("FaucetRateLimiter reserves atomically and releases exact tokens without same-ms collision", () => {
  const limiter = new FaucetRateLimiter(1_000, { ipDailyCap: 2, globalDailyCap: 3 });

  const r1 = limiter.reserve("0xAAA", "10.0.0.1", 100);
  const r2 = limiter.reserve("0xBBB", "10.0.0.1", 100); // exact same ms!
  assert.equal(r1.ok, true);
  assert.equal(r2.ok, true);

  // IP cap hit on 3rd address from same IP
  const r3 = limiter.reserve("0xCCC", "10.0.0.1", 100);
  assert.equal(r3.ok, false);
  if (!r3.ok) assert.equal(r3.reason, "ip");

  // Releasing r1 frees ONLY r1, keeping r2 intact despite identical timestamp
  if (r1.ok) limiter.release(r1.token);
  const dupB = limiter.reserve("0xbbb", "10.0.0.2", 150);
  assert.equal(dupB.ok, false);
  if (!dupB.ok) assert.equal(dupB.reason, "address");

  // Address A can now retry cleanly
  const retryA = limiter.reserve("0xAAA", "10.0.0.1", 150);
  assert.equal(retryA.ok, true);

  // Cooldown expires after 1_000ms
  const expired = limiter.check("0xAAA", "10.0.0.1", 1_200);
  assert.equal(expired.ok, true);
});
