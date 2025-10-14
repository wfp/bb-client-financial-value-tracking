# Types and Constants

## Overview

This document describes the types, interfaces, constants, and enums used throughout the blockchain module.

**Files:**
- `blockchain.types.ts` - Type definitions and interfaces
- `blockchain.const.ts` - Constants and configuration values
- `blockchain.roles.ts` - Role definitions and utilities

---

## Constants (`blockchain.const.ts`)

### Write/Read Operation Retry Settings

```typescript
// Number of retry attempts for blockchain read/write operations
export const WRITE_READ_OPERATIONS_RETRY_COUNT = 40;

// Delay between retry attempts (milliseconds)
export const WRITE_READ_OPERATIONS_RETRY_DELAY = 100; // 100ms
```

**Usage:** All blockchain operations (reads and writes) use these retry settings to handle temporary network issues.

**Location:** `infra/operation.service.ts`

### Receipt Fetcher Retry Settings

```typescript
// Interval between receipt fetch attempts (milliseconds)
export const RECEIPT_FETCH_INTERVAL = 2500; // 2.5 seconds

// Maximum number of receipt fetch retries
export const RECEIPT_FETCH_RETRIES = 100; // max 250 seconds total

// Timeout for database queries when fetching receipts
export const DB_QUERY_TIMEOUT = 10000; // 10 seconds

// How often to fallback to blockchain in database mode
export const BLOCKCHAIN_FALLBACK_EVERY_NTH_ATTEMPT = 5; // Every 5th attempt
```

**Usage:** Receipt fetching uses these settings to wait for transaction confirmation.

**Total Wait Time:** 100 retries × 2.5s = 250 seconds maximum

**Location:** `infra/receipt.service.ts`

---

## Roles (`blockchain.roles.ts`)

### DomainRole Type

```typescript
export type DomainRole = 'vendor' | 'beneficiary' | 'orgAdmin' | 'userAdmin';
```

Application-level role types.

### BlockchainRoles Enum

```typescript
export enum BlockchainRoles {
    vendor = 'VENDOR',
    beneficiary = 'BENEFICIARY',
}
```

Blockchain-level roles used for smart contract interactions.

### Role Hash Function

```typescript
export function roleHash(role: DomainRole): `0x${string}` {
    return keccak256(toHex(role)) as `0x${string}`;
}
```

**Usage:** Converts role name to keccak256 hash for blockchain operations.

**Example:**
```typescript
const hash = roleHash('vendor'); // Returns: 0x...
await walletFactoryAbiService.newWallet(hash, authorizedSecret);
```

---

## Type Definitions (`blockchain.types.ts`)

### Configuration Types

#### BlockchainConfig

```typescript
export interface BlockchainConfig {
    parityUrl: string;                      // Main RPC endpoint
    archiveNodeUrl: string;                 // Archive node for historical queries
    chainId?: number;                       // Chain ID (e.g., 1337 for local)
    contractAuthorizedAddress?: string;     // Authorized address
    contractAuthorizedSecret?: string;      // Private key for signing
    contractAddress?: string;               // Organization contract address
    nonceResolver?: string;                 // 'database' | 'blockchain'
    receiptFetcher?: string;                // 'database' | 'blockchain'
    systemRegistrarContractAddress?: string;
    tokenFactoryContractAddress?: string;
    walletFactoryContractAddress?: string;
    categoryToTokenId?: string;             // JSON mapping
    receiptObserverInterval?: number;       // Interval for receipt observer
}
```

### Token Types

#### ExpirationTokenTypes

```typescript
export const ExpirationTokenTypes = {
    active: 'active',       // Currently valid tokens
    inactive: 'inactive',   // Not yet active or already expired
    expired: 'expired',     // Past expiration date
    future: 'future',       // Not yet active
    all: 'all',            // All tokens regardless of status
} as const;

export type ExpirationTokenType =
    (typeof ExpirationTokenTypes)[keyof typeof ExpirationTokenTypes];
```

**Usage:** Filter tokens by expiration status.

```typescript
// Get only active tokens
const tokens = await tokenService.getWithBalance(
    category,
    proxyAddress,
    ExpirationTokenTypes.active,  // Only active tokens
    AmountTokenTypes.positive
);
```

