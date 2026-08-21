# Infrastructure Services (Internal)

## Overview

Infrastructure services are **internal to the blockchain module**. They provide business logic, utilities, and blockchain interaction helpers. Application code should **NEVER import these directly** - always use Domain Services.

**Location:** `shared/src/blockchain/infra/`

---

## Core Services

### 1. ClientService

**Purpose:** Manages blockchain clients (public, wallet, archive).

**Location:** `infra/client.service.ts`

**Key Methods:**
- `getPublicClient()` - Returns public client for read operations
- `getWalletClient(privateKey)` - Creates wallet client for signing
- `getArchiveClient()` - Returns archive node client for historical queries

**Usage:** Used by OperationService for all blockchain interactions.

---

### 2. OperationService

**Purpose:** Executes blockchain read/write operations with retry logic.

**Location:** `infra/operation.service.ts`

**Key Methods:**
- `walletClientWriteContract(privateKey, params)` - Write operation with nonce management
- `publicClientReadContract(params)` - Read operation with retry
- `archiveClientReadContract(params)` - Historical read with retry
- `getEventLogs(params)` - Query blockchain events
- `getLatestBlock()` - Get current block
- `getBlockReceipts(blockNumber)` - Get all receipts in block

**Features:**
- **40 retry attempts** for all operations (100ms delay)
- **Non-retriable error detection** - Skips retry for contract reverts
- **Automatic nonce management** - Via NonceService
- **Comprehensive logging** - All operations logged

**Used By:** All ABI services for blockchain calls.

---

### 3. NonceService ⚙️ (Configurable)

**Purpose:** Manages transaction nonces to prevent collisions and cascading failures.

**Location:** `infra/nonce.service.ts`

