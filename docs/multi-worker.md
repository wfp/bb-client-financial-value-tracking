# Multi-worker deployments

A client is safe to run as a single process by default. Running several workers that share one signing key - multiple instances submitting from the same `deployerAuthorizedSecret` - needs coordination the library cannot provide alone. This is most applicable to nonce assignment and (optionally) receipt resolution; solutions to both of which are supplied through `ClientOptions` during client construction.

```ts
const client = createBlockchainClient(config, { nonceStrategy, receiptStrategy, logger });
```

Every transaction from an account carries a strictly increasing nonce, and a node accepts a transaction only if its nonce is the account's next expected value. Two transactions submitted with the same nonce collide: one is mined, the other is rejected.

By default, the `NonceService` reads the next nonce from the chain with `getTransactionCount` and serialises concurrent reads for one address with an in-process mutex. A second worker has its own mutex and its own memory, and knows nothing of what the first is about to submit, so both can read the same nonce and both build a transaction around it. No in-process mechanism can prevent this; the coordinator has to be shared across workers.

The same holds for receipts when they are resolved from a shared store, such as an observer writing receipts to a database, rather than by each worker polling the chain.

> [!NOTE]
> This library does not implement an off-chain persistence layer. It asks the strategy for a nonce or a receipt and decides what to do with the answer; if provided, the strategy owns any shared store.

## NonceStrategy

A `nonceStrategy` replaces the default chain-read-and-mutex entirely. When one is present the library does no local nonce handling, and the strategy becomes the single source of truth, backed by whatever store all workers can reach.

```ts
interface NonceStrategy {
  getNextNonce(address: Address): Promise<number>;
  isAddressBlocked(address: Address): Promise<boolean>;
  onTransactionFailed(address: Address, reason: string): Promise<void>;
  deleteNonceRecord(address: Address): Promise<void>;
}
```

| Method | Responsibility |
|--------|----------------|
| `getNextNonce` | Atomically reserve and return the next nonce for `address`. The reserve-and-increment must be atomic in the shared store; this is the method that has to be safe across workers. |
| `isAddressBlocked` | Report whether an address is held back from submitting, for example after a detected desync. Checked before work is assigned. |
| `onTransactionFailed` | Called when a transaction fails, to record a desync, block the address, and raise any alert. |
| `deleteNonceRecord` | Clear the stored nonce for an address, resetting it as part of recovery. |

A minimal implementation persists a nonce per address and increments it atomically:

```ts
const nonceStrategy: NonceStrategy = {
  async getNextNonce(address) {
    return db.reserveNextNonce(address); // atomic increment under a row lock
  },
  async isAddressBlocked(address) {
    return db.isBlocked(address);
  },
  async onTransactionFailed(address, reason) {
    await db.block(address, reason);
    await alert(`nonce desync for ${address}: ${reason}`);
  },
  async deleteNonceRecord(address) {
    await db.clearNonce(address);
  },
};
````

A strategy that needs an on-chain nonce - for example to seed its store the first time it sees an address, or as a fallback when it has no record - can read one through `client.network.getTransactionCount(address)` rather than constructing its own client.

## ReceiptStrategy

By default, the library polls the chain for a receipt on a fixed interval and returns `null` if it never appears. When receipts already exist in a shared store - an observer writing them as blocks are produced - a `receiptStrategy` lets workers read from there instead.

```ts
interface ReceiptStrategy {
  getTransactionReceipt(hash: Hash): Promise<TransactionReceipt | null>;
}
```

> [!IMPORTANT]
> If a strategy is provided, the library offloads all receipt operations to the consumer; resolving the receipt, including waiting for the transaction to mine, and reporting back becomes the strategy's responsibility.

If a strategy just does a single lookup and returns `null` because the transaction has not mined yet, the calling operation takes that `null` without further checks: it means "not resolved," the same as a poll that ran out of attempts, and raises a `no receipt` error. So `null` has to mean the receipt genuinely will not appear, not simply that it has not appeared yet.

Which approach is correct depends on what sits behind the strategy. If an observer is populating a shared store, a single quick read is fine: a miss just means the observer has not caught up, and the receipt should be there shortly. If the strategy reads straight from the chain with no observer, it has to do the waiting itself. Rather than standing up its own client, it can call `client.network.getTransactionReceipt(hash)`, which polls the chain and returns the receipt or `null` - the same read the library uses internally, and it bypasses the strategy so there is no recursion.

```ts
const receiptStrategy: ReceiptStrategy = {
  async getTransactionReceipt(hash) {
    const cached = store.get(hash);
    if (cached) return cached;
    const receipt = await client.network.getTransactionReceipt(hash);
    if (receipt) store.set(hash, receipt);
    return receipt;
  },
};
```

`examples/multi-worker.ts` implements this second shape.
