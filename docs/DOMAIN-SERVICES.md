# Domain Services (Public API)

## Overview

Domain services are the **ONLY entry points** to the blockchain module. Application code should NEVER directly import infrastructure or ABI services.

**Location:** `shared/src/blockchain/domain/`

**Total Services:** 7

---

## Service Reference

| Service | Purpose | Primary Operations |
|---------|---------|-------------------|
| **BlockchainBeneficiaryService** | Beneficiary management | create, authorize, getBalance, spend, reclaim |
| **BlockchainVendorService** | Vendor management | create, authorize, getBalance, addBalance, reclaim |
| **BlockchainTopupService** | Top-up operations | topUp, topUpBatch |
| **BlockchainTransactionService** | Transaction processing | unload, reverse, adjustUp, getTransactionReceipt |
| **BlockchainTokenService** | Token management | deploy, swap, updateValidity, getStatistics |
| **BlockchainBlockService** | Block operations | getBlockNumber, getTimestampByBlockNumber |
| **BlockchainNetworkService** | Network monitoring | getStatus |

---

## 1. BlockchainBeneficiaryService

**Purpose:** Manages beneficiary blockchain accounts, balances, and spending operations.

**Location:** `domain/blockchain-beneficiary.service.ts`

### Key Methods

#### createAccount(beneficiary: Beneficiary): AccountCreationData
Creates blockchain account for beneficiary.

```typescript
const data = await beneficiaryService.createAccount(beneficiary);
// Returns: { blockchainAddress, privateKeyEncrypted, initializationVector }
```

#### assignProxyWallet(beneficiary: Beneficiary): Address
Deploys proxy wallet for beneficiary.

```typescript
const proxyAddress = await beneficiaryService.assignProxyWallet(beneficiary);
```

#### authorize(params: {proxyContractAddress, blockchainAddress}): Hash
Authorizes beneficiary account on blockchain.

```typescript
const hash = await beneficiaryService.authorize({
    proxyContractAddress: '0x...',
    blockchainAddress: '0x...'
});
```

#### getBalance(proxyAddress: Address): Balance
Gets beneficiary's token balances.

```typescript
const balance = await beneficiaryService.getBalance(proxyAddress);
// Returns: { totalBalance, entitlements: [{ type, value, tokens }] }
```

#### spend(transaction, tokens?): TransactionInstance
Executes spend transaction from beneficiary to vendor.

```typescript
const tx = await beneficiaryService.spend({
    senderId: beneficiaryId,
    receiverId: vendorId,
    amount: '50',
    category: 'food',
    ...
}, optionalTokens);
```

#### reclaim(beneficiary, category): { hash, tokens }
Reclaims tokens from beneficiary (unload operation).

```typescript
const result = await beneficiaryService.reclaim(beneficiary, 'food');
```

**Exceptions Thrown:**
- `BeneficiaryNotPresentException`
- `BeneficiaryProxyAddressMissingException`
- `TokensSelectionException`
- `TransactionAmountMissingException`

---

## 2. BlockchainVendorService

**Purpose:** Manages vendor blockchain accounts and balances.

**Location:** `domain/blockchain-vendor.service.ts`

### Key Methods

#### createAccount(vendor): AccountCreationData
Creates blockchain account for vendor.

#### assignProxyWallet(vendor): Address
Deploys proxy wallet for vendor.

#### authorize(params): Hash
Authorizes vendor account on blockchain.

#### getBalance(proxyAddress: Address): Balance
Gets vendor's token balances.

#### addBalance(vendorId, amount, category): TransactionInstance
Adds balance to vendor (for testing/setup).

```typescript
const tx = await vendorService.addBalance(vendorId, '1000', 'food');
```

#### reclaim(vendor, category): { hash, tokens }
Reclaims tokens from vendor.

**Exceptions Thrown:**
- `VendorNotPresentException`
- `VendorProxyAddressMissingException`
- `TokensSelectionException`

---

## 3. BlockchainTopupService

**Purpose:** Handles token top-up operations (single and batch).

**Location:** `domain/blockchain-topup.service.ts`

### Key Methods

#### topUp(params: TopUpParams): TopUpBatchResponse
Top up single beneficiary.

