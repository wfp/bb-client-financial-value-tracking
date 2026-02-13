import type { Address, Hex } from 'viem';

import { BigNumber } from '../../utils/bigNumber';
import { PredefinedCurrency } from '../../customMath';
import { TransactionAttributes, TransactionInstance } from '../../models/transaction';

// ============================================================================
// Configuration Types
// ============================================================================

export type BlockchainClientType = 'besu' | 'parity';

export interface ClusterCleanerConfig {
    fetchInterval: number;
    cleanInterval: number;
    chunkSize: number;
    chunksLimit: number;
}

export interface BlockchainConfig {
    parityUrl: string;
    archiveNodeUrl: string;
    chainId: string;
    clientType?: BlockchainClientType;
    contractAuthorizedAddress?: string;
    contractAuthorizedSecret?: string;
    contractAddress?: string;
    nonceResolver?: string;
    receiptFetcher?: string;
    getBlockReceiptsMethod?: 'eth' | 'parity';
    receiptFetchInterval?: string;
    systemRegistrarContractAddress?: string;
    tokenFactoryContractAddress?: string;
    walletFactoryContractAddress?: string;
    categoryToTokenId?: string;
    receiptObserverInterval?: number;
    autoFundAccounts?: 'true' | 'false';
    gasEstimationMultiplier?: string;
}

// ============================================================================
// Token Types
// ============================================================================

export const ExpirationTokenTypes = {
    active: 'active',
    inactive: 'inactive',
    expired: 'expired',
    future: 'future',
    all: 'all',
} as const;

export type ExpirationTokenType = (typeof ExpirationTokenTypes)[keyof typeof ExpirationTokenTypes];

export const AmountTokenTypes = {
    all: 'all',
    positive: 'positive',
} as const;

export type AmountTokenType = (typeof AmountTokenTypes)[keyof typeof AmountTokenTypes];

export interface TokenContract {
    address: Address;
    validFrom: Date;
    validUntil: Date;
    metadata: any;
}

export interface TokenContractWithBalance extends TokenContract {
    balance: BigNumber;
}

// ============================================================================
// Account & Wallet Types
// ============================================================================

export interface Wallet {
    secret: string;
    public: string;
    address: `0x${string}`;
}

export interface BlockchainAccount {
    wallet: Wallet;
    recoveryPhrase: string;
}

export interface AccountCreationData {
    blockchainAddress: `0x${string}`;
    privateKeyEncrypted: string;
    initializationVector: string;
}

// ============================================================================
// Transaction Token Types
// ============================================================================

export type TransactionTokenStatus = 'unknown' | 'outstanding' | 'failed';

// ============================================================================
// Transaction Types
// ============================================================================

export interface TopUpBeneficiaryPayload {
    address: Address;
    amount: BigNumber;
}

export interface TopUpBatchParams {
    beneficiaries: TopUpBeneficiaryPayload[];
    category: string;
    interventionName: string;
    startDate: Date;
    expireDate: Date;
    transaction: TransactionAttributes;
}

export interface TopUpParams {
    beneficiaryAddress: Address;
    amount: BigNumber;
    category: string;
    interventionName: string;
    startDate: Date;
    expireDate: Date;
    transaction: TransactionAttributes;
}

export interface TopUpBatchResponse {
    blockchainTransaction: TransactionInstance;
    clusterId: Hex;
}

// ============================================================================
// Receipt Types
// ============================================================================

export interface ReceiptResult {
    logs: { topics: string[] }[];
    transactionHash: string;
    status: boolean;
    transactionIndex: string | number;
    blockNumber: string | number;
    blockHash: string;
    from: string;
    cumulativeGasUsed: string | number;
    gasUsed: string | number;
    contractAddress?: string;
}

export interface BlockReceiptResult {
    logs: { topics: string[] }[];
    transactionHash: string;
    status: string;
    transactionIndex: string | number;
    blockNumber: string | number;
    blockHash: string;
    from: string;
    cumulativeGasUsed: string | number;
    gasUsed: string | number;
    contractAddress?: string;
}

// ============================================================================
// Balance Types
// ============================================================================

export interface BalanceTokenType {
    active: Balance;
    inactive: Balance;
    all: Balance;
    expired: Balance;
    future: Balance;
}

export interface SerializedBalanceInterface {
    category: string;
    value: number;
    currency: PredefinedCurrency;
}

export class SerializedBalanceEntry implements SerializedBalanceInterface {
    category: string;
    value: number;
    currency: PredefinedCurrency;

    constructor(category: string, value: number, currency: PredefinedCurrency) {
        this.category = category;
        this.value = value;
        this.currency = currency;
    }
}

export class BalanceEntry {
    category: string;
    value: BigNumber;
    currency: PredefinedCurrency;

    constructor(category: string, value: BigNumber, currency: PredefinedCurrency) {
        this.category = category;
        this.value = value;
        this.currency = currency;
    }

    serialize(): SerializedBalanceEntry {
        return new SerializedBalanceEntry(this.category, this.value.toNumber(), this.currency);
    }
}

export class SerializedBalance {
    hash: string;
    entitlements: SerializedBalanceEntry[];

    constructor(hash: string, entitlements: SerializedBalanceEntry[]) {
        this.hash = hash;
        this.entitlements = entitlements;
    }

    static findBalanceEntryForCategory(
        requiredCategory: string,
        balances: SerializedBalanceEntry[]
    ): SerializedBalanceEntry {
        return balances.find((balanceEntry) => balanceEntry.category === requiredCategory);
    }
}

export class Balance {
    hash: string;
    entitlements: BalanceEntry[];

    constructor(hash: string, entitlements: BalanceEntry[]) {
        this.hash = hash;
        this.entitlements = entitlements;
    }

    static findBalanceEntryForCategory(requiredCategory: string, balances: BalanceEntry[]): BalanceEntry {
        return balances.find((balanceEntry) => balanceEntry.category === requiredCategory);
    }

    getFirstNotCoveredEntitlement(requestedEntitlements: BalanceEntry[]): {
        actual: BalanceEntry;
        requested: BalanceEntry;
    } {
        for (const requested of requestedEntitlements) {
            const requestedCurrency = requested.currency.name;
            const actual = this.entitlements.find(
                (e) => e.category === requested.category && e.currency.name === requestedCurrency && !!e.value
            );
            if (!actual || actual.value.isLessThan(requested.value)) {
                return { actual, requested };
            }
        }
        return null;
    }

    doesCover(requestedEntitlements: BalanceEntry[]) {
        return !this.getFirstNotCoveredEntitlement(requestedEntitlements);
    }

    serialize(): SerializedBalance {
        const serializedEntitlements = this.entitlements.map((entitlement) => entitlement.serialize());
        return new SerializedBalance(this.hash, serializedEntitlements);
    }
}
