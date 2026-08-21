# Blockchain Module Architecture

## Overview

The blockchain module follows a **strict layered architecture** with unidirectional data flow. Each layer has a specific responsibility and communicates only with adjacent layers.

## Layer Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                     APPLICATION LAYER                           │
│  (backend, worker, tasks - uses Domain Services only)           │
└──────────────────────────┬──────────────────────────────────────┘
                           │
                           ↓
┌─────────────────────────────────────────────────────────────────┐
│                     DOMAIN LAYER                                │
│  Entry points for application - Public API                      │
│  ┌──────────────────┐  ┌──────────────────┐                     │
│  │ Beneficiary      │  │ Vendor           │                     │
│  │ Service          │  │ Service          │                     │
│  └──────────────────┘  └──────────────────┘                     │
│  ┌──────────────────┐  ┌──────────────────┐                     │
│  │ Topup            │  │ Transaction      │                     │
│  │ Service          │  │ Service          │                     │
│  └──────────────────┘  └──────────────────┘                     │
│  ┌──────────────────┐  ┌──────────────────┐                     │
│  │ Token            │  │ Block            │                     │
│  │ Service          │  │ Service          │                     │
│  └──────────────────┘  └──────────────────┘                     │
│  ┌──────────────────┐                                           │
│  │ Network          │                                           │
│  │ Service          │                                           │
│  └──────────────────┘                                           │
└──────────────────────────┬──────────────────────────────────────┘
                           │
                           ↓
┌─────────────────────────────────────────────────────────────────┐
│                 INFRASTRUCTURE LAYER                            │
│  Internal services - Business logic and utilities               │
│  ┌──────────────────┐  ┌──────────────────┐                     │
│  │ WalletService    │  │ TokenService     │                     │
│  └──────────────────┘  └──────────────────┘                     │
│  ┌──────────────────┐  ┌──────────────────┐                     │
│  │ UserAccount      │  │ CommonService    │                     │
│  │ Service          │  │                  │                     │
│  └──────────────────┘  └──────────────────┘                     │
│  ┌──────────────────┐  ┌──────────────────┐                     │
│  │ NonceService ⚙️   │  │ ReceiptService⚙️  │  (Configurable)     │
│  └──────────────────┘  └──────────────────┘                     │
│  ┌──────────────────┐  ┌──────────────────┐                     │
│  │ ClientService    │  │ OperationService │                     │
│  └──────────────────┘  └──────────────────┘                     │
└──────────────────────────┬──────────────────────────────────────┘
                           │
                           ↓
┌─────────────────────────────────────────────────────────────────┐
│                      ABI LAYER                                  │
│  Smart contract interfaces - Blockchain interaction             │
│  ┌──────────────────┐  ┌──────────────────┐                     │
│  │ Organization     │  │ ExpiringToken    │                     │
│  │ AbiService       │  │ AbiService       │                     │
│  └──────────────────┘  └──────────────────┘                     │
│  ┌──────────────────┐  ┌──────────────────┐                     │
│  │ ProxyWallet      │  │ WalletFactory    │                     │
│  │ AbiService       │  │ AbiService       │                     │
│  └──────────────────┘  └──────────────────┘                     │
│  ┌──────────────────┐  ┌──────────────────┐                     │
│  │ TokenFactory     │  │ Parity           │                     │
│  │ AbiService       │  │ AbiService       │                     │
│  └──────────────────┘  └──────────────────┘                     │
└──────────────────────────┬──────────────────────────────────────┘
                           │
                           ↓
┌─────────────────────────────────────────────────────────────────┐
│                   BLOCKCHAIN LAYER                              │
│  Ethereum network with deployed smart contracts                 │
└─────────────────────────────────────────────────────────────────┘
```

## Data Flow Example: Top-up Operation

Let's trace a complete top-up operation through all layers:

```typescript
// 1. APPLICATION LAYER
// User code calls Domain Service
const result = await topupService.topUp({
    beneficiaryAddress: '0xBene...',
    amount: new BigNumber(100),
    category: 'food',
    interventionName: 'program-2024',
    ...
});

// ↓

// 2. DOMAIN LAYER: BlockchainTopupService
async topUp(params: TopUpParams) {
    // Validates params
    // Creates transaction record in DB
    // Calls Infrastructure layer ↓

    const tokenAddress = await this.resolveTokenAddress({
        category: params.category,
        interventionName: params.interventionName,
        ...
    });

    // ↓ Calls TokenService (Infrastructure)
    const hash = await this.tokenService.topUpBatch({
        token: tokenAddress,
        beneficiaries: addresses,
        amounts
    });

    // ↓ Waits for receipt
    const receipt = await this.receiptService.getTransactionReceipt(hash);

    // Returns result to Application
}

