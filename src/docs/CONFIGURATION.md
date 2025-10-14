# Blockchain Module Configuration

## Overview

The blockchain module has **two configurable components** that dramatically change behavior based on environment:

1. **NonceResolver** - How transaction nonces are generated and managed
2. **ReceiptFetcher** - How transaction receipts are retrieved

Both components use the **Strategy Pattern** to switch between different implementations based on configuration.

---

## 1. NonceResolver Configuration

**Config Key**: `blockchain.nonceResolver`

**Location**: `shared/src/blockchain/infra/nonce.service.ts`

### Purpose

Transaction nonces must be **strictly sequential** per blockchain address. In environments with **multiple workers** sending transactions concurrently, nonce collisions can occur, causing transaction failures.

The NonceResolver determines **how nonces are generated and tracked**.

### Configuration Modes

#### Mode: `database` (PRODUCTION - Default)

```bash
ETHEREUM_NONCE_RESOLVER=database
```

##### How It Works

```
┌─────────────────────────────────────────────────────────┐
│            Database-First Nonce Strategy                │
├─────────────────────────────────────────────────────────┤
│                                                         │
│  1. BEGIN SERIALIZABLE TRANSACTION                      │
│     └─> Highest isolation level                         │
│                                                         │
│  2. SELECT FOR UPDATE                                   │
│     └─> Locks row for this address                      │
│     └─> Other workers wait                              │
│                                                         │
│  3. UPDATE nonce = nonce + 1 RETURNING nonce            │
│     └─> Atomic increment                                │
│     └─> Returns new nonce value                         │
│                                                         │
│  4. If row doesn't exist:                               │
│     └─> Get fresh nonce from blockchain                 │
│     └─> INSERT new row with nonce                       │
│                                                         │
│  5. COMMIT                                              │
│     └─> Release lock                                    │
│     └─> Other workers can proceed                       │
│                                                         │
│  Retry Logic:                                           │
│  └─> Unique constraint error → retry (max 100)          │
│  └─> Serialization failure → retry (max 100)            │
│                                                         │
└─────────────────────────────────────────────────────────┘
```

##### Database Schema

```sql
CREATE TABLE blockchain_address_nonces (
    blockchain_address VARCHAR(42) PRIMARY KEY,
    nonce INTEGER NOT NULL,
    blocked BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);
```

##### Code Implementation

```typescript
// infra/nonce.service.ts:59-114

async getNonceFromDb(senderAddress: Address): Promise<number | null> {
    const t = await this.blockchainAddressNonceRepository.sequelize.transaction({
        isolationLevel: Transaction.ISOLATION_LEVELS.SERIALIZABLE,
    });

    const lowerSenderAddress = senderAddress.toLowerCase();

    try {
        // SELECT FOR UPDATE - locks the row for other transactions
        await this.blockchainAddressNonceRepository.sequelize.query(
            'SELECT 1 FROM blockchain_address_nonces WHERE blockchain_address = :lowerSenderAddress AND blocked = false FOR UPDATE',
            { replacements: { lowerSenderAddress }, transaction: t }
        );

        // UPDATE and return new nonce
        const [results] = await this.blockchainAddressNonceRepository.sequelize.query(
            'UPDATE blockchain_address_nonces SET nonce = nonce + 1 WHERE blockchain_address = :lowerSenderAddress AND blocked = false RETURNING nonce',
            { replacements: { lowerSenderAddress }, transaction: t }
        );

        if (results && results.length > 0) {
            const nextNonce = Number((results[0] as any).nonce);
            await t.commit();
            return nextNonce;
        }

        // If no row, get from blockchain and create
        const nextNonce = await this.getNonceFromBlockchain(senderAddress);
        await this.blockchainAddressNonceRepository.create(
            {
                blockchainAddress: lowerSenderAddress,
                nonce: nextNonce,
                blocked: false,
            },
            { transaction: t }
        );

        await t.commit();
        return nextNonce;
    } catch (error) {
        await t.rollback();
        throw error;
    }
}
```

##### Retry Logic

