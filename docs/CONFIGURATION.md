# Configuration

A client takes two arguments: a config object that defines its identity and connection, and an optional `options` object for logging and extension points.

## Blockchain config

The config shape depends on how the contract addresses are supplied.

1. If a consumer can provide `organizationContractAddress`, `walletFactoryContractAddress`, and `tokenFactoryContractAddress` at construction time, they should use `createBlockchainClient`.
2. If a consumer wishes to resolve those addresses on-chain, they can provide a `registrarAddress` and an `organizationName` to `createBlockchainClientFromRegistrar`; the relevant contract addresses are resolved by `viem` first, then the client is built and returned.

All other fields are identical between the two approaches.

### Fields

| Category | Field | Type | Required | Default | Notes |
|----------|-------|------|----------|---------|-------|
| Connection | `nodeUrl` | `string` | yes | - | JSON-RPC endpoint for the network. |
| Connection | `chainId` | `number` | yes | - | Chain ID of the network. |
| Connection | `archiveNodeUrl` | `string` | no | `nodeUrl` | Archive node for historical reads. |
| Connection | `clientType` | `'besu' \| 'parity'` | no | `'parity'` | Node implementation. |
| Connection | `getBlockReceiptsMethod` | `'eth' \| 'parity'` | no | `'parity'` | RPC method used to fetch block receipts. |
| Identity | `deployerAuthorizedSecret` | `Hex` | yes | - | Signing key for the organisation. `0x`-prefixed, 32 bytes. |
| Identity | `cryptoKey` | `string` | yes | - | Key used to encrypt stored private keys. `0x`-prefixed, 32 bytes. |
| Identity | `currency` | `{ name: string; fractionDigits: number }` | yes | - | Sets the decimal precision for amount conversion. |
| Identity | `categoryToTokenId` | `Record<string, string>` | yes | - | Maps category names to on-chain token IDs. |
| Addresses | `organizationContractAddress` | `Address` | yes¹ | - | The organisation contract this client acts as. |
| Addresses | `walletFactoryContractAddress` | `Address` | yes¹ | - | Wallet factory for provisioning proxy wallets. |
| Addresses | `tokenFactoryContractAddress` | `Address` | yes¹ | - | Token factory for deploying tokens. |
| Registrar | `registrarAddress` | `Address` | yes² | - | The deployed `SystemRegistrar` contract. |
| Registrar | `organizationName` | `string` | yes² | - | Organisation ENS label; `.org` is appended internally. |
| Tuning | `gasEstimationMultiplier` | `number` | no | `1.1` | Multiplier applied to the estimated gas of a write. |
| Tuning | `receiptFetchInterval` | `number` | no | `2500` | Milliseconds between receipt-poll attempts. |
| Tuning | `retryOnSpecificErrors` | `boolean` | no | `false` | Restrict retries to classified, retryable errors. |
| Tuning | `devAutoFundAccounts` | `boolean` | no | `false` | Fund new accounts via `anvil_setBalance`. Dev and test only. |

> ¹ Required in `BlockchainClientConfig` (the `createBlockchainClient` path).
>
> ² Required in `RegistrarClientConfig` (the `createBlockchainClientFromRegistrar` path); replaces the three contract addresses.

### Validation

Config is validated at construction, before any network call. A missing required field raises `ConfigurationMissingException`; a malformed one raises `InvalidConfigurationException` naming the field and the reason. The checks are:

- `nodeUrl` must be present and non-empty.
- `chainId` must be a positive integer.
- `deployerAuthorizedSecret` and `cryptoKey` must each be a `0x`-prefixed, 32-byte hex string.
- The three contract addresses must each be a valid address (after they have been resolved).
- `categoryToTokenId` and `currency` must be present.

Keys are the most common failure. Both `deployerAuthorizedSecret` and `cryptoKey` are 32-byte values written as 66 characters: `0x` followed by 64 hex digits. A value that is quoted, truncated, or missing its prefix fails this check at construction.

## Options

The second argument to either factory is a `ClientOptions` object. Every field is optional.

| Field | Type | Default | Notes |
|-------|------|---------|-------|
| `logger` | `Logger` | `consoleLogger` | Receives the library's structured log output. |
| `nonceStrategy` | `NonceStrategy` | in-process default | Cross-worker nonce coordination. |
| `receiptStrategy` | `ReceiptStrategy` | chain polling | Receipt resolution from a consumer-maintained store. |

### logger

`Logger` is a set of optional level methods, each taking a message and an optional context object:

```typescript
interface Logger {
  namespace?: string;
  log?(message: string, context?: Record<string, unknown>): void;
  debug?(message: string, context?: Record<string, unknown>): void;
  warn?(message: string, context?: Record<string, unknown>): void;
  error?(message: string, context?: Record<string, unknown>): void;
}
```

Any object satisfying this shape is accepted, so an existing logger can be adapted directly. When no logger is supplied the library uses `consoleLogger`, which writes each level to the matching `console` method. Because every method is optional, a logger may implement only the levels it cares about; the missing ones are simply not called.

### nonceStrategy and receiptStrategy

These are the extension points for multi-worker deployments. `nonceStrategy` replaces the default in-process nonce assignment with a coordinator every worker can reach, and `receiptStrategy` replaces chain polling with reads from a shared store. Both default to a working single-process implementation, so neither is needed until an organisation runs more than one worker. Their interfaces and the reasoning behind them are in [multi-worker](./multi-worker.md).
