# Architecture

This library is a client wrapper around the Building Blocks financial value transfer tracking smart contracts ([FVTT](https://github.com/wfp/bb-contracts-financial-value-tracking)).

Business rules for value transfer live in the FVTT contracts on-chain, defining how value moves through the system: issuance of tokenised assistance, transfer between wallets, adjustments, reversals, balance tracking, and permission management. Every organisation on the network uses the same contracts, and they are the only source of truth.

This library provides a strongly-typed interface to those contracts. The organisation running the client determines which tokens, what amounts, and who to send to; the library encodes that, signs it, submits it to the correct contracts, and returns the result.

Contracts own the business rules; this library handles the interactions with them.

## What the wrapper handles

Constructing a client fixes three things for its lifetime: a signing key, an organisation contract, and a currency and category configuration. Together they are an identity on the network; every call through the client acts as that identity.

One client is one organisation. Two organisations means two clients, each with its own key and contract; they share the chain, but their balances, roles, token catalogues, and nonces are separate. A single client cannot act as two organisations.

> [!NOTE]
> The library assumes the 1:1 org:client mapping but **DOES NOT** enforce it. Two clients that share a key but point at different contracts will compile, run, and then misbehave since there is nothing to coordinate them.

However, a single organisation may still run many workers if required. See [multi-worker](./multi-worker.md) for more detail.

Each client call encodes the contract interaction, manages the signing key, assigns the next nonce, submits the transaction, waits on the receipt, and converts between human amounts ("100 dollars") and the integer units a contract stores.

## Layers

The library is four stacked layers:

- **Namespaces** (`tokens`, `transfers`, `accounts`, `org`, `query`, `network`) are the public API surface. They shape parameters and delegate.
- **Operations** (`ValueOperations`, `AccountOperations`, `QueryOperations`) do the real work. They convert amounts, submit transactions, wait for and verify receipts, and sequence multi-step jobs. All state-changing calls wait for a confirmed receipt and return the operation hash and that receipt.
- **Contract adapters** (`TokenService`, `WalletService`, `OrganizationService`) are one per contract. Each makes a single raw call in native types and returns a hash.
- **Chain** (`ClientService`, `NonceService`, `ReceiptService`, `OperationService`, `ConfigService`) is transport. These create clients, assign nonces, poll receipts, handle retries, and read config.

All layers are logged using the following convention:

```typescript
this.logger.<level>("layer.service.method::scope", { ...context });

// For example:
this.logger.debug("api.network.getBlock::called", { blockNumber: 1234 });
this.logger.log("service.nonce.getNextNonce::fallback", { message: "..." });
this.logger.warn("api.network.getEventLogs::retry", { attempt: 10, address: "0x00", event });
this.logger.error("ops.account.deployToken::failed", { category: "FOOD", address: "0x00", error, ... });
```

### Types

Below the contract adapters, everything is native: integer amounts, raw addresses and hashes, numeric timestamps. Above operations, everything is human: `BigNumber` amounts, `Date` timestamps, domain shapes like `Balance` and `TokenContract`. Operations is the translation layer between the two in both directions.

For example, `client.tokens.load(token, wallets, amounts)`, traced down and back, follows this path:

1. Namespace `tokens` passes the parameters down.
2. `ValueOperations` reads the organisation and key from config, converts each `BigNumber` to the contract's integer units, and calls the adapter.
3. `TokenService` makes the raw `load` call.
4. `OperationService` handles the signing, nonce resolution, gas estimation, and retry logic.
5. `TokenService` returns the hash.
6. `ValueOperations` hands the hash to `ReceiptService`, which either waits for the receipt from the chain or defers to a supplied strategy, confirms success, and returns `{ hash, receipt }` to the consumer.

One call with a `BigNumber` produces a mined, verified result. Conversion, nonce, waiting, and retrying are each handled on the layer that owns them.

### Extension points

This library only handles contract interaction; it does not keep a database and it does not emit events. Where it needs external data, it exposes an extension point for the consumer to implement within their own systems. Today, two extension points are exposed for low-level operations:

`NonceService` assigns the next nonce for a signing key, and by default, reads the count directly from the chain with an in-process mutex. Any consumer running multiple workers may supply a `NonceStrategy` to manage this themselves; if supplied, any nonce decision is deferred to it.

`ReceiptService` resolves the receipt for a submitted transaction, and by default, polls the chain until the receipt appears or a retry limit is reached. A consumer may inject their own `ReceiptStrategy` to defer receipt handling onto their own services as needed.

Both of these extensions follow the same pattern: the library asks for a value it cannot derive on its own, and the consumer must provide it. See [multi-worker](./multi-worker.md) for more detail.

## Constructing a client

A client is tied to a single organisation contract; to construct a client, the consumer can either:

1. Provide addresses for its own organisation contract, wallet-factory, and token-factory, then call `createBlockchainClient`;
2. Provide the address for the system registrar contract and the organisation name, then call `await createBlockchainClientFromRegistrar` which resolves the relevant runtime addresses on startup.

Both produce the same client. The full option set is in [configuration](./configuration.md).