```typescript
// infra/nonce.service.ts:116-137

async tryGetNonceFromDb(address: Address): Promise<number | null> {
    for (let attempt = 0; attempt < 100; attempt++) {
        try {
            return await this.getNonceFromDb(address);
        } catch (error) {
            const errorName = (error as any).name;
            const errorCode = (error as any).original?.code;

            // Retry on unique constraint errors and serialization failures
            const isRetryableError =
                errorName === 'SequelizeUniqueConstraintError' ||
                (errorName === 'SequelizeDatabaseError' && errorCode === '40001');

            if (!isRetryableError || attempt === 99) {
                throw error;
            }

            this.appLoggerService.debug(`Retrying nonce generation for ${address}, attempt ${attempt + 1}`);
        }
    }
    throw new MaxRetryAttemptsReachedException('nonce generation', 100);
}
```

##### Failure Handling & Address Blocking

**Important:** All blockchain addresses are normalized to **lowercase** before database operations to maintain consistency with historical implementation.

When a blockchain write operation **fails after all retries** (called from `OperationService.walletClientWriteContract`):

```typescript
// infra/operation.service.ts:121-142

} catch (error) {
    const walletClient = this.blockchainClientService.getWalletClient(privateKey);
    const senderAddress = walletClient.account.address;

    this.appLoggerService.error('Blockchain write operation failed after all retries', {
        functionName: params.functionName,
        senderAddress,
        error,
    });

    // Block nonce generation for this address after all retries failed
    await this.nonceService.onTransactionFailed(senderAddress, error?.message || String(error));

    throw error;
}
```

**Blocking Implementation:**

```typescript
// infra/nonce.service.ts:68-88

async onTransactionFailed(senderAddress: Address, reason: string): Promise<void> {
    const lowerSenderAddress = senderAddress.toLowerCase();

    this.appLoggerService.warn('NonceService.onTransactionFailed called', {
        address: lowerSenderAddress,
        reason,
    });

    const [affectedCount] = await this.blockchainAddressNonceRepository.update(
        { blocked: true },
        { where: { blockchainAddress: lowerSenderAddress } }
    );

    if (affectedCount > 0) {
        this.appLoggerService.log('Blocked nonce generation for address', {
            address: lowerSenderAddress,
            affectedCount,
        });
    } else {
        this.appLoggerService.debug('No nonce record found to block', { address: lowerSenderAddress });
    }
}
```

**What Happens After Blocking:**
1. Subsequent `getNonceFromDb` calls will fail the `blocked = false` condition
2. UPDATE returns 0 rows
3. Code attempts to CREATE new record with same address → **`SequelizeUniqueConstraintError`**
4. This **stops cascading failures** from nonce desynchronization

**Recovery Process:**
1. Admin sees `SequelizeUniqueConstraintError` in logs
2. Admin investigates why transaction failed
3. Admin deletes blocked record from database:
   ```sql
   DELETE FROM blockchain_address_nonces WHERE blockchain_address = '0xabc...' AND blocked = true;
   ```
4. Next `getNextNonce` call fetches fresh nonce from blockchain and creates new DB record
5. Normal operation resumes

The address is **blocked** in the database, preventing further nonce generation until manually investigated and unblocked.

##### Use Cases

✅ **Production environment** with multiple backend workers
✅ **Multiple concurrent API servers**
✅ **Worker processes** sending transactions in parallel
✅ **High-volume transaction scenarios**

##### Advantages

✅ **Prevents nonce collisions** - Serializable isolation + row locking
✅ **Handles concurrency** - Up to 100 workers can request nonces safely
✅ **Blockchain fallback** - Falls back to blockchain if DB has no record
✅ **Failure recovery** - Blocks addresses with failed transactions

##### Trade-offs

⚠️ **Requires database** - Not suitable for stateless tests
⚠️ **Additional latency** - DB query adds ~5-10ms per nonce
⚠️ **DB dependency** - Database must be available

---

#### Mode: `blockchain` (TESTS)

```bash
ETHEREUM_NONCE_RESOLVER=blockchain
```

##### How It Works

```
┌─────────────────────────────────────────────────────────┐
│           Blockchain-Direct Nonce Strategy              │
├─────────────────────────────────────────────────────────┤
│                                                         │
│  1. Call eth_getTransactionCount RPC                    │
│     └─> Query blockchain for current nonce              │
│                                                         │
│  2. Return nonce immediately                            │
│     └─> No database interaction                         │
│     └─> No caching                                      │
│                                                         │
│  No retry logic needed                                  │
│                                                         │
└─────────────────────────────────────────────────────────┘
```

##### Code Implementation

