import { Injectable } from '@nestjs/common';

import { BlockchainConfigService } from './blockchain-config.service';
import { BlockchainClientType } from '../blockchain.types';

/**
 * JSON-RPC error codes for Besu
 * @see https://github.com/hyperledger/besu/blob/main/ethereum/api/src/main/java/org/hyperledger/besu/ethereum/api/jsonrpc/internal/response/RpcErrorType.java
 */
export const BesuErrorCodes = {
    // Standard JSON-RPC errors
    PARSE_ERROR: -32700,
    INVALID_REQUEST: -32600,
    METHOD_NOT_FOUND: -32601,
    INVALID_PARAMS: -32602,
    INTERNAL_ERROR: -32603,
    METHOD_NOT_ENABLED: -32604,

    // Transaction errors
    KNOWN_TRANSACTION: -32000,
    NONCE_TOO_LOW: -32001,
    INVALID_SIGNATURE: -32002,
    INTRINSIC_GAS_EXCEEDS_LIMIT: -32003,
    UPFRONT_COST_EXCEEDS_BALANCE: -32004,
    EXCEEDS_BLOCK_GAS_LIMIT: -32005,
    NONCE_TOO_HIGH: -32006,
    SENDER_NOT_AUTHORIZED: -32007,
    CHAIN_HEAD_UNAVAILABLE: -32008,
    GAS_PRICE_BELOW_MINIMUM: -32009,
    COINBASE_NOT_SET: -32010,

    // Execution
    EXECUTION_REVERTED: 3,
    VM_EXECUTION_ERROR: -32015,
} as const;

/**
 * JSON-RPC error codes for Parity/OpenEthereum
 * @see https://github.com/openethereum/parity-ethereum/blob/master/rpc/src/v1/helpers/errors.rs
 */
export const ParityErrorCodes = {
    // Standard JSON-RPC errors
    PARSE_ERROR: -32700,
    INVALID_REQUEST: -32600,
    METHOD_NOT_FOUND: -32601,
    INVALID_PARAMS: -32602,
    INTERNAL_ERROR: -32603,

    // Parity-specific errors
    NOT_IMPLEMENTED: -32000,
    STILL_SYNCING: -32001,
    AUTHOR_NOT_CONFIGURED: -32002,
    WORK_NOT_CHANGED: -32003,
    EXTERNAL_WORK_POW_ONLY: -32004,
    CANNOT_SUBMIT_WORK: -32005,
    CANNOT_SUBMIT_BLOCK: -32006,
    UNKNOWN_SEND_ERROR: -32009,
    TRANSACTION_EXECUTION_ERROR: -32010,
    VM_EXECUTION_ERROR: -32015,
    EXECUTION_EXCEPTION: -32016,
    DATABASE_ERROR: -32017,
    ACCOUNT_LOCKED: -32020,
    INVALID_PASSWORD: -32021,
    ACCOUNT_ERROR: -32023,
    PRIVATE_TX_FAILED: -32024,
    REQUEST_REJECTED: -32040,
    QUEUE_LIMIT: -32041,
    REQUEST_NOT_FOUND: -32042,
    ENCRYPTION_ERROR: -32055,
    ENCODING_ERROR: -32058,
    FETCH_ERROR: -32060,
    NO_LIGHT_PEERS: -32065,
    NO_PEERS: -32066,
    METHOD_DEPRECATED: -32070,
    NOT_OFFICIAL_RPC: -32071,
    RESTART_FAILED: -32080,
} as const;

export type IsRetriableWriteErrorResult = {
    isRetriable: boolean;
    shouldIncrementNonce: boolean;
};

@Injectable()
export class ErrorClassifierService {
    constructor(private readonly blockchainConfigService: BlockchainConfigService) {}

    isRetriableReadError(error: any): boolean {
        const clientType = this.blockchainConfigService.getClientType();
        const code = this.extractErrorCode(error);

        if (code !== null) {
            return this.isRetriableByCode(code, clientType, 'read');
        }

        if (this.isNetworkError(error)) {
            return true;
        }

        // Default: retry for read operations (safer)
        return true;
    }

    isRetriableWriteError(error: any): IsRetriableWriteErrorResult {
        // When retryOnSpecificErrors is disabled, retry on all errors (old behavior)
        if (!this.blockchainConfigService.retryOnSpecificErrors()) {
            return { isRetriable: true, shouldIncrementNonce: true }; // Retriable for all write errors
        }

        const clientType = this.blockchainConfigService.getClientType();
        const code = this.extractErrorCode(error);
        const message = this.extractErrorMessage(error);

        // Special case: "already imported" means we should retry with a new nonce
        if (message.includes('already imported') || message.includes('already known')) {
            return { isRetriable: true, shouldIncrementNonce: true };
        }

        if (code !== null) {
            return { isRetriable: this.isRetriableByCode(code, clientType, 'write'), shouldIncrementNonce: false };
        }

        if (this.isNetworkError(error)) {
            return { isRetriable: true, shouldIncrementNonce: false };
        }

        // Default: non-retriable for write operations (avoid wasting nonces)
        return { isRetriable: false, shouldIncrementNonce: false };
    }

