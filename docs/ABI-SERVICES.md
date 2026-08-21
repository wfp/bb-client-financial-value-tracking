# ABI Services (Smart Contract Interaction)

## Overview

ABI services provide typed interfaces to Ethereum smart contracts. They are **internal to the blockchain module** and should never be imported directly by application code.

**Location:** `shared/src/blockchain/abi/`

**Total Services:** 6

---

## Service Reference

| Service | Contract | Purpose |
|---------|----------|---------|
| **OrganizationAbiService** | Organization | Main contract (mint, burn, transfer, adjust, balanceOf) |
| **ExpiringTokenAbiService** | ExpiringToken | Token-specific operations (metadata, accounting) |
| **ProxyWalletAbiService** | ProxyWallet | Wallet operations (execute calls) |
| **WalletFactoryAbiService** | WalletFactory | Wallet creation |
| **TokenFactoryAbiService** | TokenFactory | Token deployment |
| **ParityAbiService** | N/A | Direct RPC calls (parity_getBlockReceipts) |
| **EthAbiService** | N/A | Direct RPC calls (eth_getBlockReceipts) |

---

## 1. OrganizationAbiService

**Purpose:** Main organization contract for all token operations.

**Location:** `abi/organization-abi.service.ts`

**Contract:** Organization.sol

### Read Methods

#### getTokensCount(): bigint
Returns total number of deployed tokens.

#### getValidities(from, to): { validFrom[], validUntil[], metadata[], tokenAddresses[] }
Gets token validity information for range.

#### balanceOf(account, tokens, blockNumber?): bigint[]
Gets balances for multiple tokens. Supports historical queries.

**Features:**
- Returns zeros for unknown tokens (graceful handling)
- Supports archive node for historical balances

#### getTokenById(tokenId): Address
Gets token address by cluster ID.

#### doesTokenExist(tokenId): boolean
Checks if token exists on blockchain.

### Write Methods

#### mint(params): Hash
Mints tokens to beneficiaries.

```typescript
const hash = await organizationAbiService.mint({
    token: tokenAddress,
    beneficiaries: ['0x...', '0x...'],
    amounts: [100n, 200n],
    byKey: authorizedSecret
});
```

#### burn(params): Hash
Burns tokens from account.

```typescript
const hash = await organizationAbiService.burn({
    beneficiary: proxyAddress,
    tokens: ['0x...', '0x...'],
    amounts: [50n, 75n],
    byKey: authorizedSecret
});
```

#### transfer(params): Hash
Transfers tokens between accounts.

```typescript
const hash = await organizationAbiService.transfer({
    txId: '0x...',
    from: beneficiaryProxy,
    to: vendorProxy,
    tokens: ['0x...'],
    amounts: [100n],
    byKey: authorizedSecret
});
```

#### adjust(params): Hash
Adjusts transaction (positive or negative amounts).

```typescript
// Adjust up (positive)
const hash = await organizationAbiService.adjust({
    txId: originalTxId,
    from: beneficiaryProxy,
    to: vendorProxy,
    tokens: ['0x...'],
    amounts: [10n],  // positive = adjust up
    byKey: authorizedSecret
});

// Adjust down / reverse (negative)
const hash = await organizationAbiService.adjust({
    txId: originalTxId,
    from: beneficiaryProxy,
    to: vendorProxy,
    tokens: ['0x...'],
    amounts: [-20n],  // negative = adjust down
    byKey: authorizedSecret
});
```

#### swap(params): Hash
Swaps tokens between types.

```typescript
const hash = await organizationAbiService.swap({
    account: proxyAddress,
    tokenFrom: '0x...',
    tokenTo: '0x...',
    amountFrom: 50n,
    amountTo: 50n,
    byKey: authorizedSecret
});
```

#### adjustUserRole(params): Hash
Adjusts user role on blockchain.

```typescript
const hash = await organizationAbiService.adjustUserRole({
    account: proxyAddress,
    roleHash: keccak256(toBytes('VENDOR')),
    byKey: authorizedSecret
});
```

### Helper Methods

#### encodeTransfer(params): Hex
Encodes transfer call for proxy execution.

---

