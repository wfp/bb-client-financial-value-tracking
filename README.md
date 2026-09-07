# @building-blocks/client-fvtt

A TypeScript client for the [Financial Value Transfer Tracking](https://github.com/wfp/bb-contracts-financial-value-tracking) smart contracts, the on-chain layer of the Building Blocks humanitarian assistance network.

## What it is

Building Blocks is an inter-agency network for delivering tokenised assistance (cash, food) to shared beneficiaries, using a permissioned blockchain as the shared record of what is loaded, spent, and reclaimed. This library provides a client to interface with the smart contracts on the network.

- **Agency-agnostic.** One client targets one organisation contract, set at construction.
- **Natural types in and out.** Pass `BigNumber` amounts and `Date` timestamps; conversion to on-chain integers happens inside. Reads return domain types like `Balance` and `TokenContract`, not raw ABI output.
- **Receipt-aware writes.** Every write waits for and validates its receipt and returns `{ hash, receipt }`. Multi-step operations report partial success through nullable result fields rather than throwing halfway.
- **No persistence coupling.** The library never calls back into a database or emits events. This is delegated to the consumer.

## How it works

The public API is six namespaces, grouped by what the contracts do:

| Namespace | Purpose |
|-----------|---------|
| `client.tokens` | Token supply & lifecycle: `load`, `reclaim`, `swap`, `deploy`, `updateValidity` |
| `client.transfers` | Value movement between wallets: `spend`, `adjust` |
| `client.accounts` | Wallet provisioning & authorisation: `createCredentials`, `provision`, `authorize`, `revoke` |
| `client.org` | Organisation control: `authorizeTransfer`, `revokeTransfer`, `pause`, `unpause` |
| `client.query` | Application reads: `balance`, `tokens`, `tokenAccounting`, `isAuthorized`, … |
| `client.network` | Chain reads: `getLatestBlock`, `getBlock`, `getBlockReceipts`, `getEventLogs` |

Internally the code is layered (chain, contracts, operations, api). Blockchain-native types (`bigint`, `Address`, `Hash`) stay at the contract layer and below; human-facing types (`BigNumber`, `Date`) live at the operations layer and above. See [docs/architecture.md](docs/architecture.md) for detail.

## Getting started

### Prerequisites

- Node.js 20+
- A reachable JSON-RPC endpoint for the target chain
- Either the `SystemRegistrar` address (recommended) or the three contract addresses directly: organisation, wallet factory, token factory

### Install

```bash
npm install @building-blocks/client-fvtt viem
```

`viem` is a peer dependency.

### Create a client

There are two ways to construct a client, both fully supported.

**From the registrar (recommended).** Supply the `SystemRegistrar` address and an organisation name; the client resolves the organisation, wallet-factory, and token-factory addresses on-chain at construction. This is the minimum amount of information to build a client.

```ts
import { createBlockchainClientFromRegistrar, BigNumber } from '@building-blocks/client-fvtt';

const client = await createBlockchainClientFromRegistrar({
  nodeUrl: process.env.RPC_URL!,
  chainId: Number(process.env.CHAIN_ID!),
  deployerAuthorizedSecret: process.env.DEPLOYER_AUTHORIZED_SECRET! as `0x${string}`,
  registrarAddress: process.env.REGISTRAR_ADDRESS! as `0x${string}`,
  organizationName: 'WFP',
  categoryToTokenId: { FOOD: 'FOOD-TOKEN-ID' },
  cryptoKey: process.env.CRYPTO_KEY!,
  currency: { name: 'USD', fractionDigits: 2 },
});
```

**From explicit addresses.** Supply the three contract addresses directly, skipping registrar resolution.

```ts
import { createBlockchainClient, BigNumber } from '@building-blocks/client-fvtt';

const client = createBlockchainClient({
  nodeUrl: process.env.RPC_URL!,
  chainId: Number(process.env.CHAIN_ID!),
  deployerAuthorizedSecret: process.env.DEPLOYER_AUTHORIZED_SECRET! as `0x${string}`,
  organizationContractAddress: process.env.ORGANIZATION_CONTRACT_ADDRESS! as `0x${string}`,
  walletFactoryContractAddress: process.env.WALLET_FACTORY_CONTRACT_ADDRESS! as `0x${string}`,
  tokenFactoryContractAddress: process.env.TOKEN_FACTORY_CONTRACT_ADDRESS! as `0x${string}`,
  categoryToTokenId: { FOOD: 'FOOD-TOKEN-ID' },
  cryptoKey: process.env.CRYPTO_KEY!,
  currency: { name: 'USD', fractionDigits: 2 },
});
```

Both return the same client. The only differences are that the registrar factory is `async` (it makes on-chain reads) and takes `registrarAddress` + `organizationName` in place of the three addresses. Config is validated at construction; see [docs/configuration.md](docs/configuration.md) for more information.

### A first value cycle

```ts
// Deploy a token, fund a wallet, read the balance back
const { address: token } = await client.tokens.deploy({
  category: 'FOOD',
  startDate: new Date(),
  expireDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
});

await client.tokens.load({ token, wallets: [beneficiary], amounts: [new BigNumber(100)] });

const balance = await client.query.balance({ wallet: beneficiary });
```

### Runnable examples

End-to-end scripts live in [`examples/`](examples/). Each builds its own client from environment variables and demonstrates one workflow.

> [!IMPORTANT]
> These run against a live chain: a Hyperledger Besu stack (with the FVTT contracts deployed) must be running and reachable at `RPC_URL`.

| Script | Args | Demonstrates |
|--------|------|--------------|
| `create-new-account.ts` | `<beneficiary\|vendor>` | Provision a wallet and print a spendable key |
| `fund-and-spend.ts` | `<beneficiaryWallet> <beneficiaryKey> <vendorWallet>` | Deploy a token, load it, spend to a vendor |
| `token-selection.ts` | `<beneficiaryWallet> <beneficiaryKey> <vendorWallet>` | Select tokens across holdings to satisfy a spend |
| `reverse.ts` | `<beneficiaryWallet> <beneficiaryKey> <vendorWallet>` | Reverse a spend via a negative adjust |
| `adjust-up.ts` | `<beneficiaryWallet> <beneficiaryKey> <vendorWallet>` | Correct an underpayment via a positive adjust |
| `wallet-statement.ts` | `<wallet>` | Compose the query namespace into a read-only statement |
| `network-info.ts` | - | Read peer count and latest block |

All but `network-info.ts` construct via the registrar (`createBlockchainClientFromRegistrar`); `network-info.ts` uses the explicit-address `createBlockchainClient`. Start with `create-new-account.ts` to produce a provisioned wallet and key, then feed those into the others:

```bash
tsx examples/create-new-account.ts beneficiary
tsx examples/fund-and-spend.ts <beneficiaryWallet> <beneficiaryKey> <vendorWallet>
```

## Development

```bash
npm run build     # bundle to dist/ (ESM + type declarations) via tsup
npm test          # run the unit suite (jest)
npm run watch     # typecheck in watch mode
```

## Documentation

- [Architecture](docs/architecture.md): layers, boundaries, how a call flows
- [API](docs/api.md): the six namespaces and what each does
- [Configuration](docs/configuration.md): every option, validation, extension points
- [Multi-worker](docs/multi-worker.md): nonce and receipt coordination across workers
- [Error Handling](docs/errors.md): exceptions and partial-success semantics
- [Utilities](docs/utilities.md): token selection, squashing, key decryption

## License

AGPL-3.0-or-later
