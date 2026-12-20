# Coffer — Architecture & Execution Blueprint

**One-Line Pitch:** Confidential AI Agent Treasuries, Blind FHE Policy Firewalls, and Homomorphic Sealed RFQ Settlement on BNB Smart Chain Testnet (`chainId 97`) powered by **Zama Protocol (FHEVM)** & **ERC-7984 `cUSDC`**.

**Target Track:** BNB Chain Privacy Hackathon (Dec 15, 2026 – Jan 15, 2027 23:59 UTC) — **Zama Track: Confidential Onchain Finance (\$10,000 cUSDT, up to 5 winners / Zama Developer Program Season 6)**.
**Key Milestone:** Zama Developer Office Hours — **Tuesday, Dec 22, 2026 at 10:00 UTC** (`https://luma.com/zama-bnb-workshop`).
**Hackathon Mandate:** *"Build an application that gives users more control over what they reveal when they pay, trade, launch tokens or use onchain agents."* / *"Use fully homomorphic encryption (FHE) so the app can compute on encrypted data. Make confidentiality essential to the use case."*

---

## 1. Core Thesis (Why Coffer Wins & Why ONLY FHE Works)

Autonomous AI agents on public blockchains suffer from two fatal confidentiality failures that **neither plaintext smart contracts nor ZK-only protocols can solve**:

1. **Adversarial Ceiling & Prompt-Injection Extraction:**
   - If an owner sets plaintext agent spending limits (`perTx = $20`, `dailyCap = $50`, `reserveFloor = $200`), vendors read the ceiling on BscScan and price-discriminate right up to `$19.99`, while a prompt-injected agent knows the exact remaining budget and drains `$49.99` in one shot.
   - **Coffer's FHE Solution:** All 4 policy guardrails (`encPerTxLimit`, `encEpochLimit`, `encTotalAllowance`, `encMinTreasuryFloor`) AND the vault's `cUSDC` balance stay **encrypted (`euint64`)** on-chain. Neither the public, vendors, nor even the delegated agent can inspect the owner's caps. Over-limit spends execute obliviously via `FHE.select(approved, amount, 0)` — transferring encrypted `0` with **zero revert and zero leak** of which guardrail triggered or what the cap is.