```typescript
const result = await topupService.topUp({
    beneficiaryAddress: '0x...',
    amount: new BigNumber('100'),
    category: 'food',
    interventionName: 'program-2024',
    startDate: new Date('2024-01-01'),
    expireDate: new Date('2024-12-31'),
    transaction: { /* TransactionAttributes */ }
});

// Returns: { blockchainTransaction, clusterId }
```

#### topUpBatch(params: TopUpBatchParams): TopUpBatchResponse
Top up multiple beneficiaries in one transaction.

```typescript
const result = await topupService.topUpBatch({
    beneficiaries: [
        { address: '0x...', amount: new BigNumber('50') },
        { address: '0x...', amount: new BigNumber('75') },
    ],
    category: 'food',
    interventionName: 'program-2024',
    startDate: new Date(),
    expireDate: new Date('2024-12-31'),
    transaction: { /* ... */ }
});
```

**Features:**
- Automatically deploys new tokens if needed
- Batches multiple beneficiaries in single blockchain transaction
- Waits for receipt confirmation
- Stores transaction and nonce in database

**Exceptions Thrown:**
- `TokensSelectionException`
- `BlockchainAuthorizedSecretMissingException`
- `TransactionFailedException`

---

## 4. BlockchainTransactionService

**Purpose:** Processes blockchain transactions (unload, reverse, adjust).

**Location:** `domain/blockchain-transaction.service.ts`

### Key Methods

#### unload(transaction: TransactionAttributes): TransactionInstance
Burns tokens (beneficiary → WFP).

```typescript
const tx = await transactionService.unload({
    senderId: beneficiaryId,
    receiverId: 'WFP',
    amount: '50',
    category: 'food',
    expirationTokenType: ExpirationTokenTypes.active,
    ...
});
```

#### reverse(transaction: TransactionAttributes): TransactionInstance
Reverses a transaction (vendor → beneficiary).

```typescript
const tx = await transactionService.reverse({
    senderId: vendorId,
    receiverId: beneficiaryId,
    amount: '20',
    category: 'food',
    txId: originalTransactionId, // Required
    ...
});
```

#### adjustUp(transaction, tokens?): TransactionInstance
Adjusts transaction up (beneficiary → vendor).

```typescript
const tx = await transactionService.adjustUp({
    senderId: beneficiaryId,
    receiverId: vendorId,
    amount: '10',
    category: 'food',
    txId: originalTransactionId,
    ...
}, optionalTokens);
```

#### getTransactionReceiptFromBlockchain(hash, interval?, retries?): TransactionReceipt | null
Fetches transaction receipt from blockchain.

```typescript
const receipt = await transactionService.getTransactionReceiptFromBlockchain(
    '0x...',
    2500,  // interval
    100    // retries
);
```

**Exceptions Thrown:**
- `TransactionAmountMissingException`
- `OriginalTransactionIdMissingException`
- `OriginalTokensNotFoundException`
- `InsufficientBalanceForReverseException`
- `WfpManagerRequiredException`

---

## 5. BlockchainTokenService

**Purpose:** Token deployment, swapping, and statistics.

**Location:** `domain/blockchain-token.service.ts`

### Key Methods

#### deploy(params): { address, clusterId }
Deploys new expiring token.

```typescript
const { address, clusterId } = await tokenService.deploy({
    category: 'food',
    interventionName: 'program-2024',
    startDate: new Date(),
    expireDate: new Date('2024-12-31')
});
```

#### swap(params): Hash
Swaps tokens between different types.

```typescript
const hash = await tokenService.swap({
    account: { proxyContractAddress: '0x...' },
    tokenFrom: { address: '0x...' },
    tokenTo: { address: '0x...' },
    amountFrom: new BigNumber('50'),
    amountTo: new BigNumber('50')
});
```

#### updateValidity(params): Hash
Updates token validity dates.

```typescript
const hash = await tokenService.updateValidity({
    tokenAddress: '0x...',
    startDate: new Date('2024-01-01'),
    expireDate: new Date('2024-12-31')
});
```

#### getTokensPerCategory(categories, expirationTokenType?, timestampMs?): Array<{category, tokens}>
Gets tokens for specified categories.

```typescript
const tokens = await tokenService.getTokensPerCategory(
    ['food', 'cash'],
    ExpirationTokenTypes.active
);
```

#### getStatistics(category, role, block, expirationTokenType?): Accounting
Gets accounting statistics for category.

```typescript
const stats = await tokenService.getStatistics(
    'food',
    BlockchainRoles.beneficiary,
    latestBlock,
    ExpirationTokenTypes.active
);

// Returns: { type, minted, burned, spendIn, spendOut, adjustIn, adjustOut }
```