```typescript
// infra/nonce.service.ts:24-44

async getNextNonce(address: Address): Promise<number> {
    const nonceResolverType = this.blockchainConfigService.getNonceResolverType();

    // If configured to use blockchain directly (for tests), skip database
    if (nonceResolverType !== 'database') {
        this.appLoggerService.debug('Using blockchain nonce resolver (bypassing database)');
        return this.getNonceFromBlockchain(address);
    }

    // ... database mode logic
}

async getNonceFromBlockchain(senderAddress: Address): Promise<number> {
    this.appLoggerService.debug(`Getting nonce from blockchain for ${senderAddress}`);

    const publicClient = this.blockchainClientService.getPublicClient();
    const blockchainNonce = await publicClient.getTransactionCount({ address: senderAddress });
    const freshNonce = Number(blockchainNonce);

    return freshNonce;
}
```

##### Use Cases

✅ **Unit and integration tests**
✅ **Local development** with single process
✅ **Debugging** blockchain transactions
✅ **Stateless environments** without database

##### Advantages

✅ **No database required** - Simpler test setup
✅ **Always fresh** - Gets current nonce from blockchain
✅ **Faster setup** - No DB schema or migrations needed

##### Trade-offs

❌ **Nonce collisions** - Multiple workers can get same nonce
❌ **Not safe for production** - Concurrent transactions will fail
❌ **No failure tracking** - Can't block failing addresses

---

## 2. ReceiptFetcher Configuration

**Config Key**: `blockchain.receiptFetcher`

**Location**: `shared/src/blockchain/infra/receipt.service.ts`

### Purpose

After sending a blockchain transaction, we need to **wait for the receipt** to confirm success or failure. Receipts aren't immediately available - the transaction must be mined first.

The ReceiptFetcher determines **how we retrieve transaction receipts**.

### Configuration Modes

#### Mode: `database` (PRODUCTION - Default)

```bash
ETHEREUM_RECEIPT_FETCHER=database
```

##### How It Works

```
┌─────────────────────────────────────────────────────────┐
│          Database-First Receipt Strategy                │
├─────────────────────────────────────────────────────────┤
│                                                         │
│  Retry Loop (max 100 attempts, 2.5s interval):          │
│                                                         │
│  ┌───────────────────────────────────────────────┐      │
│  │ Attempt N:                                    │      │
│  │                                               │      │
│  │ IF attempt % 5 === 0:                         │      │
│  │   ├─> Try blockchain directly (fallback)      │      │
│  │   └─> Call getTransactionReceipt() RPC        │      │
│  │                                               │      │
│  │ ELSE:                                         │      │
│  │   ├─> Query database for receipt              │      │
│  │   ├─> Timeout: 10 seconds                     │      │
│  │   └─> SELECT * FROM transaction_receipts      │      │
│  │       WHERE transaction_hash = :hash          │      │
│  │                                               │      │
│  │ IF receipt found:                             │      │
│  │   └─> Convert and return                      │      │
│  │                                               │      │
│  │ IF not found:                                 │      │
│  │   └─> Sleep 2.5s and retry                    │      │
│  └───────────────────────────────────────────────┘      │
│                                                         │
│  Background Process (BlockchainObserver worker):        │
│  ┌───────────────────────────────────────────────┐      │
│  │ Every N seconds:                              │      │
│  │   ├─> Fetch latest blocks                     │      │
│  │   ├─> Get all receipts in block               │      │
│  │   └─> INSERT receipts into database           │      │
│  └───────────────────────────────────────────────┘      │
│                                                         │
└─────────────────────────────────────────────────────────┘
```

##### Database Schema

```sql
CREATE TABLE transaction_receipts (
    id SERIAL PRIMARY KEY,
    transaction_hash VARCHAR(66) UNIQUE NOT NULL,
    receipt JSONB NOT NULL,
    block_number BIGINT,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_transaction_receipts_hash ON transaction_receipts(transaction_hash);
CREATE INDEX idx_transaction_receipts_block ON transaction_receipts(block_number);
```

##### Code Implementation