// ↓

// 3. INFRASTRUCTURE LAYER: TokenService
async topUpBatch(params) {
    // Business logic for batch top-up
    // Calls ABI layer ↓

    return await this.organizationAbiService.mint({
        token: params.token,
        beneficiaries: params.beneficiaries,
        amounts: params.amounts,
        byKey: authorizedSecret
    });
}

// ↓

// 4. ABI LAYER: OrganizationAbiService
async mint(params) {
    // Encodes smart contract call
    // Calls OperationService (Infrastructure helper) ↓

    return await this.blockchainOperationService.walletClientWriteContract(key, {
        abi: organizationAbi,
        address: this.getOrgAddress(),
        functionName: 'mint',
        args: [tokens, beneficiaries, amounts]
    });
}

// ↓

// 5. INFRASTRUCTURE HELPER: OperationService
async walletClientWriteContract(privateKey, params) {
    // Gets nonce from NonceService ↓
    const nonce = await this.nonceService.getNextNonce(address);

    // Executes blockchain call with retry logic
    return walletClient.writeContract({
        ...params,
        nonce
    });
}

// ↓

// 6. BLOCKCHAIN LAYER
// Transaction is sent to Ethereum network
// Smart contract executes mint() function
// Transaction is mined in a block
```

## Module Structure

```
shared/src/blockchain/
├── blockchain.module.ts          # NestJS module definition
├── blockchain.types.ts           # Type definitions
├── blockchain.const.ts           # Constants and retry settings
├── blockchain.roles.ts           # Blockchain role definitions
├── generated-abi.ts              # Auto-generated ABI from contracts
│
├── domain/                       # 🔴 DOMAIN LAYER (Public API)
│   ├── blockchain-beneficiary.service.ts
│   ├── blockchain-vendor.service.ts
│   ├── blockchain-topup.service.ts
│   ├── blockchain-transaction.service.ts
│   ├── blockchain-token.service.ts
│   ├── blockchain-block.service.ts
│   └── blockchain-network.service.ts
│
├── infra/                        # 🟡 INFRASTRUCTURE LAYER (Internal)
│   ├── client.service.ts         # Blockchain clients (public, wallet, archive)
│   ├── operation.service.ts      # Write/read operations with retry
│   ├── nonce.service.ts          # ⚙️ Nonce management (configurable)
│   ├── receipt.service.ts        # ⚙️ Receipt fetching (configurable)
│   ├── wallet.service.ts         # Wallet operations
│   ├── token.service.ts          # Token operations
│   ├── user-account.service.ts   # Account creation
│   ├── common.service.ts         # Utilities
│   ├── used-nonce.service.ts     # Nonce tracking
│   └── blockchain-config.service.ts  # Configuration access
│
├── abi/                          # 🟢 ABI LAYER (Smart Contracts)
│   ├── organization-abi.service.ts
│   ├── expiring-token-abi.service.ts
│   ├── proxy-wallet-abi.service.ts
│   ├── wallet-factory-abi.service.ts
│   ├── token-factory-abi.service.ts
│   └── parity-abi.service.ts
│
├── exception/                    # Custom exceptions (34 total)
│   ├── array-length-mismatch.exception.ts
│   ├── configuration-missing.exception.ts
│   ├── ... (31 more)
│   └── wfp-manager-required.exception.ts
│
├── tokens/                       # Token utility classes
│   ├── token.types.ts
│   ├── tokens-for-transfer.ts
│   └── tokens-squasher.ts
│
└── docs/                         # Documentation
    ├── README.md
    ├── ARCHITECTURE.md           # This file
    ├── DOMAIN-SERVICES.md
    ├── INFRASTRUCTURE.md
    ├── ABI-SERVICES.md
    ├── EXCEPTIONS.md
    ├── CONFIGURATION.md
    └── TYPES-AND-CONSTANTS.md
```

## Service Dependencies

### Domain Service Dependencies

Each Domain Service depends on Infrastructure and ABI services:

```
BlockchainBeneficiaryService
├─> WalletService (infra)
├─> TokenService (infra)
├─> UserAccountService (infra)
├─> ReceiptService (infra)
├─> CommonService (infra)
└─> BlockchainTokenService (domain)