#### AmountTokenTypes

```typescript
export const AmountTokenTypes = {
    all: 'all',         // All tokens regardless of balance
    positive: 'positive', // Only tokens with positive balance
} as const;

export type AmountTokenType =
    (typeof AmountTokenTypes)[keyof typeof AmountTokenTypes];
```

**Usage:** Filter tokens by balance.

#### TokenContract

```typescript
export interface TokenContract {
    address: Address;       // Token contract address
    validFrom: Date;        // Token validity start date
    validUntil: Date;       // Token expiration date
    metadata: any;          // Additional token metadata (e.g., symbol)
}
```

#### TokenContractWithBalance

```typescript
export interface TokenContractWithBalance extends TokenContract {
    balance: BigNumber;     // Token balance
}
```

### Account & Wallet Types

#### Wallet

```typescript
export interface Wallet {
    secret: string;         // Private key
    public: string;         // Public key
    address: `0x${string}`; // Ethereum address
}
```

#### BlockchainAccount

```typescript
export interface BlockchainAccount {
    wallet: Wallet;         // Wallet information
    recoveryPhrase: string; // Mnemonic phrase for recovery
}
```

#### AccountCreationData

```typescript
export interface AccountCreationData {
    blockchainAddress: `0x${string}`;   // Ethereum address
    privateKeyEncrypted: string;        // Encrypted private key
    initializationVector: string;       // Encryption IV
}
```

**Usage:** Data returned when creating a new blockchain account.

### Transaction Types

#### TopUpBeneficiaryPayload

```typescript
export interface TopUpBeneficiaryPayload {
    address: Address;      // Beneficiary proxy address
    amount: BigNumber;     // Amount to top up
}
```

#### TopUpParams

```typescript
export interface TopUpParams {
    beneficiaryAddress: Address;
    amount: BigNumber;
    category: string;
    interventionName: string;
    startDate: Date;
    expireDate: Date;
    transaction: TransactionAttributes;
}
```

**Usage:** Single beneficiary top-up.

#### TopUpBatchParams

```typescript
export interface TopUpBatchParams {
    beneficiaries: TopUpBeneficiaryPayload[];  // Multiple beneficiaries
    category: string;
    interventionName: string;
    startDate: Date;
    expireDate: Date;
    transaction: TransactionAttributes;
}
```

**Usage:** Batch top-up for multiple beneficiaries.

#### TopUpBatchResponse

```typescript
export interface TopUpBatchResponse {
    blockchainTransaction: TransactionInstance;
    clusterId: Hex;         // Token cluster ID
}
```

### Balance Types

#### BalanceEntry

```typescript
export interface BalanceEntry {
    address: Address;       // Token address
    balance: BigNumber;     // Token balance
}
```

#### Balance

```typescript
export interface Balance {
    entitlements: EntitlementBalance[];  // Balance by category
    totalBalance: BigNumber;             // Total across all categories
}
```

#### EntitlementBalance

```typescript
export interface EntitlementBalance {
    type: string;           // Category (e.g., 'food', 'cash')
    value: BigNumber;       // Total balance for this category
    currency: PredefinedCurrency;
    tokens: BalanceEntry[]; // Individual token balances
}
```

**Usage:** Returned from `getBalance()` operations.

**Example:**
```typescript
const balance = await beneficiaryService.getBalance(proxyAddress);

console.log(balance.totalBalance.toString()); // "150.50"
console.log(balance.entitlements[0].type);    // "food"
console.log(balance.entitlements[0].value.toString()); // "100.00"
console.log(balance.entitlements[0].tokens.length);    // 3 (different tokens)
```

### Receipt Types

#### BlockReceiptResult

```typescript
export interface BlockReceiptResult {
    transactionHash: string;
    status: string;
    blockNumber: string;
    // ... additional receipt fields
}
```

**Usage:** Result from fetching block receipts.

---

## Viem Types

The module uses types from the `viem` library:

```typescript
import type { Address, Hash, Hex, TransactionReceipt, Block } from 'viem';
```

### Common Viem Types

- **`Address`**: `0x${string}` - Ethereum address (42 characters)
- **`Hash`**: `0x${string}` - Transaction hash (66 characters)
- **`Hex`**: `0x${string}` - Hexadecimal string
- **`TransactionReceipt`**: Receipt object from blockchain
- **`Block`**: Block object from blockchain