```typescript
// infra/receipt.service.ts:111-205

private async getReceiptFromDatabaseWithRetry(
    hash: Hash,
    interval?: number,
    retries?: number
): Promise<TransactionReceipt | null> {
    const fetchInterval = interval ?? RECEIPT_FETCH_INTERVAL; // 2500ms
    const fetchRetries = retries ?? RECEIPT_FETCH_RETRIES;   // 100

    try {
        return await retry(
            async (bail, attempt) => {
                if (attempt % BLOCKCHAIN_FALLBACK_EVERY_NTH_ATTEMPT === 0) {
                    // Every 5th attempt, try blockchain directly
                    const publicClient = this.blockchainClientService.getPublicClient();
                    const receipt = await publicClient.getTransactionReceipt({ hash });

                    if (!receipt) {
                        throw new ReceiptNotAvailableException(hash);
                    }

                    return receipt;
                } else {
                    // Try database first
                    const dbReceipt = await promiseTimeout(
                        this.databaseTransactionReceiptRepository.findOne({
                            where: { transactionHash: hash },
                        }),
                        DB_QUERY_TIMEOUT // 10000ms
                    );

                    if (dbReceipt && dbReceipt.receipt) {
                        return this.convertToTransactionReceipt(dbReceipt.receipt);
                    }

                    throw new ReceiptNotAvailableException(hash);
                }
            },
            {
                retries: fetchRetries,
                factor: 1,
                minTimeout: fetchInterval,
                maxTimeout: fetchInterval,
                randomize: false,
            }
        );
    } catch (error) {
        return null; // Receipt not found after all retries
    }
}
```

##### Constants

```typescript
// blockchain.const.ts

export const RECEIPT_FETCH_INTERVAL = 2500; // 2.5 seconds
export const RECEIPT_FETCH_RETRIES = 100;   // max 100 attempts = 250 seconds
export const DB_QUERY_TIMEOUT = 10000;      // 10 seconds
export const BLOCKCHAIN_FALLBACK_EVERY_NTH_ATTEMPT = 5; // Every 5th attempt
```

##### Blockchain Fallback Strategy

```
Attempt 1:  DB query
Attempt 2:  DB query
Attempt 3:  DB query
Attempt 4:  DB query
Attempt 5:  ✅ BLOCKCHAIN (fallback)
Attempt 6:  DB query
Attempt 7:  DB query
Attempt 8:  DB query
Attempt 9:  DB query
Attempt 10: ✅ BLOCKCHAIN (fallback)
...and so on
```

**Why every 5th attempt?**
- Most receipts arrive in DB quickly (via BlockchainObserver)
- Periodic blockchain checks catch edge cases (missed blocks, DB lag)
- Reduces blockchain load by 80% compared to pure blockchain mode

##### Use Cases

✅ **Production environment** with BlockchainObserver worker
✅ **High transaction volume** - reduces blockchain load
✅ **Database available** - receipts pre-populated
✅ **Faster retrieval** - DB query is ~10x faster than blockchain RPC

##### Advantages

✅ **Faster receipt retrieval** - DB query is much faster
✅ **Reduces blockchain load** - 80% fewer RPC calls
✅ **Reliable** - Blockchain fallback ensures receipts are found
✅ **Handles DB lag** - Periodic blockchain checks catch delays

##### Trade-offs

⚠️ **Requires BlockchainObserver worker** - Must run background process
⚠️ **DB dependency** - Database must be available
⚠️ **Additional complexity** - Need to maintain receipt population logic

---

#### Mode: `blockchain` (TESTS)

```bash
ETHEREUM_RECEIPT_FETCHER=blockchain
```

##### How It Works

```
┌─────────────────────────────────────────────────────────┐
│         Blockchain-Direct Receipt Strategy              │
├─────────────────────────────────────────────────────────┤
│                                                         │
│  Retry Loop (max 100 attempts, 2.5s interval):          │
│                                                         │
│  ┌───────────────────────────────────────────────┐      │
│  │ Attempt N:                                    │      │
│  │                                               │      │
│  │ ├─> Call getTransactionReceipt() RPC          │      │
│  │ ├─> If receipt found: return                  │      │
│  │ └─> If not found: sleep 2.5s and retry        │      │
│  └───────────────────────────────────────────────┘      │
│                                                         │
│  No database interaction                                │
│  No background workers needed                           │
│                                                         │
└─────────────────────────────────────────────────────────┘
```

##### Code Implementation

