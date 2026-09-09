# API

The client exposes six namespaces, grouped by contract function. This page describes the surface of each and what every method does; parameter and return types are on the exported types themselves. Writes return an `OperationResult` (`{ hash, receipt }`) unless noted, and reads return the domain types described in the type declarations.

> [!NOTE]
> `tokens` changes how much value exists or what type it is, `transfers` moves existing value between wallets.

## tokens

Token supply and lifecycle. Every operation is ORG_ADMIN, signed by the deployer key from config. These change supply or token state; they do not produce an on-chain transfer record.

- `load` mints value of a token into one or more wallets. This is how assistance is issued.
- `reclaim` burns value back out of a wallet, the inverse of `load`.
- `swap` exchanges one token for another within a wallet, converting both sides at their configured precision.
- `deploy` creates a new token with a validity window, then writes its metadata. It returns a `DeployTokenResult`; the metadata step is nullable on partial success, covered in [errors](./errors.md).
- `updateValidity` changes an existing token's validity window.

## transfers

Value movement between wallets. Both operations act on value that already exists, and both generate an on-chain transaction record.

- `spend` moves value from one wallet to another, signed by the sender and routed through their proxy wallet. It returns a `SpendResult`, which adds `onChainTxId` - the identifier a later `adjust` needs to target this transfer.
- `adjust` corrects a past transfer, admin-signed against its `onChainTxId`. A positive amount moves more value in the original direction; a negative amount reverses value back. This is how an overpayment is reversed or an underpayment topped up.

## accounts

Wallet and account provisioning. The on-chain operations are ORG_ADMIN, signed by the deployer key.

- `createCredentials` generates a keypair and encrypts the private key under the configured `cryptoKey`. It is synchronous and off-chain - no transaction is sent. The encrypted result is what a consumer stores; see `decryptPrivateKey` in [utilities](./utilities.md) for recovering the key to sign with.
- `provision` performs the full setup for a new holder: deploy a proxy wallet, authorise the key against it, and assign a role. It returns a `ProvisionResult` whose later steps are nullable on partial success.
- `authorize` re-authorises an existing wallet, for example after a key rotation. Same partial-success semantics as `provision`.
- `revoke` removes a wallet's authorisation.

## org

Organisation configuration and control - the setup of the org contract itself. All ORG_ADMIN.

- `authorizeTransfer` permits holders of one role to transfer to holders of another, an entry in the transfer-authorisation matrix.
- `revokeTransfer` removes such a permission.
- `pause` halts operations on the organisation contract.
- `unpause` lifts a pause.

## query

Application-level reads. No signing, no gas, no side effects. Returns domain types directly.

- `balance` returns the summed value per category for a wallet, at a given token status.
- `balanceDetailed` returns the same wallet split into one balance per status (active, expired, future, and so on).
- `balanceForTokens` returns the wallet's balance in each of a specific list of tokens.
- `tokens` returns the organisation's token catalogue, optionally filtered by expiration status.
- `tokenBalances` returns the individual tokens a wallet holds, with balances, grouped by category.
- `tokenAccounting` returns the signed value flows for a token (minted, burned, spend and adjust in/out) for reconciliation. It reads at a specific block, so it takes a `Block` - obtained from the `network` namespace.
- `isAuthorized` reports whether an account is authorised on a wallet.
- `isPaused` reports whether the organisation contract is paused.
- `userRole` returns the role assigned to an account.
- `isTransferAuthorized` reports whether one role may transfer to another.

## network

Chain-level reads, below the organisation. No signing.

- `getLatestBlock` returns the most recent block.
- `getBlock` returns a block by number.
- `getTransaction` returns a transaction by hash. The consumer reads whatever fields they need from it (for example `nonce` for audit or reconciliation).
- `getTransactionCount` returns the number of transactions an address has sent - its next nonce. A consumer with a custom `NonceStrategy` can use this to resolve a nonce on-chain, for example as a fallback when their store has no record for an address.
- `getTransactionReceipt` returns the receipt for a transaction hash, polling the chain until it is mined or the retries are exhausted, and returns `null` if it never resolves. A consumer with a custom `ReceiptStrategy` can use this to resolve a receipt on-chain, for example as a fallback when their store has no record for a hash. It always reads from the chain, regardless of any configured strategy.
- `getBlockReceipts` returns all transaction receipts in a block, using the configured receipt method.
- `getEventLogs` returns event logs matching a filter.
- `getPeerCount` returns the node's peer count.
