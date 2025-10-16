# Blockchain Module Exceptions

> **⚠️ CRITICAL:** This module uses **ONLY custom exceptions**. Never use `throw new Error()`. All errors thrown from this module are typed exceptions that extend `Error`.

## Overview

The blockchain module defines **34 custom exception classes** located in `shared/src/blockchain/exception/`. All exceptions follow a consistent pattern and provide specific error context.

## Exception Categories

### 1. Account & User Exceptions (7)

Errors related to user accounts (beneficiaries and vendors):

| Exception | When Thrown | Constructor Parameters |
|-----------|-------------|----------------------|
| `BeneficiaryNotPresentException` | Beneficiary not found in database | `beneficiaryId: string` |
| `BeneficiaryProxyAddressMissingException` | Beneficiary has no proxy address | `beneficiaryId: string` |
| `BeneficiaryPrivateKeyMissingException` | Beneficiary has no encrypted private key | `beneficiaryId: string` |
| `BeneficiaryInitializationVectorMissingException` | Beneficiary has no encryption IV | `beneficiaryId: string` |
| `VendorNotPresentException` | Vendor not found in database | `vendorId: string` |
| `VendorProxyAddressMissingException` | Vendor has no proxy address | `vendorId: string` |
| `VendorProxyAddressRequiredException` | Vendor proxy address required for operation | none |

**Example Usage:**

```typescript
// domain/blockchain-beneficiary.service.ts:182-185

const beneficiary = await this.beneficiaryRepository.findByPk(senderId);
if (!beneficiary) {
    throw new BeneficiaryNotPresentException(senderId);
}
if (!beneficiary.proxyContractAddress) {
    throw new BeneficiaryProxyAddressMissingException(beneficiary.id);
}
```

### 2. Transaction Exceptions (5)

Errors related to transaction processing:

| Exception | When Thrown | Constructor Parameters |
|-----------|-------------|----------------------|
| `TransactionAmountMissingException` | Transaction has no amount | none |
| `TransactionIdentifierMissingException` | Transaction created without ID | none |
| `TransactionFailedException` | Blockchain transaction failed | `operation: string, hash: Hash, reason: any` |
| `OriginalTransactionIdMissingException` | Missing original txId for reverse/adjust | none |
| `OriginalTokensNotFoundException` | Cannot find tokens from original transaction | `originalTxId: string` |

**Example Usage:**

```typescript
// domain/blockchain-transaction.service.ts:240-242

if (!createTransaction.amount) {
    throw new TransactionAmountMissingException();
}

// domain/blockchain-token.service.ts:134-136

const receipt = await this.receiptService.getTransactionReceipt(hash);
if (!receipt) {
    throw new TransactionFailedException('Swap', hash, 'no receipt');
}
```

### 3. Token & Balance Exceptions (8)

Errors related to token selection and balances:

| Exception | When Thrown | Constructor Parameters |
|-----------|-------------|----------------------|
| `TokensSelectionException` | Cannot select tokens for transaction | `message: string` |
| `TokenBalanceMismatchException` | Token balance doesn't match amount | `expected: string, actual: string` |
| `TokenNotFoundForCriteriaException` | No token found matching criteria | `criteria: string` |
| `TokenDecimalPrecisionException` | Token decimal precision error | `message: string` |
| `BurnAmountExceedsBalanceException` | Trying to burn more than balance | `token: Address, requested: string, actual: string` |
| `InsufficientBalanceForReverseException` | Vendor lacks balance for reverse | `token: Address, requested: string, actual: string` |
| `ReclaimTokensMissingException` | No tokens provided for reclaim | none |
| `ReclaimZeroBalanceException` | All tokens have zero balance | none |

**Example Usage:**

```typescript
// domain/blockchain-beneficiary.service.ts:231-233

if (!tokensToUse || tokensToUse.length === 0) {
    throw new TokensSelectionException('Unable to select tokens for spend transaction');
}

// domain/blockchain-beneficiary.service.ts:242-245

const totalBalance = squashedTokens.reduce((acc, token) => acc.plus(token.balance), new BigNumber(0));
if (!totalBalance.isEqualTo(targetAmount)) {
    throw new TokenBalanceMismatchException(targetAmount.toString(), totalBalance.toString());
}
```

### 4. Configuration Exceptions (5)

Errors related to missing or invalid configuration:

| Exception | When Thrown | Constructor Parameters |
|-----------|-------------|----------------------|
| `ConfigurationMissingException` | Required config value not set | `configKey: string` |
| `InvalidConfigurationException` | Config value is invalid/malformed | `configKey: string, reason: string` |
| `BlockchainAuthorizedSecretMissingException` | Missing authorized secret key | none |
| `OrganizationContractAddressMissingException` | Organization contract address not configured | none |
| `CategoryTokenMappingNotFoundException` | No token mapping for category | `category: string` |

**Example Usage:**

```typescript
// infra/blockchain-config.service.ts:11-15

private getRequired<T>(key: string): T {
    const value = this.configService.get<T>(key);
    if (value === undefined || value === null) {
        throw new ConfigurationMissingException(key);
    }
    return value;
}

// infra/blockchain-config.service.ts:70-72

try {
    return JSON.parse(configValue);
} catch (error) {
    throw new InvalidConfigurationException('blockchain.categoryToTokenId', error.message);
}
```

### 5. Validation Exceptions (4)

Errors related to parameter validation:

| Exception | When Thrown | Constructor Parameters |
|-----------|-------------|----------------------|
| `ArrayLengthMismatchException` | Array lengths don't match | `array1Name: string, array2Name: string` |
| `BadArgumentException` | Invalid argument provided | `message: string` |
| `InvalidPrivateKeyFormatException` | Private key format invalid | none |
| `WfpManagerRequiredException` | Operation requires WFP manager | none |

**Example Usage:**

```typescript
// abi/organization-abi.service.ts:170-172

if (params.tokens.length !== params.amounts.length) {
    throw new ArrayLengthMismatchException('tokens', 'amounts');
}

// infra/client.service.ts:56-58

if (!privateKey.startsWith('0x') || privateKey.length !== 66) {
    throw new InvalidPrivateKeyFormatException();
}
```

### 6. Blockchain State Exceptions (5)

Errors related to blockchain state and operations:

| Exception | When Thrown | Constructor Parameters |
|-----------|-------------|----------------------|
| `ReceiptNotAvailableException` | Transaction receipt not found | `hash: Hash` |
| `ProxyWalletEventNotFoundException` | ProxyWalletCreated event missing | `eventName?: string` |
| `BlockchainStateMismatchException` | DB and blockchain state differ | `description: string` |
| `MaxRetryAttemptsReachedException` | Max retry attempts reached | `operation: string, maxAttempts: number` |
| `NotImplementedException` | Feature not implemented | `feature: string` |

**Example Usage:**

```typescript
// infra/receipt.service.ts:83-86

const receipt = await publicClient.getTransactionReceipt({ hash });
if (!receipt) {
    throw new ReceiptNotAvailableException(hash);
}

// domain/blockchain-token.service.ts:365-373

if (token && !existsInBlockchain) {
    const errorMsg = `Token ${token.clusterId} exists in DB but not in blockchain`;
    this.appLoggerService.error(`DB/Blockchain state mismatch: ${errorMsg}`, { /* ... */ });
    throw new BlockchainStateMismatchException(errorMsg);
}

// infra/nonce.service.ts:137

throw new MaxRetryAttemptsReachedException('nonce generation', 100);
```

## Complete Exception List

```
shared/src/blockchain/exception/
├── array-length-mismatch.exception.ts
├── bad-argument.exception.ts
├── beneficiary-initialization-vector-missing.exception.ts
├── beneficiary-not-present.exception.ts
├── beneficiary-private-key-missing.exception.ts
├── beneficiary-proxy-address-missing.exception.ts
├── blockchain-authorized-secret-missing.exception.ts
├── blockchain-state-mismatch.exception.ts
├── burn-amount-exceeds-balance.exception.ts
├── category-token-mapping-not-found.exception.ts
├── configuration-missing.exception.ts
├── insufficient-balance-for-reverse.exception.ts
├── invalid-configuration.exception.ts
├── invalid-private-key-format.exception.ts
├── max-retry-attempts-reached.exception.ts
├── not-implemented.exception.ts
├── organization-contract-address-missing.exception.ts
├── original-tokens-not-found.exception.ts
├── original-transaction-id-missing.exception.ts
├── proxy-wallet-event-not-found.exception.ts
├── receipt-not-available.exception.ts
├── reclaim-tokens-missing.exception.ts
├── reclaim-zero-balance.exception.ts
├── token-balance-mismatch.exception.ts
├── token-decimal-precision.exception.ts
├── token-not-found-for-criteria.exception.ts
├── tokens-selection.exception.ts
├── transaction-amount-missing.exception.ts
├── transaction-failed.exception.ts
├── transaction-identifier-missing.exception.ts
├── vendor-not-present.exception.ts
├── vendor-proxy-address-missing.exception.ts
├── vendor-proxy-address-required.exception.ts
└── wfp-manager-required.exception.ts
```