## 2. ExpiringTokenAbiService

**Purpose:** Token-specific operations on ExpiringToken contracts.

**Location:** `abi/expiring-token-abi.service.ts`

**Contract:** ExpiringToken.sol

### Methods

#### updateValidity(params): Hash
Updates token validity dates.

```typescript
const hash = await expiringTokenAbiService.updateValidity({
    tokenAddress: '0x...',
    validFrom: BigInt(startTimestamp),
    validUntil: BigInt(expireTimestamp),
    byKey: authorizedSecret
});
```

#### setMetadata(params): Hash
Sets token metadata (symbol, etc.).

```typescript
const hash = await expiringTokenAbiService.setMetadata({
    tokenAddress: '0x...',
    metadata: { symbol: 'FOOD' },
    byKey: authorizedSecret
});
```

#### getRoleAccounting(tokenAddress, role, blockNumber): TokenAccounting
Gets accounting data for specific role at block.

```typescript
const accounting = await expiringTokenAbiService.getRoleAccounting(
    tokenAddress,
    BlockchainRoles.beneficiary,
    12345n
);

// Returns: { minted, burned, spendIn, spendOut, adjustIn, adjustOut }
```

---

## 3. ProxyWalletAbiService

**Purpose:** Proxy wallet operations.

**Location:** `abi/proxy-wallet-abi.service.ts`

**Contract:** ProxyWallet.sol

### Methods

#### execute(params): Hash
Executes call through proxy wallet.

```typescript
const hash = await proxyWalletAbiService.execute({
    proxy: proxyAddress,
    target: organizationAddress,
    value: 0n,
    data: encodedFunctionCall,
    byKey: userPrivateKey
});
```

**Use Case:** Used for transactions where beneficiary/vendor signs with their own key.

---

## 4. WalletFactoryAbiService

**Purpose:** Creates new proxy wallets.

**Location:** `abi/wallet-factory-abi.service.ts`

**Contract:** WalletFactory.sol

### Methods

#### newWallet(roleHash, byKey): { hash, proxy }
Deploys new proxy wallet for role.

```typescript
const { hash, proxy } = await walletFactoryAbiService.newWallet(
    keccak256(toBytes('BENEFICIARY')),
    authorizedSecret
);

// Returns: { hash: '0x...', proxy: '0x...' }
```

**Features:**
- Automatically extracts proxy address from `ProxyWalletCreated` event
- Throws `ProxyWalletEventNotFoundException` if event not found

---

## 5. TokenFactoryAbiService

**Purpose:** Deploys new expiring tokens.

**Location:** `abi/token-factory-abi.service.ts`

**Contract:** TokenFactory.sol

### Methods

#### newExpiringToken(params): Hash
Deploys new ExpiringToken contract.

```typescript
const hash = await tokenFactoryAbiService.newExpiringToken({
    tokenId: clusterId,
    name: 'Food Voucher',
    symbol: 'FOOD',
    decimals: 18,
    organization: organizationAddress,
    validFrom: BigInt(startTimestamp),
    validUntil: BigInt(expireTimestamp),
    byKey: authorizedSecret
});
```

**Note:** Token address extracted from events by caller (not by this service).

---

## 6. ParityAbiService

**Purpose:** Direct RPC calls using Parity-specific methods (not a smart contract).

**Location:** `abi/parity-abi.service.ts`

**Contract:** N/A (RPC only)

**Note:** This service will be deprecated in the future as Parity/OpenEthereum is no longer actively maintained.

### Methods

#### getBlockReceipts(blockNumber): BlockReceiptResult[]
Gets all transaction receipts in a block using `parity_getBlockReceipts`.

```typescript
const receipts = await parityAbiService.getBlockReceipts('12345');

// Returns array of receipts
```

**Use Case:** Used by BlockchainObserver worker to populate receipt database when configured with `getBlockReceiptsMethod: 'parity'`.

---

## 7. EthAbiService

**Purpose:** Direct RPC calls using standard Ethereum methods (not a smart contract).

**Location:** `abi/eth-abi.service.ts`

**Contract:** N/A (RPC only)

### Methods

