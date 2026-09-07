# Errors

The library signals failure two ways. Most failures throw a typed exception. A few operations complete several on-chain steps and can partially succeed; those do not throw on a later-step failure but report it through nullable fields on the result. This page covers both.

## Exceptions

Every exception the library throws is a typed subclass of `Error`, exported from the package. Each carries a message naming what failed; catching by class lets a consumer branch on the failure without parsing strings.

| Category | Exception | Raised when |
|----------|-----------|-------------|
| Config | `ConfigurationMissingException` | A required config field is absent at construction. |
| Config | `InvalidConfigurationException` | A config field is present but malformed (bad key, bad address, non-positive chain ID). |
| Resolution | `RegistrarResolutionException` | The registrar cannot resolve a name, or a registrar read reverts. Carries the underlying error as `cause`. |
| Submission | `GasEstimationException` | Gas estimation for a write fails. |
| Submission | `NotEnoughFundsException` | Gas estimation fails specifically because the signing account lacks funds. Subclass of `GasEstimationException`. |
| Submission | `AddressBlockedException` | Nonce generation is disabled for an address a `NonceStrategy` has blocked. |
| Submission | `MaxRetryAttemptsReachedException` | A read or write exhausts its retry attempts. |
| Confirmation | `TransactionFailedException` | A transaction is submitted but its receipt reports failure, or no receipt resolves. |
| Confirmation | `ReceiptNotAvailableException` | A receipt cannot be fetched after all poll attempts. Carries `transactionHash`. |
| Lookup | `TokenNotFoundException` | A token cannot be found by the given address or ID. |
| Lookup | `CategoryTokenMappingNotFoundException` | A category has no entry in `categoryToTokenId`. |
| Lookup | `ProxyWalletEventNotFoundException` | An expected event is absent from a transaction receipt. |
| Input | `ArrayLengthMismatchException` | Two paired input arrays (such as wallets and amounts) differ in length. |
| Input | `TokensSelectionException` | Token selection cannot cover the requested amount. |

## Partial success

Some operations perform more than one on-chain step. Provisioning a wallet deploys it, authorises the key, and assigns a role; deploying a token creates it and then writes its metadata. If a later step fails after an earlier one has committed, throwing would discard the fact that the earlier step already happened on-chain.

These operations return a result whose mandatory fields cover the steps that must succeed for the operation to begin, and whose nullable fields cover the later steps. A `null` field means that step did not complete. The consumer inspects the result, determines what committed, and handles recovery.

| Operation | Result | Mandatory | Nullable |
|-----------|--------|-----------|----------|
| `accounts.provision` | `ProvisionResult` | `wallet`, `walletCreation` | `walletAuthorization`, `roleAssignment` |
| `accounts.authorize` | `AuthorizeResult` | - | `walletAuthorization`, `roleAssignment` |
| `tokens.deploy` | `DeployTokenResult` | `address`, `clusterId`, `tokenCreation` | `metadataWrite` |

A provisioned wallet with a `null` `roleAssignment` exists on-chain but has no role; the wallet address is known and the role can be assigned separately. A deployed token with a `null` `metadataWrite` is usable but not yet filterable by category until its metadata is written. In both cases the committed work is not lost, and the gap is explicit in the result rather than hidden behind an exception.

## Which failures throw and which report

A single-step operation throws on failure. Every write that is one transaction - `tokens.load`, `transfers.spend`, and the rest - either returns its `{ hash, receipt }` or throws.

A multi-step operation throws only if it cannot get far enough to return a result at all; once its mandatory steps commit, later failures are reported through nullable fields rather than thrown. This keeps the boundary clear: an exception means nothing usable happened, a result with a `null` field means something did.