#### doesTokenExist(params): boolean
Checks if token exists on blockchain.

**Exceptions Thrown:**
- `TransactionFailedException`
- `BlockchainStateMismatchException`

---

## 6. BlockchainBlockService

**Purpose:** Block-related operations.

**Location:** `domain/blockchain-block.service.ts`

### Key Methods

#### getBlockNumber(): bigint
Gets current block number.

```typescript
const blockNumber = await blockService.getBlockNumber();
```

#### getTimestampByBlockNumber(blockNumber): number
Gets block timestamp.

```typescript
const timestamp = await blockService.getTimestampByBlockNumber(12345n);
```

---

## 7. BlockchainNetworkService

**Purpose:** Network status monitoring.

**Location:** `domain/blockchain-network.service.ts`

### Key Methods

#### getStatus(): { peerCount, latestBlock }
Gets network status.

```typescript
const status = await networkService.getStatus();
// Returns: { peerCount: 25, latestBlock: { number, timestamp, hash } }
```

---

## Usage Patterns

### Complete Flow: Create Beneficiary and Top Up

```typescript
@Injectable()
export class BeneficiaryOnboardingService {
    constructor(
        private readonly beneficiaryService: BlockchainBeneficiaryService,
        private readonly topupService: BlockchainTopupService
    ) {}

    async onboardBeneficiary(beneficiary: Beneficiary, initialAmount: BigNumber) {
        // 1. Create blockchain account
        const accountData = await this.beneficiaryService.createAccount(beneficiary);

        // Save to database
        await beneficiary.update({
            blockchainAddress: accountData.blockchainAddress,
            privateKeyEncrypted: accountData.privateKeyEncrypted,
            initializationVector: accountData.initializationVector
        });

        // 2. Assign proxy wallet
        const proxyAddress = await this.beneficiaryService.assignProxyWallet(beneficiary);
        await beneficiary.update({ proxyContractAddress: proxyAddress });

        // 3. Authorize account
        await this.beneficiaryService.authorize({
            proxyContractAddress: proxyAddress,
            blockchainAddress: accountData.blockchainAddress
        });

        // 4. Initial top-up
        const result = await this.topupService.topUp({
            beneficiaryAddress: proxyAddress,
            amount: initialAmount,
            category: 'food',
            interventionName: 'program-2024',
            startDate: new Date(),
            expireDate: new Date('2024-12-31'),
            transaction: { /* ... */ }
        });

        return result;
    }
}
```

### Complete Flow: Beneficiary Spends at Vendor

```typescript
@Injectable()
export class TransactionProcessingService {
    constructor(
        private readonly beneficiaryService: BlockchainBeneficiaryService,
        private readonly vendorService: BlockchainVendorService
    ) {}

    async processSpend(beneficiaryId: string, vendorId: string, amount: string) {
        // Execute spend transaction
        const transaction = await this.beneficiaryService.spend({
            senderId: beneficiaryId,
            receiverId: vendorId,
            amount,
            category: 'food',
            /* ... */
        });

        // Check if successful
        if (transaction.status === TransactionStatuses.completed) {
            return { success: true, transactionId: transaction.id };
        }

        return { success: false, error: transaction.blockchainEvent };
    }
}
```

---

## Best Practices

### ✅ DO
- **Always inject Domain Services** - Never skip to infrastructure
- **Handle exceptions** - Catch specific exception types
- **Use BigNumber** - For all amounts
- **Check transaction status** - Verify receipt before confirming
- **Log operations** - Domain services already log, but add context

### ❌ DON'T
- **Don't inject Infrastructure services** - Use Domain services only
- **Don't inject ABI services** - Use Domain services only
- **Don't use `number` for amounts** - Use `BigNumber`
- **Don't skip authorization** - Always authorize after creating accounts
- **Don't ignore receipts** - Always wait for confirmation

---

## Related Documentation

- [ARCHITECTURE.md](./ARCHITECTURE.md) - See how Domain layer fits in architecture
- [EXCEPTIONS.md](./EXCEPTIONS.md) - Exception handling details
- [TYPES-AND-CONSTANTS.md](./TYPES-AND-CONSTANTS.md) - Type definitions
- [CONFIGURATION.md](./CONFIGURATION.md) - Configuration options