2. **Multi-Party Encrypted Negotiation & All-or-Nothing Disclosure:**
   - Vendors quoting an AI agent refuse to publish their asking price publicly (competitors undercut them); agents refuse to publish their max willingness-to-pay (vendors extract 100% surplus). ZK proofs cannot compute jointly over mutually private inputs from 3 distinct parties (**Owner's hidden policy** + **Vendor's hidden ask** + **Agent's hidden max bid**).
   - **Coffer's FHE Solution:** Homomorphic two-sided sealed RFQ clearing computes `dealClears = (encMaxBid >= encAsk) && policyApproved` and clears at the **encrypted midpoint `FHE.shr(FHE.add(encMaxBid, encAsk), 1)`** (near-zero HCU!), atomically transferring ERC-7984 `cUSDC` from the Vault to the Vendor while leaving non-clearing reservation prices encrypted forever.
   - **4-Dial Selective Disclosure ("Control What You Reveal"):**
     - **Dial 0 (Default Private):** Balances, policies, quotes, and payments stay permanent FHE ciphertexts.
     - **Dial 1 (1-Bit KMS Solvency Certificate):** Prove `vaultBalance >= publicThreshold` via live Zama KMS threshold decryption without exposing whether the vault holds `$101` or `$10,000,000`.
     - **Dial 2 (Scoped Auditor / CFO View Keys):** Grant native Zama ACL decryption permissions to a specific compliance/accountant address across explicit scopes (`BALANCE`, `RECEIPTS`, `POLICIES`) — with live proof of cryptographic KMS denial for unauthorized wallets.
     - **Dial 3 (AI Agent Native MCP):** Expose `/api/mcp` + `/llms.txt` + `/skill.md` so autonomous AI agents can inspect vaults, prepare spends/RFQs, and verify solvency certificates.

---

## 2. Smart Contract Architecture (Ownerless, Immutable, 0% Fee, EIP-170 Compliant)

Split cleanly across **2 focused, lean contracts** (both inheriting `ZamaBscConfig` + OpenZeppelin `ReentrancyGuard`, zero admin keys, zero proxies, zero fees):

### Contract A: `CofferVault.sol` (Encrypted Treasury, Blind Policy Firewall, 1-Bit Solvency & Scoped Auditor ACL)
- **Vault State (`struct Vault`):**
  - `address owner`
  - `euint64 encBalance` (tracked strictly from actual `received` returned by `CUSDC.confidentialTransferFrom` — **defeats ERC-7984 silent-zero deposit inflation!**)
  - `euint64 encTotalSpent`
  - `uint32 receiptCount`
  - `bool active`
  - Public Solvency Certificate state: `bool solvencyPending`, `uint64 pendingThreshold`, `ebool pendingSolventHandle`, `uint64 certifiedThreshold`, `bool certifiedSolvent`, `uint64 certifiedAt`
- **Encrypted Agent Policy (`struct AgentPolicy`, keyed by `vaultId => agent`):**
  - `bool enabled`
  - `uint64 epochDuration` (e.g. `3600` = 1h or `86400` = 24h)
  - `uint64 currentEpochId` (resets `encSpentInEpoch = 0` lazily when `block.timestamp / epochDuration > currentEpochId`)
  - `euint64 encPerTxLimit`
  - `euint64 encEpochLimit`
  - `euint64 encTotalAllowance`
  - `euint64 encMinTreasuryFloor`
  - `euint64 encSpentInEpoch`
  - `euint64 encSpentTotal`
  - `bool revealStatusToAgent` (owner chooses whether agent gets ACL on `encApproved` or stays completely blind!)
- **Encrypted Spend Receipt (`struct SpendReceipt`):**
  - `uint64 receiptId`, `uint64 vaultId`, `address agent`, `address recipient`, `uint64 timestamp`, `bytes32 memoHash`
  - `euint64 encRequested`, `euint64 encExecuted`, `ebool encApproved`
- **Core Functions:**
  - `createVault(string calldata label)` → `vaultId`
  - `deposit(uint64 vaultId, externalEuint64 encAmount, bytes calldata inputProof)`
    - Pulls `euint64 received = CUSDC.confidentialTransferFrom(msg.sender, address(this), amt)`
    - `vault.encBalance = FHE.add(vault.encBalance, received)`
    - Grants `allowThis` + `allow(vault.encBalance, vault.owner)`
  - `withdraw(uint64 vaultId, externalEuint64 encAmount, bytes calldata inputProof)` (owner only)
    - `ebool enough = FHE.ge(vault.encBalance, amt)`
    - `euint64 actual = FHE.select(enough, amt, FHE.asEuint64(0))`
    - `vault.encBalance = FHE.sub(vault.encBalance, actual)` + `CUSDC.confidentialTransfer(vault.owner, actual)`
  - `setAgentPolicy(uint64 vaultId, address agent, uint64 epochDuration, bool revealStatusToAgent, externalEuint64 perTx, externalEuint64 epochLim, externalEuint64 totalLim, externalEuint64 floorLim, bytes calldata inputProof)` (owner only — batches all 4 encrypted caps in ONE `inputProof`!)
  - `revokeAgent(uint64 vaultId, address agent)` (owner only)
  - `agentSpend(uint64 vaultId, address recipient, externalEuint64 encAmount, bytes calldata inputProof, bytes32 memoHash)` → `receiptId`
    - Callable by enabled `agent` (or `owner` in demo/simulation mode via `simulateAgentSpend` or owner self-delegation as agent so judges can test the entire flow with **1 wallet**!).
    - Evaluates all 4 encrypted guardrails + vault balance under FHE:
      - `okTx = FHE.le(req, p.encPerTxLimit)`
      - `okEpoch = FHE.le(FHE.add(spentEpoch, req), p.encEpochLimit)`
      - `okTotal = FHE.le(FHE.add(p.encSpentTotal, req), p.encTotalAllowance)`
      - `okFloor = FHE.ge(v.encBalance, FHE.add(p.encMinTreasuryFloor, req))`
      - `approved = FHE.and(FHE.and(okTx, okEpoch), FHE.and(okTotal, okFloor))`
    - `actual = FHE.select(approved, req, FHE.asEuint64(0))`
    - Updates `v.encBalance = FHE.sub(v.encBalance, actual)`, `p.encSpentInEpoch`, `p.encSpentTotal`, `v.encTotalSpent`.
    - Transfers `CUSDC.confidentialTransfer(recipient, actual)`.
    - Records `SpendReceipt`, grants ACL to `v.owner` (+ `recipient` on `encExecuted` + optionally `agent` on `encApproved`).
  - **Composable Hook for Contract B (`CofferRFQ.sol`):**
    - `setRfqOperator(uint64 vaultId, address operator, bool approved)` (owner only)
    - `executePolicySpendFromOperator(uint64 vaultId, address agent, address recipient, euint64 encAmount, bytes32 memoHash) external returns (euint64 executed, ebool approved, uint64 receiptId)`
      - Allows `CofferRFQ` to pass an already-computed encrypted midpoint clearing price directly through the vault's blind FHE firewall atomically!
  - **1-Bit KMS Solvency Proof:**
    - `requestSolvencyProof(uint64 vaultId, uint64 thresholdAtomic)` (owner or authorized agent)
      - Computes `ebool ok = FHE.ge(v.encBalance, thresholdAtomic)`, marks ONLY `ok` publicly decryptable (`FHE.makePubliclyDecryptable(ok)`).
    - `finalizeSolvencyProof(uint64 vaultId, bool clearSolvent, bytes calldata decryptionProof)` (permissionless)
      - Verifies `FHE.checkSignatures(handles, abi.encode(clearSolvent), decryptionProof)` and writes permanent on-chain `certifiedThreshold` + `certifiedSolvent` + `certifiedAt`!
  - **Scoped Auditor View Keys:**
    - `grantBalanceAuditor(uint64 vaultId, address auditor)` — ACL on `encBalance` + `encTotalSpent`
    - `grantReceiptAuditor(uint64 receiptId, address auditor)` — ACL on `encRequested`, `encExecuted`, `encApproved`
    - `grantPolicyAuditor(uint64 vaultId, address agent, address auditor)` — ACL on all 4 encrypted policy guardrails + spent counters

### Contract B: `CofferRFQ.sol` (Homomorphic Two-Sided Sealed Quote & Agent Settlement Desk)
- **Quote State (`struct SealedQuote`):**
  - `uint64 quoteId`, `uint64 vaultId`, `address vendor`, `uint64 createdAt`, `uint64 expiresAt`, `bool settled`, `bool cancelled`
  - `string title`, `string summary`, `bytes32 specHash`
  - `euint64 encAskPrice` (vendor's encrypted reserve ask)
  - `euint64 encMaxBid` (agent/buyer's encrypted max bid once settled)
  - `euint64 encClearedPrice` (encrypted midpoint if cleared, else encrypted `0`)
  - `ebool encCleared` (encrypted boolean: `maxBid >= askPrice && policyApproved`)
- **Core Functions:**
  - `createQuote(uint64 vaultId, uint64 ttlSeconds, string calldata title, string calldata summary, bytes32 specHash, externalEuint64 encAskPrice, bytes calldata inputProof)` → `quoteId`
    - Anyone acting as a vendor posts an encrypted quote for a target vault (or open RFQ `vaultId = 0`).
  - `fillQuote(uint64 quoteId, uint64 vaultId, externalEuint64 encMaxBid, bytes calldata inputProof)`
    - Callable by an enabled agent (or owner) of `vaultId`.
    - Computes homomorphically:
      - `ebool priceMatch = FHE.ge(maxBid, q.encAskPrice)`
      - `euint64 midpoint = FHE.shr(FHE.add(maxBid, q.encAskPrice), 1)` *(safe since `cUSDC` 6-dec amounts are well below `2^63`)*
      - `euint64 candidateSpend = FHE.select(priceMatch, midpoint, FHE.asEuint64(0))`
    - Calls `VAULT.executePolicySpendFromOperator(vaultId, msg.sender, q.vendor, candidateSpend, q.specHash)`!
    - Result: `encCleared = FHE.and(priceMatch, policyApproved)`, `encClearedPrice = executed` (encrypted ERC-7984 `cUSDC` already transferred atomically to `q.vendor`!).
    - Grants ACL on `encCleared` & `encClearedPrice` to `vault.owner`, `q.vendor`, and (if enabled) `msg.sender`!

### Target HCU Budget (Zama Caps: `20,000,000` tx / `5,000,000` depth)
- `deposit()` / `withdraw()`: `< 1.2M` tx HCU (~6%)
- `setAgentPolicy()`: `< 800k` tx HCU (~4%)
- `agentSpend()`: `< 2.5M` tx HCU (~12.5%) / `< 1.5M` depth (~30%)
- `fillQuote()` (RFQ midpoint + Vault 4-rule firewall + ERC-7984 transfer): `< 4.0M` tx HCU (~20%) / `< 2.5M` depth (~50%)
- Measure & assert every single one inside Foundry with `@fhevm/forge` HCU checks!

---

## 3. Verified BNB Smart Chain Testnet (`chainId = 97`) Addresses & Hard-Won Gotchas

**DO NOT waste time re-discovering these — all verified live on BSC Testnet on Dec 20, 2026:**

### Official Zama BSC Testnet (`97`) Addresses
- `ACL`: `0x9Adac873Ae2f737AF011f0778305Cff0B220ac36`
- `FHEVMExecutor`: `0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08`
- `InputVerifier`: `0xDd378841F0125656b97818d9d371e1027Df4c424`
- `KMSVerifier`: `0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB`
- `ProtocolConfig`: `0xC320dd3d4e15D8E4c20dff42fE09Aa936A88b3ED`
- `ConfidentialTokenRegistry`: `0x84c5B9669b1BA109D31096c64AFEF1473Ac4Db43`
- `USDCMock` (ERC-20, 6 dec, **permissionless `mint(address,uint256)`**): `0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC`
- `cUSDCMock` (ERC-7984, 6 dec, 1:1 wrapper over `USDCMock`): `0xbD875FBC6048461f703691793049Da082CeF9e78`
- **Zama Testnet Relayer URL:** `https://relayer.testnet.zama.org` (no API key needed)
- **Archive-Capable BSC Testnet RPC:** `https://bsc-testnet-rpc.publicnode.com` (default Binance seed node fails fork tests with `missing trie node` — always use `publicnode`!)
- **Explorer:** `https://testnet.bscscan.com`
- **tBNB Faucet:** `https://www.bnbchain.org/en/testnet-faucet`

### Proven Toolchain Versions & Gotchas
1. **Foundry binary path on this Mac:** `$HOME/.foundry/bin/forge` (`forge 1.8.3`). Always prefix shell commands with `export PATH="$HOME/.foundry/bin:$PATH"`.
2. **Solidity & Zama libs (`contracts/foundry.toml`):**
   - `solc_version = "0.8.24"`, `evm_version = "cancun"`, `optimizer = true`, `optimizer_runs = 50` (keeps runtime well under EIP-170 `24,576 B`).
   - Use `@fhevm/solidity` `0.14.9`, `@fhevm/forge` `0.14.1`, `encrypted-types` `0.4.0`, and OpenZeppelin `ReentrancyGuard`.
   - Inherit `ZamaBscConfig` (NOT `ZamaMultiChainConfig`) to save ~3 KB of runtime bytecode.
   - Deduplicate `FHE.allowThis` / `FHE.allow` via tiny internal helpers using `euint64.unwrap(...)` / `Impl.allow(...)`.
3. **Foundry BSC Testnet Broadcast Gotcha:**
   - `bsc-testnet-rpc.publicnode.com` reports `0 gwei` EIP-1559 base fee, causing Foundry default EIP-1559 broadcasts to quote `1 wei` and stall forever in mempool!
   - **ALWAYS broadcast with `--legacy --with-gas-price 1gwei`** (and pass `gasPrice: 1_000_000_000n` in Node `viem` scripts).
4. **Foundry Live BSC Testnet Fork Gotcha:**
   - Before calling `cUSDCMock.wrap()` in a fork test, call `forkUnknown(preForkTotalSupply, 1_000_000_000)` on `cUSDCMock.confidentialTotalSupply()` or Zama's fork harness reverts with `wasMintedHere == false` (`0xf493bd4d`).
   - In `@fhevm/forge`, `decrypt()` takes a wallet label string (e.g. `"alice"`) or private key, NOT an `address`; `decryptPublicWithSignatures` returns `(Plaintexts memory, bytes memory)` (`import {Plaintexts} from "@fhevm/forge/LibPlaintexts.sol";`).
5. **Frontend Zama SDK + RainbowKit / Wagmi v2 Gotcha:**
   - Install `@zama-fhe/sdk@3.9.2` and `@zama-fhe/react-sdk@3.9.2` alongside `wagmi@2.14`, `viem@2.23`, `@rainbow-me/rainbowkit@2.2`, `next@15.2`, `react@19`.
   - **DO NOT import `@zama-fhe/react-sdk/wagmi`** with `wagmi v2` (it expects `wagmi v3`'s `getConnection`/`watchConnection` and fails `next build`!).
   - Instead, bridge `wagmi v2` cleanly inside `Providers.tsx` using `@zama-fhe/sdk/viem`'s `createConfig({ publicClient, walletClient, chains: [zamaBscTestnet], relayers: { [zamaBscTestnet.id]: zamaWebRelayer() }, ...(typeof window === "undefined" ? { storage: memoryStorage } : {}) })` wrapped in `<ZamaProvider>`.
   - Call `sdk.encrypt({ values: [...], contractAddress, userAddress })` -> `{ encryptedValues, inputProof }`, `sdk.decryption.decryptValues([{ encryptedValue, contractAddress }])` (EIP-712 user decrypt), and `sdk.decryption.decryptPublicValues([handle])` -> `{ clearValues, abiEncodedClearValues, decryptionProof }` (KMS public decrypt).
   - In Node.js scripts using `@zama-fhe/sdk/node`, always call `sdk.dispose(); process.exit(0);` at the end of `--once` runs so the relayer handle doesn't hang.
6. **Already-Funded Testnet Deployer Wallet:**
   - The user's deployer wallet `0x1d1d2baD9f532220ab143798940bdC7B0b26cAdD` already holds `~0.28+ tBNB` on BSC Testnet (private key + Etherscan API key live in `/Users/apple/Desktop/Reckon/contracts/.env` — copy or reference only when user confirms, never commit or print secrets).

---

## 4. The 60-Second Judge Experience & Visual Design System

### Aesthetic Standard ("Swiss Institutional Privacy Terminal")
- **Ground:** Studio Alabaster `#F5F5F5`, elevated `#FFFFFF` hairline-bordered architectural cards (`border-black/[0.07]`), primary ink `#111111`, secondary `#6B6B70`, Geist Sans + Geist Mono tabular numerals.
- **Zero crypto-slop:** No neon green/purple dark-mode matrix themes, no glowing badges, no cluttered jargon. Clean Swiss banking minimalism that looks like a real institutional custody & agent treasury terminal (Linear / Stripe / Ramp meets Zama FHE).

### 4 Crisp Navigation Tabs (Every Single Flow Completes in <60 Seconds!)
1. **`/` — Vault & Blind Agent Firewall (Flagship Interactive Demo):**
   - **Header Controls:** `Shield cUSDC` 1-click onboarding modal (Mint 100 Test USDC → Wrap into ERC-7984 `cUSDC` → Enable `CofferVault` & `CofferRFQ` operators + Decrypt `cUSDC` balance), `How it works`, and Connect Wallet (`BSC Testnet 97`).
   - **Left Panel — My Confidential Vault:**
     - 1-click **"Create Coffer Vault"** → **Encrypted Deposit / Withdraw `cUSDC`** → **Decrypt Vault Balance** (`euint64` handle → live plaintext via EIP-712 permit).
     - **Encrypted Policy Firewall Config:** Owner sets hidden `Per-Tx Limit`, `Daily Limit`, `Total Allowance`, `Reserve Floor` (all encrypted together in 1 `sdk.encrypt` call!) and delegates an AI agent wallet (with 1-click **"Use My Connected Wallet as Demo Agent"** toggle so a judge can test the entire agent flow with 1 wallet!).
   - **Right Panel — Live Agent Execution & Attack Simulator:**
     - **Normal Agent Spend:** Enter recipient + amount → encrypts `euint64` → `agentSpend()` → shows live encrypted receipt (`encRequested`, `encExecuted`, `encApproved`) + 1-click **Decrypt Receipt**.
     - **1-Click "Simulate Prompt-Injection Attack":** Pre-fills an adversarial `$500` drain attempt against the vault's hidden `$20` policy → submits live on BSC Testnet → transaction succeeds with **zero revert & zero policy leak**, and decrypting the receipt reveals **`Requested: 500.00 cUSDC · Executed: 0.00 cUSDC · Approved: FALSE (Blocked by FHE Firewall)`**!
2. **`/rfq` — Homomorphic Sealed Quote & OTC Negotiation Desk:**
   - **Create Sealed Quote (Vendor View):** Post an encrypted ask price (`euint64`) for compute, data, or an OTC block.
   - **Fill Sealed Quote (Agent / Buyer View):** Enter an encrypted max bid (`euint64`) → `fillQuote()` clears at encrypted midpoint `(bid + ask) / 2` iff `bid >= ask` AND vault's hidden FHE firewall approves! Decrypt to see exact midpoint clearing price (or `0.00` if ask > bid or over policy!).
3. **`/disclosure` — Selective Disclosure & Compliance Console ("Control What You Reveal"):**
   - **1-Bit KMS Solvency Certificate:** Enter any public threshold (e.g. `$50.00`) → `requestSolvencyProof` → `sdk.decryption.decryptPublicValues` → `finalizeSolvencyProof` → renders an on-chain verified Solvency Badge (`Vault #1 ≥ $50.00 cUSDC — Verified via Zama KMS`) while raw balance stays hidden!
   - **Scoped Auditor View Keys (Two-Sided Live Proof):**
     - *As Vault Owner:* Grant Zama ACL access to any auditor `0x...` address for Balance, Receipts, or Policy scopes.
     - *As Auditor / Unauthorized Inspector:* Paste any Vault ID → click **"Inspect Vault"** → unauthorized wallets see live **`KMS ACL Denied`** proof; authorized auditors instantly decrypt exact balance & receipts!
4. **`/docs` & `/security` — Architecture, Confidentiality Boundary Matrix, Measured HCU Benchmarks, Verified BSC Testnet Contracts & Live `/api/mcp` Reference.**

---

## 5. Build Sequence (Target: Live Before Tue Dec 22, 10:00 UTC Zama Office Hours)

1. **Phase 1 — Contracts & Verification (`contracts/`):**
   - Implement `CofferVault.sol`, `CofferRFQ.sol`, `IERC7984.sol`, `DeployCofferTestnet.s.sol`.
   - Write comprehensive Foundry FHEVM unit tests, HCU cap assertions, ERC-7984 silent-zero attack tests, prompt-injection over-limit oblivious-zero tests, two-sided midpoint RFQ fuzz tests (`64+` runs), 1-bit KMS solvency proof tests, Auditor ACL negative+positive tests, AND a live BSC Testnet fork test against real `cUSDCMock` + real `FHEVMExecutor`.
2. **Phase 2 — Deploy & Verify on BSC Testnet (`97`):**
   - Broadcast with `--legacy --with-gas-price 1gwei --verify` on BscScan Testnet + Sourcify.
   - Seed 1–2 realistic vaults, live encrypted receipts (including a real blocked prompt-injection attempt!), 1 verified 1-bit KMS Solvency Certificate, and 2 active Sealed RFQs so the live site looks immediately alive to judges.
3. **Phase 3 — Institutional Next.js Frontend (`web/`):**
   - Build `/` (Vault + Blind Firewall + Prompt-Injection Simulator), `/rfq` (Sealed Midpoint RFQ Desk), `/disclosure` (1-Bit KMS Solvency + Scoped Auditor ACL Console), `/docs`, `/security`, `/api/*`, `/api/mcp`, `/llms.txt`, `/openapi.json`.
   - Run `typecheck`, unit tests, and `next build` cleanly.
4. **Phase 4 — Live Deploy (Vercel) + Demo Video + Tuesday Dec 22 Zama Office Hours:**
   - Deploy to public Vercel production URL, verify every route & live browser flow end-to-end, bring live demo to **Zama Developer Office Hours (Dec 22, 10:00 UTC)** for direct feedback, then record a killer 3-minute pitch video and submit on HackQuest well before **Jan 15, 2027**.