BlockchainVendorService
├─> WalletService (infra)
├─> TokenService (infra)
├─> UserAccountService (infra)
├─> OrganizationAbiService (abi)
├─> ReceiptService (infra)
└─> CommonService (infra)

BlockchainTopupService
├─> TokenService (infra)
├─> ReceiptService (infra)
├─> CommonService (infra)
└─> AppConfigService

BlockchainTransactionService
├─> TokenService (infra)
├─> OrganizationAbiService (abi)
├─> ReceiptService (infra)
└─> CommonService (infra)

BlockchainTokenService
├─> TokenService (infra)
├─> OrganizationAbiService (abi)
├─> ExpiringTokenAbiService (abi)
├─> ReceiptService (infra)
└─> CommonService (infra)
```

### Infrastructure Dependencies

```
OperationService (core helper)
├─> ClientService
├─> NonceService
└─> ParityAbiService (abi)

WalletService
├─> WalletFactoryAbiService (abi)
├─> ProxyWalletAbiService (abi)
└─> TokenService

TokenService
├─> OrganizationAbiService (abi)
├─> TokenFactoryAbiService (abi)
├─> ExpiringTokenAbiService (abi)
└─> CommonService

NonceService (configurable)
├─> ClientService
└─> BlockchainConfigService

ReceiptService (configurable)
├─> ClientService
└─> BlockchainConfigService
```

## Configurable Components

The module has **two configurable components** that adapt to different environments:

### 1. NonceService (`blockchain.nonceResolver`)

```
┌─────────────────────────────────────────────────────────┐
│             NonceService (Adapter Pattern)              │
├─────────────────────────────────────────────────────────┤
│  Mode: blockchain.nonceResolver config                  │
│                                                         │
│  ┌─────────────────────────────────────────────────┐    │
│  │  'database' (PRODUCTION - default)              │    │
│  │  ┌────────────────────────────────────────┐     │    │
│  │  │ 1. Try get nonce from DB (serializable)│     │    │
│  │  │ 2. If not exists, get from blockchain  │     │    │
│  │  │ 3. Store in DB for future calls        │     │    │
│  │  │ 4. Retry on conflict (max 100 times)   │     │    │
│  │  └────────────────────────────────────────┘     │    │
│  │  Use case: Production with multiple workers     │    │
│  └─────────────────────────────────────────────────┘    │
│                                                         │
│  ┌─────────────────────────────────────────────────┐    │
│  │  'blockchain' (TESTS)                           │    │
│  │  ┌────────────────────────────────────────┐     │    │
│  │  │ 1. Get nonce directly from blockchain  │     │    │
│  │  │ 2. No database interaction             │     │    │
│  │  └────────────────────────────────────────┘     │    │
│  │  Use case: Tests without database               │    │
│  └─────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────┘
```

### 2. ReceiptService (`blockchain.receiptFetcher`)

```
┌─────────────────────────────────────────────────────────┐
│           ReceiptService (Adapter Pattern)              │
├─────────────────────────────────────────────────────────┤
│  Mode: blockchain.receiptFetcher config                 │
│                                                         │
│  ┌─────────────────────────────────────────────────┐    │
│  │  'database' (PRODUCTION - default)              │    │
│  │  ┌────────────────────────────────────────┐     │    │
│  │  │ 1. Try get receipt from DB             │     │    │
│  │  │ 2. Every 5th attempt: try blockchain   │     │    │
│  │  │ 3. Retry up to 100 times (2.5s)        │     │    │
│  │  │ 4. DB timeout: 10 seconds              │     │    │
│  │  └────────────────────────────────────────┘     │    │
│  │  Use case: Production with BlockchainObserver   │    │
│  │  worker populating receipts                     │    │
│  └─────────────────────────────────────────────────┘    │
│                                                         │
│  ┌─────────────────────────────────────────────────┐    │
│  │  'blockchain' (TESTS)                           │    │
│  │  ┌────────────────────────────────────────┐     │    │
│  │  │ 1. Get receipt from blockchain         │     │    │
│  │  │ 2. Retry up to 100 times (2.5s)        │     │    │
│  │  │ 3. No database interaction             │     │    │
│  │  └────────────────────────────────────────┘     │    │
│  │  Use case: Tests without BlockchainObserver     │    │
│  └─────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────┘
```

## Transaction Flow with Nonce and Receipt

Complete flow showing how nonce and receipt services work:

```
1. Application calls Domain Service
   ↓
