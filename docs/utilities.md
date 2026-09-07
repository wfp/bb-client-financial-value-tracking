# Utilities

Several exports are usable on their own, without a client.

## Token selection

`transfers.spend` takes the exact tokens and amounts to move. When a wallet holds several tokens of a category, choosing which to draw from is the consumer's decision, delegating to `TokensForTransfer`; the client uses this same logic internally.

`select(txAmount, tokens, priorityTokens)` accumulates tokens until their balances cover `txAmount`, then returns the amount to take from each. It runs in two passes. The first draws only from tokens that also appear in `priorityTokens`, each capped at its given priority balance; this is how a caller spends particular tokens first, such as those closest to expiry. The second pass draws from the remaining tokens in order until the target is met. From each token it takes the smaller of that token's balance and the amount still outstanding, so no token is over-drawn.

If the combined balance of every supplied token is still short of `txAmount`, selection throws `TokensSelectionException`. The candidate set is the list passed in, typically the active holdings from `query.tokenBalances`.

## Squashing

`TokensSquasher.squash(tokens)` merges entries that share an address, summing their balances, and preserves first-seen order. It produces one figure per address from a set of holdings that may list the same token more than once.

## Recovering a private key

`accounts.createCredentials` returns a private key encrypted under the configured `cryptoKey`, alongside the initialization vector used to encrypt it. That encrypted form is what the consumer stores and, to sign with the key later, it must be decrypted by `decryptPrivateKey({ cryptoKey, ciphertext, iv })`, returning the usable key. 

It is the inverse of the encryption `createCredentials` applies, and it needs no client. The `cryptoKey` must be the one the credentials were created under; a different key cannot decrypt them.

## BigNumber

`BigNumber` is re-exported from [bignumber.js](https://mikemcl.github.io/bignumber.js/), so amounts use the same type flowing in and out of the client without adding the dependency separately. The library sets its global rounding mode on import; using this export rather than a separate install keeps that configuration consistent.
