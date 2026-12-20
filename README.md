# Coffer

Confidential AI Agent Treasuries, Blind FHE Policy Firewalls, Homomorphic Sealed RFQ Settlement, and 1-Bit KMS Solvency Certificates on BNB Smart Chain Testnet (`chainId 97`), powered by **Zama Protocol (FHEVM)** & **ERC-7984 `cUSDC`**.

## Verified BNB Smart Chain Testnet (`97`) Deployments

| Contract | Address | Verification |
| :--- | :--- | :--- |
| **`CofferVault`** | `0xA5af77fb1ec81c1bb9026294Cc67f3D30eBc5128` | [BscScan](https://testnet.bscscan.com/address/0xA5af77fb1ec81c1bb9026294Cc67f3D30eBc5128#code) · [Sourcify Exact Match](https://sourcify.dev/#/lookup/0xA5af77fb1ec81c1bb9026294Cc67f3D30eBc5128) |
| **`CofferRFQ`** | `0xAab3e27AFdeB4E9E28E9D9aFcE257DCffb2d9255` | [BscScan](https://testnet.bscscan.com/address/0xAab3e27AFdeB4E9E28E9D9aFcE257DCffb2d9255#code) · [Sourcify Exact Match](https://sourcify.dev/#/lookup/0xAab3e27AFdeB4E9E28E9D9aFcE257DCffb2d9255) |
| **`cUSDCMock` (ERC-7984)** | `0xbD875FBC6048461f703691793049Da082CeF9e78` | [BscScan](https://testnet.bscscan.com/address/0xbD875FBC6048461f703691793049Da082CeF9e78) |
| **`USDCMock` (ERC-20)** | `0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC` | [BscScan](https://testnet.bscscan.com/address/0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC) |

## Architecture

- **`contracts/`** — Ownerless, immutable, 0% fee Solidity (`0.8.24`, Cancun) contracts inheriting `ZamaBscConfig` + OpenZeppelin `ReentrancyGuard`, Foundry FHEVM unit/HCU/fuzz/fork test suites (`21/21` passing, `256` fuzz runs), deployment script, and live BSC Testnet seeding script.
- **`web/`** — Institutional Next.js 15 terminal (`/` Vault & Blind FHE Policy Firewall + 1-click Prompt-Injection Attack Simulator, `/rfq` Homomorphic Sealed Midpoint Desk, `/disclosure` 1-Bit KMS Solvency & Scoped Auditor Console, `/docs`, `/security`) plus AI-Agent Native MCP & discovery endpoints (`/api/mcp`, `/llms.txt`, `/skill.md`, `/openapi.json`).

## Measured HCU Budgets (Foundry `@fhevm/forge`)

| Operation | Measured Tx HCU | % of Zama 20M Cap | Measured Depth |
| :--- | ---: | ---: | ---: |
| `deposit()` | 693,064 | 3.47% | 369,000 |
| `withdraw()` | 900,064 | 4.50% | 576,000 |
| `setAgentPolicy()` | 32 | < 0.01% | 32 |
| `agentSpend()` | 2,427,096 | 12.14% | 813,000 |
| `fillQuote()` | 2,923,096 | 14.62% | 1,098,000 |
| `requestSolvencyProof()` | 116,000 | 0.58% | 116,000 |

## Quickstart

### Contracts
```bash
cd contracts
npm install
forge test -vv
```

### Frontend
```bash
cd web
npm install --legacy-peer-deps
npm run dev
```

See [COFFER_BLUEPRINT.md](./COFFER_BLUEPRINT.md) and [contracts/deployments/bsc-testnet.json](./contracts/deployments/bsc-testnet.json) for full specifications and live on-chain transaction proofs.