**Configuration:** See [CONFIGURATION.md](./CONFIGURATION.md#1-nonceresolver-configuration)

**Modes:**
- **`database`** (production) - DB-first with blockchain fallback, prevents collisions
- **`blockchain`** (tests) - Direct blockchain queries

**Key Methods:**
- `getNextNonce(address)` - Gets next nonce (mode-dependent)
- `getNonceFromDb(address)` - Database nonce with SERIALIZABLE transaction
- `tryGetNonceFromDb(address)` - Retry wrapper (100 attempts) for serialization conflicts
- `getNonceFromBlockchain(address)` - Direct blockchain query
- `onTransactionFailed(address, reason)` - **Blocks address after transaction failure**

**Address Normalization:**
All addresses are converted to **lowercase** before database operations to ensure consistency with historical implementation.

**Blocking Mechanism:**
When a blockchain write operation fails after all retries (called from `OperationService`):
1. `onTransactionFailed(address, reason)` is called
2. Sets `blocked = true` for the address in `blockchain_address_nonces` table
3. All subsequent `getNonceFromDb` calls for this address will fail to UPDATE (blocked=false condition)
4. When UPDATE returns 0 rows and record exists with `blocked=true`, CREATE attempt throws `SequelizeUniqueConstraintError`
5. **This prevents cascading transaction failures due to nonce desynchronization**

**Recovery Process:**
1. Admin sees `SequelizeUniqueConstraintError` or blocked address logs
2. Admin investigates root cause of transaction failure
3. Admin **deletes the blocked record** from database:
   ```sql
   DELETE FROM blockchain_address_nonces WHERE blockchain_address = '0xabc...';
   ```
4. Next `getNextNonce` call creates fresh record with correct nonce from blockchain
5. Normal operation resumes

**Why Blocking is Critical:**
Without blocking, nonce desync leads to infinite failed transactions:
- Transaction fails → DB increments nonce to 6 → Blockchain still at 5
- Next transaction uses nonce=6 → Blockchain expects 5 → **FAIL**
- DB increments to 7 → Even bigger desync → **More failures**
- Blocking stops this cascade immediately

**Usage:** Called automatically by OperationService before every write operation and after failures.

---

### 4. ReceiptService ⚙️ (Configurable)

**Purpose:** Fetches transaction receipts.

**Location:** `infra/receipt.service.ts`

**Configuration:** See [CONFIGURATION.md](./CONFIGURATION.md#2-receiptfetcher-configuration)

**Modes:**
- **`database`** (production) - DB-first, blockchain fallback every 5th attempt
- **`blockchain`** (tests) - Direct blockchain queries with retry

**Key Methods:**
- `getTransactionReceipt(hash, interval?, retries?)` - Mode-dependent receipt fetch
- `getReceiptFromBlockchainWithRetry(hash, interval?, retries?)` - Blockchain with retry
- `getReceiptFromDatabaseWithRetry(hash, interval?, retries?)` - DB with blockchain fallback

**Retry Settings:**
- **100 retries** × 2.5s = 250 seconds maximum wait
- **DB timeout:** 10 seconds
- **Blockchain fallback:** Every 5th attempt in database mode

---

### 5. WalletService

**Purpose:** Wallet operations (create, deploy, get balance).

**Location:** `infra/wallet.service.ts`

**Key Methods:**
- `deployNewProxyWallet(role)` - Deploys proxy wallet for beneficiary/vendor
- `getBalance(account, category?, expirationTokenType?, blockNumber?)` - Gets wallet balance

**Dependencies:**
- WalletFactoryAbiService (for deployment)
- ProxyWalletAbiService (for wallet operations)
- TokenService (for balance queries)

---

### 6. TokenService

**Purpose:** Token discovery, operations, and balance queries.

**Location:** `infra/token.service.ts`

**Key Methods:**
- `deployNewExpiringToken(params)` - Deploys new expiring token
- `topUpBatch(params)` - Mints tokens to beneficiaries
- `unload(params)` - Burns tokens
- `getWithBalance(category, account, expirationTokenType, amountTokenType)` - Gets tokens with balance
- `getTokensPerCategory(categories, expirationTokenType, timestampMs?)` - Gets all tokens by category
- `balanceOfTokensNormalized(account, tokens)` - Gets balances in BigNumber format
- `getRoleAccounting(token, role, blockNumber)` - Gets accounting for specific role
- `findTokenInDb(params)` - Finds token in database
- `categoryToTokenId(category)` - Converts category to token ID

**Dependencies:**
- OrganizationAbiService (for blockchain operations)
- TokenFactoryAbiService (for token deployment)
- ExpiringTokenAbiService (for token-specific operations)

---

### 7. UserAccountService

**Purpose:** Creates blockchain accounts for users.

**Location:** `infra/user-account.service.ts`

**Key Methods:**
- `createAccount()` - Generates new blockchain account with mnemonic
- `encryptPrivateKey(privateKey, encryptionKey, iv)` - Encrypts private key
- `decryptPrivateKey(encryptedKey, encryptionKey, iv)` - Decrypts private key

**Returns:** `AccountCreationData` with encrypted keys.

---

### 8. CommonService

**Purpose:** Utility functions for blockchain operations.

**Location:** `infra/common.service.ts`

**Key Methods:**
- `convertToBlockchainAmount(amount)` - Converts BigNumber to blockchain units (bigint)
- `convertToBlockchainAmountAsNumber(amount)` - Converts to number
- `negatedBlockchainAmount(amount)` - Negates amount for adjust operations
- `convertTokensToBlockchainAmounts(tokens)` - Batch conversion
- `convertFromBlockchainAmount(amount)` - Converts blockchain units to BigNumber
- `getAuthorizedSecret()` - Gets authorized secret from config

**Decimal Precision:** Handles 18 decimals (standard for ERC20 tokens).

---

### 9. UsedNonceService

**Purpose:** Tracks used nonces from transaction hashes.

**Location:** `infra/used-nonce.service.ts`

**Key Methods:**
- `getUsedNonceFromHash(hash)` - Extracts nonce from transaction hash

**Usage:** Called after transaction execution to store nonce in database.

---

### 10. BlockchainConfigService

**Purpose:** Access to blockchain configuration.

**Location:** `infra/blockchain-config.service.ts`

**Key Methods:**
- `getParityUrl()` - Main RPC endpoint
- `getArchiveNodeUrl()` - Archive node endpoint
- `getChainId()` - Chain ID
- `getContractAddress()` - Organization contract
- `getWalletFactoryAddress()` - Wallet factory
- `getTokenFactoryAddress()` - Token factory
- `getContractAuthorizedSecret()` - Private key
- `getCategoryToTokenIdMapping()` - Category→TokenID map
- `getNonceResolverType()` - Nonce mode
- `getReceiptFetcherMode()` - Receipt mode

**Exceptions:**
- `ConfigurationMissingException` - Required config not set
- `InvalidConfigurationException` - Invalid JSON or format

---

## Service Dependencies

```
OperationService (used by all ABI services)
├─> ClientService (blockchain clients)
├─> NonceService (nonce management)
└─> ParityAbiService (block receipts)

WalletService
├─> WalletFactoryAbiService
├─> ProxyWalletAbiService
└─> TokenService

TokenService
├─> OrganizationAbiService
├─> TokenFactoryAbiService
├─> ExpiringTokenAbiService
└─> CommonService

NonceService
├─> ClientService
└─> BlockchainConfigService

ReceiptService
├─> ClientService
└─> BlockchainConfigService
```

---

## Usage (Internal Only)

Infrastructure services are used **only within the blockchain module**:

```typescript
// ✅ CORRECT (within blockchain module)
@Injectable()
export class BlockchainTopupService {  // Domain service
    constructor(
        private readonly tokenService: TokenService,  // Infrastructure
        private readonly receiptService: ReceiptService,  // Infrastructure
    ) {}

    async topUp(params: TopUpParams) {
        // Use infrastructure services
        const hash = await this.tokenService.topUpBatch({ ... });
        const receipt = await this.receiptService.getTransactionReceipt(hash);
    }
}

// ❌ WRONG (from application code)
@Injectable()
export class SomeApplicationService {
    constructor(
        private readonly tokenService: TokenService,  // ❌ DON'T DO THIS
    ) {}
}

// ✅ CORRECT (from application code)
@Injectable()
export class SomeApplicationService {
    constructor(
        private readonly topupService: BlockchainTopupService,  // ✅ Use Domain service
    ) {}
}
```

---

## Key Constants

From `blockchain.const.ts`:

```typescript
// Write/read retry settings
WRITE_READ_OPERATIONS_RETRY_COUNT = 40
WRITE_READ_OPERATIONS_RETRY_DELAY = 100  // ms

// Receipt fetch settings
RECEIPT_FETCH_INTERVAL = 2500  // ms
RECEIPT_FETCH_RETRIES = 100
DB_QUERY_TIMEOUT = 10000  // ms
BLOCKCHAIN_FALLBACK_EVERY_NTH_ATTEMPT = 5
```

---

## Related Documentation

- [ARCHITECTURE.md](./ARCHITECTURE.md) - Infrastructure layer in architecture
- [CONFIGURATION.md](./CONFIGURATION.md) - NonceService & ReceiptService configuration
- [ABI-SERVICES.md](./ABI-SERVICES.md) - ABI services used by infrastructure