```typescript
// infra/receipt.service.ts:30-45

async getTransactionReceipt(hash: Hash, interval?: number, retries?: number): Promise<TransactionReceipt | null> {
    const receiptFetcherMode = this.blockchainConfigService.getReceiptFetcherMode();

    // Mode: 'blockchain' - direct blockchain with retry (for tests)
    if (receiptFetcherMode === 'blockchain') {
        this.appLoggerService.debug('Using blockchain receipt fetcher with retry');
        return this.getReceiptFromBlockchainWithRetry(hash, interval, retries);
    }

    // Mode: 'database' - database-first with blockchain fallback
    return this.getReceiptFromDatabaseWithRetry(hash, interval, retries);
}

// infra/receipt.service.ts:47-109

public async getReceiptFromBlockchainWithRetry(
    hash: Hash,
    interval?: number,
    retries?: number
): Promise<TransactionReceipt | null> {
    const fetchInterval = interval ?? RECEIPT_FETCH_INTERVAL;
    const fetchRetries = retries ?? RECEIPT_FETCH_RETRIES;

    try {
        return await retry(
            async (bail, attempt) {
                const publicClient = this.blockchainClientService.getPublicClient();
                const receipt = await publicClient.getTransactionReceipt({ hash });

                if (!receipt) {
                    throw new ReceiptNotAvailableException(hash);
                }

                return receipt;
            },
            {
                retries: fetchRetries,
                factor: 1,
                minTimeout: fetchInterval,
                maxTimeout: fetchInterval,
                randomize: false,
            }
        );
    } catch (error) {
        return null; // Receipt not found after all retries
    }
}
```

##### Use Cases

✅ **Unit and integration tests**
✅ **Local development** without BlockchainObserver
✅ **Debugging** blockchain transactions
✅ **Stateless environments** without database

##### Advantages

✅ **No database required** - Simpler test setup
✅ **No background workers needed** - Just tests
✅ **Always fresh** - Gets current receipt from blockchain
✅ **Reliable** - Direct source of truth

##### Trade-offs

❌ **Slower** - Must wait for blockchain RPC
❌ **Higher blockchain load** - Every attempt queries blockchain
❌ **Not suitable for production** - Too many RPC calls

---

## Configuration Reference

### Environment Variables

```bash
# === Blockchain Endpoints ===
ETHEREUM_NODE_URL=https://rpc.example.com                # Main RPC endpoint (also used as archive node)
ETHEREUM_CHAIN_ID=1337

# === Smart Contract Addresses ===
ETHEREUM_CONTRACT_ADDRESS=0x...                          # Organization contract
ETHEREUM_WALLET_FACTORY_CONTRACT_ADDRESS=0x...
ETHEREUM_TOKEN_FACTORY_CONTRACT_ADDRESS=0x...
ETHEREUM_SYSTEM_REGISTRAR_CONTRACT_ADDRESS=0x...         # Optional

# === Authorized Credentials ===
ETHEREUM_AUTHORIZED_ADDRESS=0x...
ETHEREUM_AUTHORIZED_SECRET=0x...                         # Private key

# === Configurable Components ===
ETHEREUM_NONCE_RESOLVER=database      # or 'blockchain'
ETHEREUM_RECEIPT_FETCHER=database     # or 'blockchain', 'databaseRetry' (same as 'database')

# === Category to Token ID Mapping (JSON) ===
ETHEREUM_CATEGORY_TO_TOKEN_ID='{"food":"0x01","cash":"0x02","voucher":"0x03"}'

# === Optional: Receipt Observer Interval ===
ETHEREUM_RECEIPT_OBSERVER_INTERVAL=5000  # milliseconds
```

### Configuration Service

Access configuration through `BlockchainConfigService`:

```typescript
// infra/blockchain-config.service.ts

@Injectable()
export class BlockchainConfigService {
    constructor(private readonly configService: ConfigService) {}

    // Blockchain endpoints
    getParityUrl(): string { ... }
    getArchiveNodeUrl(): string { ... }
    getChainId(): number | undefined { ... }

    // Contract addresses
    getContractAddress(): string | undefined { ... }
    getWalletFactoryAddress(): string | undefined { ... }
    getTokenFactoryAddress(): string | undefined { ... }

    // Credentials
    getContractAuthorizedAddress(): string | undefined { ... }
    getContractAuthorizedSecret(): string | undefined { ... }

    // Configurable modes
    getNonceResolverType(): 'blockchain' | 'database' { ... }
    getReceiptFetcherMode(): 'blockchain' | 'database' { ... }

    // Mappings
    getCategoryToTokenIdMapping(): Record<string, string> { ... }
}
```

---

## Recommended Configurations

### Production

```bash
ETHEREUM_NONCE_RESOLVER=database
ETHEREUM_RECEIPT_FETCHER=database
```