2. Domain Service prepares transaction
   ↓
3. Infrastructure/ABI encode smart contract call
   ↓
4. OperationService.walletClientWriteContract()
   ├─> NonceService.getNextNonce()
   │   └─> (database mode: check DB → blockchain fallback)
   │   └─> (blockchain mode: direct blockchain call)
   │
   ├─> Execute writeContract() with nonce
   │   └─> Returns transaction hash
   │
   └─> Returns hash to Domain Service
   ↓
5. Domain Service calls ReceiptService.getTransactionReceipt(hash)
   └─> (database mode: check DB → every 5th try blockchain)
   └─> (blockchain mode: direct blockchain with retry)
   └─> Returns receipt with status
   ↓
6. Domain Service updates transaction status
   ↓
7. Returns result to Application
```

## Retry Logic

The module implements retry logic at multiple levels:

### Write Operations (OperationService)
- **Retries**: 40 attempts
- **Delay**: 100ms between retries
- **Purpose**: Handle temporary network issues
- **Applicable to**: All blockchain write operations

### Read Operations (OperationService)
- **Retries**: 40 attempts
- **Delay**: 100ms between retries
- **Skip retry for**: Contract reverts, invalid params (non-retriable errors)
- **Purpose**: Handle temporary network issues
- **Applicable to**: All blockchain read operations

### Receipt Fetching (ReceiptService)
- **Retries**: 100 attempts
- **Interval**: 2.5 seconds
- **Purpose**: Wait for transaction to be mined
- **Database mode**: Every 5th attempt tries blockchain directly
- **Blockchain mode**: All attempts query blockchain

### Nonce Generation (NonceService)
- **Retries**: 100 attempts (database mode only)
- **Purpose**: Handle concurrent nonce requests
- **Retryable errors**: Unique constraint violations, serialization failures

## Error Handling Strategy

```
┌─────────────────────────────────────────────────────────┐
│              Error Propagation Flow                     │
├─────────────────────────────────────────────────────────┤
│                                                         │
│  Blockchain/Network Error                               │
│         │                                               │
│         ↓                                               │
│  ABI Service (may catch and retry)                      │
│         │                                               │
│         ↓                                               │
│  Infrastructure Service (may catch and retry)           │
│         │                                               │
│         ↓                                               │
│  Domain Service (catches, logs, wraps in custom)        │
│         │                                               │
│         ↓                                               │
│  Application (handles specific exceptions)              │
│                                                         │
└─────────────────────────────────────────────────────────┘
```

**All errors thrown to application are custom exceptions** - never generic `Error` objects.

See [EXCEPTIONS.md](./EXCEPTIONS.md) for complete list of 34 custom exceptions.

## Design Patterns

### 1. Layered Architecture
- Clear separation of concerns
- Unidirectional dependencies (down the stack)
- Each layer has single responsibility

### 2. Strategy Pattern
- NonceService: database vs blockchain strategy
- ReceiptService: database vs blockchain strategy
- Selected based on configuration

### 3. Adapter Pattern
- ABI services adapt blockchain contracts to TypeScript
- ClientService adapts viem library to module needs

### 4. Repository Pattern
- Database operations abstracted in services
- Sequelize models wrapped in service methods

### 5. Dependency Injection
- NestJS DI for all services
- Easy to test and mock

## Performance Considerations

### Nonce Management (Production)
- **Database mode prevents nonce collisions** in multi-worker environments
- Serializable isolation level ensures atomicity
- 100 retry attempts handle high concurrency

### Receipt Fetching (Production)
- **Database-first approach** reduces blockchain load
- BlockchainObserver worker pre-populates receipts
- Every 5th attempt checks blockchain (fallback for missing receipts)
- 10-second DB timeout prevents hangs

### Parallel Operations
- Multiple read operations can run in parallel
- Token balance queries use concurrency control (25 concurrent)
- Event log queries are batched when possible

## Testing Modes

For tests, use simplified modes:

```typescript
// .env.test
ETHEREUM_NONCE_RESOLVER=blockchain
ETHEREUM_RECEIPT_FETCHER=blockchain
```

This bypasses database operations and queries blockchain directly, simplifying test setup.

## Next Steps

- See [DOMAIN-SERVICES.md](./DOMAIN-SERVICES.md) for API documentation
- See [CONFIGURATION.md](./CONFIGURATION.md) for detailed configuration options
- See [EXCEPTIONS.md](./EXCEPTIONS.md) for error handling guide