**Total: 34 exceptions**

## Exception Pattern

All exceptions follow this pattern:

```typescript
export class ExampleException extends Error {
    constructor(param1: string, param2?: number) {
        super(`Clear error message with ${param1} and optional ${param2}`);
        this.name = ExampleException.name;
    }
}
```

### Standard Properties

Every exception has:
- **`name`**: Class name (e.g., `"BeneficiaryNotPresentException"`)
- **`message`**: Human-readable error message
- **`stack`**: Stack trace (inherited from `Error`)

## Error Handling Patterns

### Pattern 1: Catch Specific Exceptions

```typescript
try {
    await this.beneficiaryService.spend(transaction, tokens);
} catch (error) {
    if (error instanceof BeneficiaryNotPresentException) {
        // Handle missing beneficiary
        return { error: 'Beneficiary not found', code: 'BENEFICIARY_NOT_FOUND' };
    } else if (error instanceof TokensSelectionException) {
        // Handle token selection failure
        return { error: 'Insufficient funds', code: 'INSUFFICIENT_FUNDS' };
    } else if (error instanceof ConfigurationMissingException) {
        // Handle config error
        return { error: 'System misconfigured', code: 'CONFIG_ERROR' };
    }
    throw error; // Re-throw unknown errors
}
```

### Pattern 2: Type Guards

```typescript
function isConfigurationError(error: Error): boolean {
    return error instanceof ConfigurationMissingException ||
           error instanceof InvalidConfigurationException ||
           error instanceof BlockchainAuthorizedSecretMissingException ||
           error instanceof OrganizationContractAddressMissingException ||
           error instanceof CategoryTokenMappingNotFoundException;
}

try {
    await this.tokenService.deployNewExpiringToken({ /* ... */ });
} catch (error) {
    if (isConfigurationError(error)) {
        this.logger.fatal('System configuration error', { error });
        process.exit(1); // Configuration errors are fatal
    }
    // Handle other errors
}
```

### Pattern 3: Error Recovery

```typescript
async function retryOnTokenSelection(operation: () => Promise<any>, maxRetries = 3) {
    for (let attempt = 0; attempt < maxRetries; attempt++) {
        try {
            return await operation();
        } catch (error) {
            if (error instanceof TokensSelectionException && attempt < maxRetries - 1) {
                // Wait and retry
                await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
                continue;
            }
            throw error;
        }
    }
}
```

## Common Error Scenarios

### Scenario 1: Missing Configuration

**Error Chain:**
```
Application calls Domain Service
↓
Domain Service calls Infrastructure Service
↓
Infrastructure Service calls ABI Service
↓
ABI Service needs config value
↓
ConfigurationMissingException thrown
```

**How to Fix:**
1. Check environment variables
2. Ensure all required config is set
3. See CONFIGURATION.md for required values

### Scenario 2: Insufficient Balance

**Error Chain:**
```
Application requests beneficiary spend
↓
Domain Service selects tokens
↓
Not enough tokens available
↓
TokensSelectionException thrown
```

**How to Handle:**
```typescript
try {
    await this.beneficiaryService.spend(transaction, tokens);
} catch (error) {
    if (error instanceof TokensSelectionException) {
        // Get actual balance
        const balance = await this.beneficiaryService.getBalance(proxyAddress);

        // Return user-friendly error
        return {
            error: 'Insufficient balance',
            requested: transaction.amount,
            available: balance.entitlements[0].value.toString()
        };
    }
    throw error;
}
```

### Scenario 3: Transaction Failed

**Error Chain:**
```
Application sends transaction
↓
Domain Service executes blockchain call
↓
Transaction mined but reverted
↓
TransactionFailedException thrown
```

**How to Handle:**
```typescript
try {
    const result = await this.topupService.topUp({ /* ... */ });
} catch (error) {
    if (error instanceof TransactionFailedException) {
        this.logger.error('Blockchain transaction failed', {
            operation: error.operation,
            hash: error.hash,
            reason: error.reason
        });

        // Check transaction on blockchain explorer
        // Retry or alert admin
    }
    throw error;
}
```

## Testing with Exceptions

### Unit Tests

```typescript
describe('BlockchainBeneficiaryService', () => {
    it('should throw BeneficiaryNotPresentException when beneficiary not found', async () => {
        // Setup
        beneficiaryRepository.findByPk.mockResolvedValue(null);

        // Execute & Assert
        await expect(
            service.spend(transactionParams, tokens)
        ).rejects.toThrow(BeneficiaryNotPresentException);
    });

    it('should throw TokensSelectionException when no tokens available', async () => {
        // Setup
        tokenService.getWithBalance.mockResolvedValue([]);

        // Execute & Assert
        await expect(
            service.spend(transactionParams, [])
        ).rejects.toThrow(TokensSelectionException);
    });
});
```