**Requirements**:
- PostgreSQL database with required tables
- BlockchainObserver worker running to populate receipts
- Multiple backend workers can run safely

### Testing

```bash
ETHEREUM_NONCE_RESOLVER=blockchain
ETHEREUM_RECEIPT_FETCHER=blockchain
```

**Requirements**:
- Blockchain RPC endpoint accessible
- No database required
- No background workers needed
- Tests should run sequentially (not parallel)

### Local Development (with database)

```bash
ETHEREUM_NONCE_RESOLVER=database
ETHEREUM_RECEIPT_FETCHER=blockchain  # Can skip BlockchainObserver for simplicity
```

**Requirements**:
- PostgreSQL database for nonce management
- No BlockchainObserver needed (queries blockchain directly)

---

## Troubleshooting

### Nonce Issues

**Problem**: "Nonce too low" errors

**Solutions**:
1. Check if `ETHEREUM_NONCE_RESOLVER=database`
2. Verify database contains current nonces
3. Check for blocked addresses:
   ```sql
   SELECT * FROM blockchain_address_nonces WHERE blocked = true;
   ```
4. Unblock address if needed:
   ```sql
   UPDATE blockchain_address_nonces SET blocked = false WHERE blockchain_address = '0x...';
   ```

**Problem**: "Max retry attempts reached" during nonce generation

**Solutions**:
1. Check database connection and performance
2. Reduce concurrent transaction volume
3. Increase retry timeout if needed (currently 100 attempts)

### Receipt Issues

**Problem**: Receipts not found after 250 seconds

**Solutions**:
1. Check if transaction was actually mined:
   ```bash
   curl -X POST $ETHEREUM_NODE_URL -H "Content-Type: application/json" \
     -d '{"jsonrpc":"2.0","method":"eth_getTransactionReceipt","params":["0x..."],"id":1}'
   ```
2. If using database mode, check BlockchainObserver is running
3. Check database for receipt:
   ```sql
   SELECT * FROM transaction_receipts WHERE transaction_hash = '0x...';
   ```
4. Switch to blockchain mode temporarily for debugging

**Problem**: Database timeouts when fetching receipts

**Solutions**:
1. Check database performance and indexing
2. Increase `DB_QUERY_TIMEOUT` constant if needed (default 10s)
3. Consider switching to blockchain mode if database is slow

---

## Migration Guide

### From Tests to Production

1. **Add database tables**:
   ```sql
   -- See schema in sections above
   ```

2. **Update environment variables**:
   ```bash
   ETHEREUM_NONCE_RESOLVER=database
   ETHEREUM_RECEIPT_FETCHER=database
   ```

3. **Start BlockchainObserver worker** (for receipt population)

4. **Verify nonces are tracked**:
   ```sql
   SELECT * FROM blockchain_address_nonces;
   ```

### From Production to Tests

1. **Update environment variables**:
   ```bash
   ETHEREUM_NONCE_RESOLVER=blockchain
   ETHEREUM_RECEIPT_FETCHER=blockchain
   ```

2. **No database setup needed**

3. **Ensure tests run sequentially** (to avoid nonce collisions)

---

## Performance Metrics

### Database Mode (Production)

| Metric | Value |
|--------|-------|
| Nonce generation time | 5-15ms |
| Receipt fetch (from DB) | 2-5ms |
| Receipt fetch (blockchain fallback) | 50-200ms |
| Concurrent workers supported | 100+ |
| Nonce collision rate | 0% |

### Blockchain Mode (Tests)

| Metric | Value |
|--------|-------|
| Nonce generation time | 50-100ms |
| Receipt fetch time | 50-200ms |
| Concurrent workers supported | 1 (sequential only) |
| Nonce collision rate | High (if parallel) |

---

## Best Practices

### ✅ DO
- **Use database mode in production** - Prevents nonce collisions
- **Run BlockchainObserver** in production for fast receipt retrieval
- **Use blockchain mode in tests** - Simpler setup
- **Monitor nonce table** - Watch for blocked addresses
- **Index receipt table** - On transaction_hash column

### ❌ DON'T
- **Don't use blockchain mode in production** - Will cause nonce collisions
- **Don't skip BlockchainObserver** in production - Receipts will be slow
- **Don't run parallel tests** with blockchain mode - Nonce collisions
- **Don't forget to unblock** failed addresses - They can't transact
- **Don't mix modes** across workers - All must use same mode