    private isRetriableByCode(
        code: number,
        clientType: BlockchainClientType,
        operationType: 'read' | 'write'
    ): boolean {
        if (clientType === 'besu') {
            return this.isRetriableBesuError(code, operationType);
        }
        return this.isRetriableParityError(code, operationType);
    }

    private isRetriableBesuError(code: number, operationType: 'read' | 'write'): boolean {
        // Non-retriable error codes
        const nonRetriableCodes: number[] = [
            BesuErrorCodes.VM_EXECUTION_ERROR,
            BesuErrorCodes.EXECUTION_REVERTED,
            BesuErrorCodes.INVALID_PARAMS,
            BesuErrorCodes.METHOD_NOT_FOUND,
            BesuErrorCodes.METHOD_NOT_ENABLED,
            BesuErrorCodes.NONCE_TOO_LOW,
            BesuErrorCodes.NONCE_TOO_HIGH,
            BesuErrorCodes.UPFRONT_COST_EXCEEDS_BALANCE,
            BesuErrorCodes.INTRINSIC_GAS_EXCEEDS_LIMIT,
            BesuErrorCodes.EXCEEDS_BLOCK_GAS_LIMIT,
            BesuErrorCodes.GAS_PRICE_BELOW_MINIMUM,
            BesuErrorCodes.SENDER_NOT_AUTHORIZED,
            BesuErrorCodes.INVALID_SIGNATURE,
        ];

        if (nonRetriableCodes.includes(code)) {
            return false;
        }

        // Explicitly retriable codes
        const retriableCodes: number[] = [BesuErrorCodes.KNOWN_TRANSACTION, BesuErrorCodes.INTERNAL_ERROR];

        if (retriableCodes.includes(code)) {
            return true;
        }

        // Unknown code: retriable for reads, non-retriable for writes
        return operationType === 'read';
    }

    private isRetriableParityError(code: number, operationType: 'read' | 'write'): boolean {
        // Non-retriable error codes
        const nonRetriableCodes: number[] = [
            ParityErrorCodes.VM_EXECUTION_ERROR,
            ParityErrorCodes.TRANSACTION_EXECUTION_ERROR,
            ParityErrorCodes.EXECUTION_EXCEPTION,
            ParityErrorCodes.INVALID_PARAMS,
            ParityErrorCodes.METHOD_NOT_FOUND,
            ParityErrorCodes.NOT_IMPLEMENTED,
            ParityErrorCodes.METHOD_DEPRECATED,
            ParityErrorCodes.ACCOUNT_LOCKED,
            ParityErrorCodes.INVALID_PASSWORD,
            ParityErrorCodes.ACCOUNT_ERROR,
            ParityErrorCodes.REQUEST_REJECTED,
            ParityErrorCodes.QUEUE_LIMIT,
        ];

        if (nonRetriableCodes.includes(code)) {
            return false;
        }

        // Explicitly retriable codes
        const retriableCodes: number[] = [
            ParityErrorCodes.STILL_SYNCING,
            ParityErrorCodes.NO_PEERS,
            ParityErrorCodes.NO_LIGHT_PEERS,
            ParityErrorCodes.INTERNAL_ERROR,
            ParityErrorCodes.DATABASE_ERROR,
            ParityErrorCodes.FETCH_ERROR,
        ];

        if (retriableCodes.includes(code)) {
            return true;
        }

        // UNKNOWN_SEND_ERROR: non-retriable for writes
        if (code === ParityErrorCodes.UNKNOWN_SEND_ERROR && operationType === 'write') {
            return false;
        }

        // Unknown code: retriable for reads, non-retriable for writes
        return operationType === 'read';
    }

    private extractErrorCode(error: any): number | null {
        const code = error?.code ?? error?.cause?.code ?? error?.cause?.cause?.code ?? error?.cause?.cause?.cause?.code;
        return typeof code === 'number' ? code : null;
    }

    private extractErrorMessage(error: any): string {
        const message = error?.message || error?.shortMessage || error?.details || '';
        return typeof message === 'string' ? message.toLowerCase() : '';
    }

    private isNetworkError(error: any): boolean {
        const message = this.extractErrorMessage(error);
        const networkPatterns = [
            'timeout',
            'etimedout',
            'econnrefused',
            'econnreset',
            'enotfound',
            'enetunreach',
            'socket hang up',
            'network error',
            'fetch failed',
        ];
        return networkPatterns.some((pattern) => message.includes(pattern));
    }
}