### Integration Tests

```typescript
describe('Blockchain Integration', () => {
    it('should handle configuration errors gracefully', async () => {
        // Setup: remove required config
        process.env.BLOCKCHAIN_CONTRACT_ADDRESS = '';

        // Execute
        try {
            await service.topUp({ /* ... */ });
            fail('Should have thrown');
        } catch (error) {
            // Assert: correct exception type
            expect(error).toBeInstanceOf(OrganizationContractAddressMissingException);
            expect(error.message).toContain('Organization contract address');
        }
    });
});
```

## Best Practices

### ✅ DO
- **Always use specific exception types** - Never `throw new Error()`
- **Catch specific exceptions** - Handle different errors appropriately
- **Log exceptions with context** - Include relevant data for debugging
- **Document exception scenarios** - In API docs and code comments
- **Test exception paths** - Ensure error handling works

### ❌ DON'T
- **Don't catch and ignore** - Always handle or re-throw
- **Don't use generic Error** - Always use custom exceptions
- **Don't lose stack traces** - Preserve original error when wrapping
- **Don't expose internal details** - Sanitize error messages for users
- **Don't forget to clean up** - Release resources in finally blocks

## Exception Hierarchy

While all exceptions extend `Error`, they can be grouped logically:

```
Error (base)
  ├─ Configuration Errors (5)
  │   ├─ ConfigurationMissingException
  │   ├─ InvalidConfigurationException
  │   ├─ BlockchainAuthorizedSecretMissingException
  │   ├─ OrganizationContractAddressMissingException
  │   └─ CategoryTokenMappingNotFoundException
  │
  ├─ Account Errors (7)
  │   ├─ BeneficiaryNotPresentException
  │   ├─ BeneficiaryProxyAddressMissingException
  │   ├─ BeneficiaryPrivateKeyMissingException
  │   ├─ BeneficiaryInitializationVectorMissingException
  │   ├─ VendorNotPresentException
  │   ├─ VendorProxyAddressMissingException
  │   └─ VendorProxyAddressRequiredException
  │
  ├─ Transaction Errors (5)
  │   ├─ TransactionAmountMissingException
  │   ├─ TransactionIdentifierMissingException
  │   ├─ TransactionFailedException
  │   ├─ OriginalTransactionIdMissingException
  │   └─ OriginalTokensNotFoundException
  │
  ├─ Token & Balance Errors (8)
  │   ├─ TokensSelectionException
  │   ├─ TokenBalanceMismatchException
  │   ├─ TokenNotFoundForCriteriaException
  │   ├─ TokenDecimalPrecisionException
  │   ├─ BurnAmountExceedsBalanceException
  │   ├─ InsufficientBalanceForReverseException
  │   ├─ ReclaimTokensMissingException
  │   └─ ReclaimZeroBalanceException
  │
  ├─ Validation Errors (4)
  │   ├─ ArrayLengthMismatchException
  │   ├─ BadArgumentException
  │   ├─ InvalidPrivateKeyFormatException
  │   └─ WfpManagerRequiredException
  │
  └─ Blockchain State Errors (5)
      ├─ ReceiptNotAvailableException
      ├─ ProxyWalletEventNotFoundException
      ├─ BlockchainStateMismatchException
      ├─ MaxRetryAttemptsReachedException
      └─ NotImplementedException
```

## Quick Reference

For quick error lookup:

| Error Code/Message Contains | Likely Exception |
|----------------------------|------------------|
| "not found" | `*NotPresentException` or `*NotFoundException` |
| "missing" | `*MissingException` |
| "mismatch" | `*MismatchException` |
| "exceeded" | `BurnAmountExceedsBalanceException` |
| "insufficient" | `InsufficientBalanceForReverseException` |
| "required" | `*RequiredException` |
| "invalid" | `Invalid*Exception` |
| "failed" | `TransactionFailedException` |
| "not available" | `ReceiptNotAvailableException` |

## Related Documentation

- [ARCHITECTURE.md](./ARCHITECTURE.md) - See error propagation flow
- [DOMAIN-SERVICES.md](./DOMAIN-SERVICES.md) - See which exceptions each service can throw
- [CONFIGURATION.md](./CONFIGURATION.md) - Configuration-related exceptions