#### getBlockReceipts(blockNumber): BlockReceiptResult[]
Gets all transaction receipts in a block using `eth_getBlockReceipts`.

```typescript
const receipts = await ethAbiService.getBlockReceipts('12345');

// Returns array of receipts
```

**Features:**
- Uses standard `eth_getBlockReceipts` RPC method (supported by Besu, Geth, and other modern clients)
- Automatic fallback to individual receipt fetching if batch method not supported
- Returns consistent format with ParityAbiService

**Use Case:** Used by BlockchainObserver worker to populate receipt database when configured with `getBlockReceiptsMethod: 'eth'`.

**Configuration:**
Set via environment variable or Azure configuration:
```bash
ETHEREUM_GET_BLOCK_RECEIPTS_METHOD=eth
# or
wfp.blockchain.getBlockReceiptsMethod=eth
```

---

## Common Patterns

### Error Handling

All ABI services handle errors gracefully:

```typescript
// Example from OrganizationAbiService.balanceOf()
try {
    return await this.blockchainOperationService.publicClientReadContract({ ... });
} catch (error) {
    if (this.isUnknownTokenError(error)) {
        // Return zeros instead of throwing
        return tokens.map(() => BigInt(0));
    }
    throw error;  // Re-throw other errors
}
```

### Parameter Validation

All ABI services validate parameters:

```typescript
// Example from OrganizationAbiService.mint()
if (params.tokens.length !== params.amounts.length) {
    throw new ArrayLengthMismatchException('tokens', 'amounts');
}
```

### Private Key Handling

All write methods handle private key prefixing:

```typescript
const key = params.byKey.startsWith('0x')
    ? params.byKey
    : (`0x${params.byKey}` as `0x${string}`);
```

### Logging

All methods log input/output:

```typescript
this.appLoggerService.debug('OrganizationAbi.mint called', {
    token: params.token,
    beneficiariesCount: params.beneficiaries.length,
    amounts: params.amounts.slice(0, 3)
});

// ... execute operation ...

this.appLoggerService.debug('OrganizationAbi.mint result', { hash });
```

---

## ABI Generation

ABIs are generated from smart contract JSON artifacts:

**Source:** `blockchain/generated-abi.ts`

**Usage:**
```typescript
import { organizationAbi, expiringTokenAbi, proxyWalletAbi } from '../generated-abi';

// Use in viem contract calls
const result = await publicClient.readContract({
    abi: organizationAbi,
    address: contractAddress,
    functionName: 'balanceOf',
    args: [account, tokens]
});
```

---

## Usage (Internal Only)

ABI services are called **only by Infrastructure and Domain services**:

```typescript
// ✅ CORRECT (from Infrastructure service)
@Injectable()
export class TokenService {  // Infrastructure service
    constructor(
        private readonly organizationAbiService: OrganizationAbiService  // ✅ OK
    ) {}

    async topUpBatch(params) {
        return this.organizationAbiService.mint({ ... });
    }
}

// ❌ WRONG (from application code)
@Injectable()
export class SomeApplicationService {
    constructor(
        private readonly organizationAbiService: OrganizationAbiService  // ❌ DON'T
    ) {}
}

// ✅ CORRECT (from application code)
@Injectable()
export class SomeApplicationService {
    constructor(
        private readonly topupService: BlockchainTopupService  // ✅ Use Domain service
    ) {}
}
```

---

## Blockchain Operations Flow

All ABI services use OperationService for execution:

```
ABI Service Method
    ↓
Validate Parameters
    ↓
this.blockchainOperationService.walletClientWriteContract(key, {
    abi: contractAbi,
    address: contractAddress,
    functionName: 'methodName',
    args: [...]
})
    ↓
OperationService gets nonce from NonceService
    ↓
OperationService executes with retry logic
    ↓
Returns transaction hash
    ↓
ABI Service returns hash to caller
```

---

## Related Documentation

- [ARCHITECTURE.md](./ARCHITECTURE.md) - ABI layer in architecture
- [INFRASTRUCTURE.md](./INFRASTRUCTURE.md) - Infrastructure services that use ABI
- [EXCEPTIONS.md](./EXCEPTIONS.md) - Exceptions thrown by ABI services
