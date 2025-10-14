# Blockchain Module Documentation

> **⚠️ IMPORTANT:** This module uses custom exceptions exclusively. All errors thrown from this module are typed exceptions from `blockchain/exception/`. Never use `throw new Error()` - always use the appropriate custom exception.

## Overview

The **Blockchain Module** (`shared/src/blockchain`) provides a comprehensive TypeScript/NestJS interface for interacting with Ethereum-based blockchain smart contracts. It manages tokens, wallets, transactions, and user accounts with a clean separation of concerns.

## Architecture

The module follows a **layered architecture** with clear separation of responsibilities:

```
┌─────────────────────────────────────────┐
│         Application Code                │
│   (backend, worker, tasks, etc.)        │
└───────────────┬─────────────────────────┘
                │
                ↓
┌─────────────────────────────────────────┐
│  DOMAIN Services (Entry Points)         │
│  - BlockchainBeneficiaryService         │
│  - BlockchainVendorService              │
│  - BlockchainTopupService               │
│  - BlockchainTransactionService         │
│  - BlockchainTokenService               │
│  - BlockchainBlockService               │
│  - BlockchainNetworkService             │
└───────────────┬─────────────────────────┘
                │
                ↓
┌─────────────────────────────────────────┐
│  INFRASTRUCTURE Services (Internal)     │
│  - WalletService                        │
│  - TokenService                         │
│  - UserAccountService                   │
│  - NonceService (configurable)          │
│  - ReceiptService (configurable)        │
│  - CommonService                        │
│  - ClientService                        │
└───────────────┬─────────────────────────┘
                │
                ↓
┌─────────────────────────────────────────┐
│  ABI Services (Smart Contracts)         │
│  - OrganizationAbiService               │
│  - ExpiringTokenAbiService              │
│  - ProxyWalletAbiService                │
│  - WalletFactoryAbiService              │
│  - TokenFactoryAbiService               │
│  - ParityAbiService                     │
└───────────────┬─────────────────────────┘
                │
                ↓
┌─────────────────────────────────────────┐
│        Blockchain (Ethereum)            │
└─────────────────────────────────────────┘
```

### Flow: Domain → Infrastructure → ABI → Blockchain

1. **Application Code** calls **Domain Services** (public API)
2. **Domain Services** use **Infrastructure Services** for business logic
3. **Infrastructure Services** call **ABI Services** for blockchain operations
4. **ABI Services** interact with **Smart Contracts** on the blockchain

## Quick Start

### 1. Import the Module

```typescript
import { BlockchainModule } from '@shared/blockchain/blockchain.module';

@Module({
    imports: [BlockchainModule],
})
export class YourModule {}
```

### 2. Use Domain Services

Domain services are the **entry points** for all blockchain operations:

```typescript
import { BlockchainBeneficiaryService } from '@shared/blockchain/domain/blockchain-beneficiary.service';
import { BlockchainVendorService } from '@shared/blockchain/domain/blockchain-vendor.service';
import { BlockchainTopupService } from '@shared/blockchain/domain/blockchain-topup.service';

@Injectable()
export class YourService {
    constructor(
        private readonly beneficiaryService: BlockchainBeneficiaryService,
        private readonly vendorService: BlockchainVendorService,
        private readonly topupService: BlockchainTopupService
    ) {}

    async example() {
        // Get beneficiary balance
        const balance = await this.beneficiaryService.getBalance(proxyAddress);

        // Top up beneficiary
        const result = await this.topupService.topUp({
            beneficiaryAddress: address,
            amount: new BigNumber(100),
            category: 'food',
            interventionName: 'program-2024',
            startDate: new Date(),
            expireDate: new Date('2024-12-31'),
            transaction: { /* transaction attributes */ }
        });
    }
}
```

### 3. Configure the Module

Set required environment variables:

```bash
# Blockchain endpoints
ETHEREUM_NODE_URL=https://rpc.example.com
ETHEREUM_CHAIN_ID=1337

# Contract addresses
ETHEREUM_CONTRACT_ADDRESS=0x...
ETHEREUM_WALLET_FACTORY_CONTRACT_ADDRESS=0x...
ETHEREUM_TOKEN_FACTORY_CONTRACT_ADDRESS=0x...
ETHEREUM_SYSTEM_REGISTRAR_CONTRACT_ADDRESS=0x...

# Authorized credentials
ETHEREUM_AUTHORIZED_ADDRESS=0x...
ETHEREUM_AUTHORIZED_SECRET=0x...

# Configuration modes
ETHEREUM_NONCE_RESOLVER=database     # or 'blockchain' for tests
ETHEREUM_RECEIPT_FETCHER=database    # or 'blockchain' for tests

# Category mapping (JSON)
ETHEREUM_CATEGORY_TO_TOKEN_ID='{"food":"0x01","cash":"0x02"}'
```

## Documentation Structure