**Example:**
```typescript
const address: Address = '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb';
const hash: Hash = '0x123...'; // 66 characters
const tokenId: Hex = '0x01';
```

---

## BigNumber Type

The module uses `BigNumber` from `utils/bigNumber`:

```typescript
import { BigNumber } from '../../../utils/bigNumber';
```

**Usage:** All amount calculations use `BigNumber` to avoid floating-point precision errors.

**Example:**
```typescript
const amount = new BigNumber('100.50');
const doubled = amount.multipliedBy(2);
const sum = amount.plus(new BigNumber('50'));

console.log(amount.toString());  // "100.50"
console.log(doubled.toString()); // "201.00"
console.log(sum.toString());     // "150.50"
```

---

## Utility Types

### Predefined Currency

```typescript
import { PredefinedCurrency } from '../../customMath';
```

Used for currency representation in balances.

---

## Type Usage Examples

### Creating a Top-Up

```typescript
import { TopUpParams } from '@shared/blockchain/blockchain.types';
import { BigNumber } from '@shared/utils/bigNumber';

const params: TopUpParams = {
    beneficiaryAddress: '0x...' as Address,
    amount: new BigNumber('100'),
    category: 'food',
    interventionName: 'program-2024',
    startDate: new Date('2024-01-01'),
    expireDate: new Date('2024-12-31'),
    transaction: {
        /* TransactionAttributes */
    }
};

const result = await topupService.topUp(params);
```

### Filtering Tokens

```typescript
import { ExpirationTokenTypes, AmountTokenTypes } from '@shared/blockchain/blockchain.types';

// Get active tokens with positive balance
const tokens = await tokenService.getWithBalance(
    'food',
    proxyAddress,
    ExpirationTokenTypes.active,     // Only valid tokens
    AmountTokenTypes.positive        // Only with balance > 0
);

// Get all tokens regardless of status
const allTokens = await tokenService.getWithBalance(
    'food',
    proxyAddress,
    ExpirationTokenTypes.all,        // All tokens
    AmountTokenTypes.all             // All balances
);
```

### Working with Balances

```typescript
const balance = await beneficiaryService.getBalance(proxyAddress);

// Total balance across all categories
console.log(`Total: ${balance.totalBalance.toString()}`);

// Balance by category
for (const entitlement of balance.entitlements) {
    console.log(`${entitlement.type}: ${entitlement.value.toString()}`);

    // Individual tokens
    for (const token of entitlement.tokens) {
        console.log(`  Token ${token.address}: ${token.balance.toString()}`);
    }
}
```

### Role Usage

```typescript
import { roleHash } from '@shared/blockchain/blockchain.roles';

// Create wallet with specific role
const vendorRoleHash = roleHash('vendor');
const { proxy } = await walletFactoryAbiService.newWallet(
    vendorRoleHash,
    authorizedSecret
);

const beneficiaryRoleHash = roleHash('beneficiary');
const { proxy: beneficiaryProxy } = await walletFactoryAbiService.newWallet(
    beneficiaryRoleHash,
    authorizedSecret
);
```

---

## Type Checking Best Practices

### ✅ DO
- **Use strict types** - Enable TypeScript strict mode
- **Import types explicitly** - Use `import type` for type-only imports
- **Use BigNumber for amounts** - Never use `number` for currency
- **Validate addresses** - Ensure addresses are valid before using
- **Use const assertions** - For enum-like objects (`as const`)

### ❌ DON'T
- **Don't use `any`** - Always specify types
- **Don't use `number` for amounts** - Use `BigNumber`
- **Don't hardcode addresses** - Use configuration
- **Don't skip type checks** - Leverage TypeScript
- **Don't mix string types** - Use proper `Address`, `Hash`, `Hex` types

---

## Related Documentation

- [ARCHITECTURE.md](./ARCHITECTURE.md) - See how types flow through layers
- [DOMAIN-SERVICES.md](./DOMAIN-SERVICES.md) - See type usage in APIs
- [EXCEPTIONS.md](./EXCEPTIONS.md) - Exception types and error handling
