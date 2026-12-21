# Coffer

**Private treasuries for AI agents.**  
Confidential agent spending firewalls, two-sided sealed RFQ midpoint clearing, and 1-bit KMS solvency certificates on **BNB Smart Chain Testnet (`chainId 97`)**, built on **Zama Protocol (FHEVM)** and **ERC-7984 `cUSDC`**.

[![CI](https://github.com/eugenennamdi/Coffer/actions/workflows/ci.yml/badge.svg)](https://github.com/eugenennamdi/Coffer/actions/workflows/ci.yml)
[![Foundry FHEVM](https://img.shields.io/badge/Foundry_FHEVM-21%2F21_Passing_%C2%B7_256_Fuzz_Runs-0A5C46)](./contracts/test)
[![Sourcify Verified](https://img.shields.io/badge/Sourcify-Exact_Match_(Chain_97)-0A5C46)](https://sourcify.dev/#/lookup/0xA5af77fb1ec81c1bb9026294Cc67f3D30eBc5128)
[![Zama Protocol](https://img.shields.io/badge/Zama_FHEVM-ERC--7984_cUSDC-111827)](https://docs.zama.org)

---

## Why Coffer Exists

Autonomous AI agents hold wallets to pay for GPU compute, API credits, and market data — **but public chains break agent security in two fatal ways**:

1. **Prompt-injected agents can read or probe their own limits.** If spending caps live in prompt context or plaintext contract storage, a hijacked agent reads them directly — or binary-searches revert errors (`$450 → $225 → $25`) to drain the treasury up to the exact limit.
2. **Public quotes destroy procurement pricing.** If an agent posts its maximum budget or a vendor posts its reserve price on-chain, counterparties extract 100% of the surplus.

**Coffer moves the entire policy engine and clearing desk into Zama FHE ciphertexts (`euint64` / `ebool`):**

- **Oblivious 4-Rule Blind Policy Firewall (`CofferVault.sol`):** Owners encrypt per-payment caps, rolling cycle caps, lifetime allowances, and a protected reserve floor in a single ZK proof. Every `agentSpend()` evaluates all four rules + uint64 overflow guards under FHE and uses `FHE.select` to **silently clamp over-limit transfers to `$0.00` without reverting**. The transaction confirms cleanly; a compromised agent learns zero bits about its limits or vault balance.
- **Two-Sided Sealed RFQ Midpoint Clearing (`CofferRFQ.sol`):** Vendors seal their minimum ask (`encAskPrice`); agents seal their maximum bid (`encMaxBid`). `fillQuote()` checks `bid >= ask` homomorphically, computes the overflow-free exact midpoint `(bid & ask) + ((bid ^ ask) >> 1)`, validates the paying vault's blind policy firewall atomically, and settles in ERC-7984 `cUSDC` in one transaction. Non-clearing bids settle to `$0.00` without ever exposing either party's price.
- **1-Bit KMS Solvency Certificates & Scoped Auditors (`CofferVault.sol`):** Vault owners prove `encBalance >= threshold` via `FHE.makePubliclyDecryptable` + on-chain `FHE.checkSignatures` threshold attestation — publishing a verifiable yes/no solvency badge while raw reserves remain sealed. Owners can also grant read-only Zama ACL keys scoped strictly to a balance, single receipt, or policy rule set.
- **AI-Agent Native Discovery & Runtime:** Ships a JSON-RPC 2.0 MCP server (`/api/mcp`), `/llms.txt`, `/skill.md`, `/openapi.json`, and a runnable autonomous agent CLI (`agents/coffer-agent.mjs`).

---

## Product Tour

| Confidential Treasury & Blind Policy Firewall | On-Chain Trace Comparison (Public vs. Coffer) |
| :---: | :---: |
| ![Coffer Treasury and Blind Firewall](docs/screenshots/treasury.png) | ![Public Chain vs Coffer Blind Firewall Trace](docs/screenshots/firewall-compare.png) |

| Two-Sided Sealed Midpoint RFQ Desk | 1-Bit KMS Solvency & Scoped Disclosure |
| :---: | :---: |
| ![Coffer Sealed RFQ Desk](docs/screenshots/rfq.png) | ![Coffer Solvency Certificates and Auditor Access](docs/screenshots/disclosure.png) |

| In-App Sponsored Gas Faucet & One-Click Shielding |
| :---: |
| ![Coffer Shield Modal with Sponsored tBNB Faucet](docs/screenshots/shield-modal.png) |

---

## 2-Minute Judge Walkthrough

### Part A — 15-Second Zero-Gas Cryptographic Proof (`0 tBNB`, `0 cUSDC` required)

You do **not** need testnet gas or tokens to verify Zama KMS access control live:

1. Open **Treasury (`/`)** and inspect pre-seeded **Vault #1 (`Autonomous Compute Treasury`)**:
   - Click the BscScan links on Receipt #1 (`$18.50 Paid`), Receipt #2 (`$0.00 Blocked` from a `$450.00` prompt-injection attempt), and Receipt #3 (`$20.00 Midpoint` RFQ settlement) to verify that zero amounts appear anywhere in chain data.
2. Connect **any empty EVM wallet** on BNB Smart Chain Testnet (`chainId 97`).
3. Open **Disclosure (`/disclosure`)** → verify Vault #1's KMS-certified **`Verified Solvent ≥ $250.00 cUSDC`** attestation → under **Test access control**, click **`Inspect Vault`** for Vault #1.
4. Zama's KMS cryptographically denies decryption (**`Access denied`**) because your wallet holds no ACL grant on Vault #1's ciphertexts.

### Part B — 90-Second Full Live Encrypted Flow (Free In-App Gas)

1. Click **`Get cUSDC`** in the header:
   - Click **`Claim 0.005 free tBNB`** (signs a zero-gas EIP-191 ownership message; `/api/faucet` sends `0.005 tBNB` directly on BSC Testnet — no mainnet BNB required).
   - Click **`Mint & Shield`** to mint testnet USDC, wrap 1:1 into ERC-7984 `cUSDC`, and enable Coffer deposits.
2. Click **`+ New Vault`** on `/` to deploy your own isolated treasury (pre-wired for `CofferRFQ`).
3. **Deposit** `cUSDC` into your vault, click **`Reveal`** on the Sovereign Emerald vault card to decrypt your balance locally, then open **Spending Rules** to save 4 encrypted limits (e.g., `$20` per payment) for your wallet.
4. Click **`Simulate $500 Attack`**:
   - Observe the transaction **confirm without reverting** on BSC Testnet.
   - Click **`Decrypt`** on the new receipt to verify **`$500.00 requested → $0.00 paid (Blocked)`** while your vault balance stays untouched.
5. Open **RFQ (`/rfq`)**, choose an open quote (`Any vault`), enter a sealed max bid, and click **`Submit Sealed Bid`** to test homomorphic midpoint clearing.

---

## Verified BNB Smart Chain Testnet (`97`) Deployments & Live Proofs

All contracts are **ownerless, immutable, zero-fee**, compiled with Solidity `0.8.24` (Cancun), and verified as **exact matches** on Sourcify.

| Contract | Address | Verification |
| :--- | :--- | :--- |
| **`CofferVault`** | `0xA5af77fb1ec81c1bb9026294Cc67f3D30eBc5128` | [BscScan](https://testnet.bscscan.com/address/0xA5af77fb1ec81c1bb9026294Cc67f3D30eBc5128#code) · [Sourcify Exact Match](https://sourcify.dev/#/lookup/0xA5af77fb1ec81c1bb9026294Cc67f3D30eBc5128) |
| **`CofferRFQ`** | `0xAab3e27AFdeB4E9E28E9D9aFcE257DCffb2d9255` | [BscScan](https://testnet.bscscan.com/address/0xAab3e27AFdeB4E9E28E9D9aFcE257DCffb2d9255#code) · [Sourcify Exact Match](https://sourcify.dev/#/lookup/0xAab3e27AFdeB4E9E28E9D9aFcE257DCffb2d9255) |
| **`cUSDCMock` (ERC-7984)** | `0xbD875FBC6048461f703691793049Da082CeF9e78` | [BscScan](https://testnet.bscscan.com/address/0xbD875FBC6048461f703691793049Da082CeF9e78) |
| **`USDCMock` (ERC-20)** | `0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC` | [BscScan](https://testnet.bscscan.com/address/0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC) |

### On-Chain Proof Transactions (Seeded State)

| Flow Verified Live on BSC Testnet | Proof Transaction | Decrypted Outcome |
| :--- | :--- | :--- |
| Legitimate encrypted agent spend (Receipt #1) | [`0x36ec…81b00`](https://testnet.bscscan.com/tx/0x36ec25d5a1849514bf349daa88e5ca7141fc09a3b33db0582bc22d729ae81b00) | `$18.50` approved within hidden `$25` cap |
| **Prompt-injection drain blocked obliviously** (Receipt #2) | [`0xba12…b4dc`](https://testnet.bscscan.com/tx/0xba12e0cb1d8d3e8e6b2a443dfc261666cc8dc5409a1b64ae013e65b39d47b4dc) | `$450.00` requested → `$0.00` transferred, **zero revert** |
| **Two-sided sealed RFQ midpoint settlement** (Quote #1) | [`0x28f9…c02a`](https://testnet.bscscan.com/tx/0x28f909705424ed1c0d5c8f93e76a568d420cf362df35614ad41b4b42441ec02a) | `$16` ask + `$24` max bid → cleared at `$20.00` midpoint |
| **1-Bit KMS Solvency Certificate finalized** (Vault #1) | [`0x7131…95eb`](https://testnet.bscscan.com/tx/0x7131c858b59cdb191f8e853b9babd3f9958ad6da486b0d9fb12b79e779a895eb) | Certified `balance >= $250.00` via `FHE.checkSignatures` |

Full deployment manifest & all 18 seeded transaction hashes: [`contracts/deployments/bsc-testnet.json`](./contracts/deployments/bsc-testnet.json).

---

## Honest Privacy & Threat Model

Coffer hides **amounts, balances, spending policies, vendor asks, and agent bids** under Zama FHE. It does **not** claim transaction-graph anonymity:

| Layer | Stays Private (Encrypted `euint64` / `ebool`) | Stays Public (Plaintext On-Chain) |
| :--- | :--- | :--- |
| **Treasury Custody** | Vault balance, cumulative spend, deposit/withdrawal amounts | Vault ID, label, owner address, tx timestamps |
| **Blind Policy Firewall** | Per-tx cap, cycle cap, lifetime allowance, reserve floor, cycle/lifetime counters | Authorized agent addresses, cycle duration, whether agent receives status bit |
| **Agent Payments** | Requested amount, executed amount (`$0` on block), approved bit | Vault ID, agent address, recipient address, memo hash |
| **Sealed RFQ Desk** | Vendor ask price, agent max bid, clearing price, cleared bit | Quote title/summary, vendor address, expiry, vault scope, settled flag |
| **Solvency & Audit** | Exact reserves & all unshared handles | Public 1-bit threshold (`>= $250` = true/false) when owner certifies solvency |

### Hardened Security Invariants (Verified in Foundry)

- **ERC-7984 Silent-Zero Deposit Inflation Defense:** `deposit()` credits strictly the `received` ciphertext returned by `CUSDC.confidentialTransferFrom`, defeating fake-deposit inflation attacks.
- **Overflow-Proof `uint64` Math:** Policy counters check `FHE.ge(nextTotal, encSpentTotal)` and `FHE.ge(encBalance, req) && FHE.ge(balance - req, floor)`; `CofferRFQ` computes `(bid & ask) + ((bid ^ ask) >> 1)` — verified across **256 Foundry fuzz runs** including `type(uint64).max` extremes.
- **One-Shot Anti-Oracle RFQ & Ask-Leak Protection:** `fillQuote()` marks `settled = true` unconditionally before invoking `CofferVault`, and policy-rejected fills store `encRequested = actual` (`0`) so a vendor's non-clearing ask never leaks even to the vault owner.
- **Operator Ciphertext ACL & Solvency Freshness:** `executePolicySpendFromOperator` verifies `Impl.isAllowed(handle, msg.sender)`, and any vault withdrawal/spend invalidates `solvencyPending` so stale proofs can never be finalized after capital leaves.
- **Hardened In-App Faucet (`/api/faucet`):** Requires zero-gas EIP-191 wallet signature with 5-minute TTL, strict `Origin`/`Sec-Fetch-Site` validation, trusted proxy IP extraction (ignoring spoofed leftmost `X-Forwarded-For` headers), recipient balance ceiling (`< 0.004 tBNB`), atomic token-based rate limiting, and serialized nonce queuing.

---

## Measured FHE Compute Budgets & Contract Sizes

Measured directly in Foundry via `@fhevm/forge` (`contracts/test/CofferFuzzAndHCU.t.sol`):

| Operation | Measured Tx HCU | % of Zama 20M Tx Cap | Measured Depth HCU | Notes |
| :--- | ---: | ---: | ---: | :--- |
| `deposit()` | `693,064` | `3.47%` | `369,000` | ERC-7984 silent-zero `transferFrom` + encrypted balance add |
| `withdraw()` | `900,064` | `4.50%` | `576,000` | Oblivious balance guard + `FHE.select` + ERC-7984 transfer |
| `setAgentPolicy()` | `32` | `< 0.01%` | `32` | 4 encrypted caps batched into 1 ZK input proof |
| `agentSpend()` | `2,427,096` | `12.14%` | `813,000` | Overflow-safe 4-rule blind firewall + atomic ERC-7984 transfer |
| `fillQuote()` | `2,923,096` | `14.62%` | `1,098,000` | Overflow-free midpoint + 4-rule firewall + atomic ERC-7984 |
| `requestSolvencyProof()` | `116,000` | `0.58%` | `116,000` | Single scalar `FHE.ge(encBalance, threshold)` → 1-bit `ebool` |

- **`CofferVault.sol` runtime size:** `14,193 B` / `24,576 B` (`58%` of EIP-170 limit)
- **`CofferRFQ.sol` runtime size:** `8,435 B` / `24,576 B` (`34%` of EIP-170 limit)

---

## Architecture & Repository Layout

```text
Coffer/
├── contracts/                  # Solidity 0.8.24 (Cancun), ZamaBscConfig + ReentrancyGuard
│   ├── src/                    # CofferVault.sol, CofferRFQ.sol, IERC7984.sol
│   ├── test/                   # 20 unit/fuzz/HCU tests + 1 live BSC Testnet fork test
│   ├── script/                 # Deploy + live BSC Testnet seeding scripts
│   └── deployments/            # bsc-testnet.json (verified addresses & 18 proof tx hashes)
├── web/                        # Next.js 15 App Router, React 19, Tailwind v4, Wagmi + RainbowKit
│   ├── src/app/                # /, /rfq, /disclosure, /security, /docs, /brand
│   ├── src/app/api/            # /api/faucet, /api/mcp, /api/state, /api/vaults/[id], /api/quotes
│   ├── src/components/         # VaultTerminal, RfqDesk, DisclosureConsole, ShieldModal, FirewallCompare
│   └── src/lib/                # contracts, abis, format, faucet, wallet + node:test suites
├── agents/                     # coffer-agent.mjs — live autonomous MCP + @zama-fhe/sdk/node agent
├── docs/screenshots/           # Verified 1440×900 product captures
└── .github/workflows/ci.yml    # Automated Foundry FHEVM + Web Typecheck/Test/Build CI
```

---

## Local Quickstart

### 1. Smart Contracts (Foundry + `@fhevm/forge`)

```bash
cd contracts
npm ci
forge test --no-match-path "test/fork/*" -vv    # 20 unit, 256-run fuzz, and HCU tests
```

To also run the live BSC Testnet fork test against Zama's deployed `cUSDCMock`:

```bash
forge test --match-path "test/fork/*" --fork-url https://bsc-testnet-rpc.publicnode.com -vv
```

### 2. Web Terminal (`Next.js 15` + `@zama-fhe/sdk`)

```bash
cd web
cp .env.example .env.local     # Optional: set FAUCET_PRIVATE_KEY & NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID
npm ci --legacy-peer-deps
npm run typecheck
npm test
npm run dev
```

### 3. Autonomous AI Agent Demo (MCP + `@zama-fhe/sdk/node`)

```bash
cd agents
npm install
node coffer-agent.mjs            # Dry-run: live MCP discovery + solvency check + spend plan
node coffer-agent.mjs --execute  # Live BSC Testnet broadcast: allowed spend + blocked $400 attack
```

---

## Status & Disclaimer

Coffer is built for the **BNB Privacy Hackathon — Zama Track (Confidential Onchain Finance)** and runs on **BNB Smart Chain Testnet (`chainId 97`)** using Zama's testnet `cUSDCMock` token. Contracts are unaudited testnet software — no real funds are held or transferred.

See [COFFER_BLUEPRINT.md](./COFFER_BLUEPRINT.md) for the full technical specification.