### Core Documentation
- **[ARCHITECTURE.md](./ARCHITECTURE.md)** - Detailed architecture diagrams and data flow
- **[DOMAIN-SERVICES.md](./DOMAIN-SERVICES.md)** - Public API documentation (entry points)
- **[INFRASTRUCTURE.md](./INFRASTRUCTURE.md)** - Internal services documentation
- **[ABI-SERVICES.md](./ABI-SERVICES.md)** - Smart contract interaction layer

### Configuration & Advanced
- **[CONFIGURATION.md](./CONFIGURATION.md)** - NonceResolver and ReceiptFetcher configuration modes
- **[EXCEPTIONS.md](./EXCEPTIONS.md)** - All custom exceptions (34 total) with usage examples
- **[TYPES-AND-CONSTANTS.md](./TYPES-AND-CONSTANTS.md)** - Type definitions and constants

## Key Concepts

### Domain Services (Entry Points)

**Always use Domain Services** - they are the only public API for the blockchain module:

| Service | Purpose |
|---------|---------|
| `BlockchainBeneficiaryService` | Manage beneficiary accounts, balances, spending |
| `BlockchainVendorService` | Manage vendor accounts, balances, reclaim operations |
| `BlockchainTopupService` | Top-up operations (single and batch) |
| `BlockchainTransactionService` | Transactions (unload, reverse, adjust) |
| `BlockchainTokenService` | Token deployment, swap, statistics |
| `BlockchainBlockService` | Block operations |
| `BlockchainNetworkService` | Network status |

### Configurable Components

The module has **two configurable components** that change behavior based on environment:

1. **NonceResolver** (`blockchain.nonceResolver`)
   - **`database`** (production) - Database-first with blockchain fallback, prevents nonce collisions
   - **`blockchain`** (tests) - Direct blockchain queries

2. **ReceiptFetcher** (`blockchain.receiptFetcher`)
   - **`database`** (production) - Database-first with periodic blockchain fallback, faster and more reliable
   - **`blockchain`** (tests) - Direct blockchain queries with retry

See [CONFIGURATION.md](./CONFIGURATION.md) for detailed information.

### Error Handling

The module uses **34 custom exceptions** (no generic `Error` objects). All exceptions are in `blockchain/exception/`:

```typescript
try {
    await this.topupService.topUp({ /* ... */ });
} catch (error) {
    if (error instanceof TokensSelectionException) {
        // Handle token selection error
    } else if (error instanceof ConfigurationMissingException) {
        // Handle missing configuration
    }
    // ... handle other specific exceptions
}
```

See [EXCEPTIONS.md](./EXCEPTIONS.md) for complete list and usage.

## Module Exports

The module exports **only Domain Services** to the rest of the application:

```typescript
// Available for injection (from BlockchainModule)
- BlockchainBeneficiaryService
- BlockchainVendorService
- BlockchainTopupService
- BlockchainTransactionService
- BlockchainTokenService
- BlockchainBlockService
- BlockchainNetworkService
```

Infrastructure and ABI services are **internal only** and cannot be injected directly.

## Best Practices

### ✅ DO
- **Always use Domain Services** as entry points
- **Use custom exceptions** for all error cases
- **Configure nonce and receipt modes** based on environment
- **Handle specific exception types** in your code
- **Use BigNumber** for all amount calculations

### ❌ DON'T
- **Never inject Infrastructure or ABI services directly** - use Domain Services
- **Never use `throw new Error()`** - always use custom exceptions
- **Never bypass NonceService** - it prevents nonce collisions
- **Never skip receipt checking** - always wait for transaction confirmation

## Common Operations

### Create Beneficiary Account
```typescript
const beneficiary = await beneficiaryService.createAccount({
    /* beneficiary attributes */
});
const proxyAddress = await beneficiaryService.assignProxyWallet(beneficiary);
await beneficiaryService.authorize({
    proxyContractAddress: proxyAddress,
    blockchainAddress: beneficiary.blockchainAddress
});
```

### Top Up Beneficiary
```typescript
const result = await topupService.topUp({
    beneficiaryAddress: proxyAddress,
    amount: new BigNumber(100),
    category: 'food',
    interventionName: 'program-2024',
    startDate: new Date(),
    expireDate: new Date('2024-12-31'),
    transaction: { /* ... */ }
});
```

### Execute Transaction
```typescript
const transaction = await transactionService.unload({
    senderId: beneficiaryId,
    receiverId: 'WFP',
    amount: '50',
    category: 'food',
    /* ... */
});
```

## Support

For detailed information on specific topics, see:
- Architecture and flow: [ARCHITECTURE.md](./ARCHITECTURE.md)
- API reference: [DOMAIN-SERVICES.md](./DOMAIN-SERVICES.md)
- Error handling: [EXCEPTIONS.md](./EXCEPTIONS.md)
- Configuration: [CONFIGURATION.md](./CONFIGURATION.md)
