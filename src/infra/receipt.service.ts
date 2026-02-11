import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { type Hash, type TransactionReceipt, type Address } from 'viem';
import * as retry from 'async-retry';

import { RECEIPT_FETCH_RETRIES, DB_QUERY_TIMEOUT, BLOCKCHAIN_FALLBACK_EVERY_NTH_ATTEMPT } from '../blockchain.const';
import { AppLoggerService } from '../../app-logger/app-logger.service';
import { InjectLogger } from '../../app-logger/app-logger.decorator';
import { DatabaseTransactionReceipt } from '../../../models/transactionReceipt.entity';
import { BlockchainConfigService } from './blockchain-config.service';
import { ClientService } from './client.service';
import { NonceService } from './nonce.service';
import { promiseTimeout } from '../../../timeoutPromise';
import { ReceiptNotAvailableException } from '../exception/receipt-not-available.exception';

@Injectable()
export class ReceiptService {
    constructor(
        @InjectLogger(ReceiptService.name)
        private readonly appLoggerService: AppLoggerService,
        @InjectModel(DatabaseTransactionReceipt)
        private readonly databaseTransactionReceiptRepository: typeof DatabaseTransactionReceipt,
        private readonly blockchainConfigService: BlockchainConfigService,
        private readonly blockchainClientService: ClientService,
        private readonly nonceService: NonceService
    ) {}

    async getTransactionReceipt(hash: Hash, interval?: number, retries?: number): Promise<TransactionReceipt | null> {
        this.appLoggerService.debug('ReceiptService.getTransactionReceipt called', {
            hash,
            interval,
            retries,
        });

        const receiptFetcherMode = this.blockchainConfigService.getReceiptFetcherMode();
        this.appLoggerService.debug('Receipt fetcher mode', { mode: receiptFetcherMode });

        // Mode: 'blockchain' - direct blockchain with retry (for tests without BlockchainObserver)
        if (receiptFetcherMode === 'blockchain') {
            this.appLoggerService.debug('Using blockchain receipt fetcher with retry');
            return this.getReceiptFromBlockchainWithRetry(hash, interval, retries);
        }

        // Mode: 'database' - database-first with blockchain fallback (for production)
        // Fetch sender address for nonce cleanup on failure
        const senderAddress = await this.getSenderAddressFromHash(hash);
        this.appLoggerService.debug('Using database receipt fetcher with retry and blockchain fallback', {
            senderAddress,
        });
        return this.getReceiptFromDatabaseWithRetry(hash, interval, retries, senderAddress || undefined);
    }

    public async getReceiptFromBlockchainWithRetry(
        hash: Hash,
        interval?: number,
        retries?: number
    ): Promise<TransactionReceipt | null> {
        const fetchInterval = interval ?? this.blockchainConfigService.getReceiptFetchInterval();
        const fetchRetries = retries ?? RECEIPT_FETCH_RETRIES;

        this.appLoggerService.debug('Getting receipt from blockchain with retry', {
            hash,
            fetchInterval,
            fetchRetries,
        });

        try {
            return await retry(
                async (bail, attempt) => {
                    if (attempt > 1) {
                        this.appLoggerService.debug(`Retrying blockchain receipt fetch, attempt ${attempt}`, { hash });
                    }

                    const publicClient = this.blockchainClientService.getPublicClient();

                    this.appLoggerService.debug(`[TIMING] About to call getTransactionReceipt, attempt ${attempt}`, {
                        hash,
                        timestamp: new Date().toISOString(),
                    });

                    const receipt = await publicClient.getTransactionReceipt({ hash });

                    this.appLoggerService.debug(`[TIMING] getTransactionReceipt returned, attempt ${attempt}`, {
                        hash,
                        timestamp: new Date().toISOString(),
                        hasReceipt: !!receipt,
                    });

                    if (!receipt) {
                        // Throw to trigger retry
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
                    onRetry: (error, attempt) => {
                        this.appLoggerService.warn(`Blockchain receipt fetch failed, attempt ${attempt}`, {
                            hash,
                            error,
                        });
                    },
                }
            );
        } catch (error) {
            // After all retries failed, return null instead of throwing
            this.appLoggerService.warn(`Receipt not found after all retries for transaction ${hash}`);
            return null;
        }
    }

    private async getReceiptFromDatabaseWithRetry(
        hash: Hash,
        interval?: number,
        retries?: number,
        senderAddress?: Address
    ): Promise<TransactionReceipt | null> {
        const fetchInterval = interval ?? this.blockchainConfigService.getReceiptFetchInterval();
        const fetchRetries = retries ?? RECEIPT_FETCH_RETRIES;

        this.appLoggerService.debug('Getting receipt from database with blockchain fallback', {
            hash,
            fetchInterval,
            fetchRetries,
            senderAddress,
        });

        try {
            return await retry(
                async (bail, attempt) => {
                    if (attempt % BLOCKCHAIN_FALLBACK_EVERY_NTH_ATTEMPT === 0) {
                        // Every N-th attempt, try blockchain directly
                        this.appLoggerService.debug(`Using blockchain fetcher fallback, attempt ${attempt}`, { hash });

                        this.appLoggerService.debug(
                            `[TIMING] About to call getTransactionReceipt (fallback), attempt ${attempt}`,
                            {
                                hash,
                                timestamp: new Date().toISOString(),
                            }
                        );

                        const publicClient = this.blockchainClientService.getPublicClient();
                        const receipt = await publicClient.getTransactionReceipt({ hash });

                        this.appLoggerService.debug(
                            `[TIMING] getTransactionReceipt returned (fallback), attempt ${attempt}`,
                            {
                                hash,
                                timestamp: new Date().toISOString(),
                                hasReceipt: !!receipt,
                            }
                        );

                        if (!receipt) {
                            throw new ReceiptNotAvailableException(hash);
                        }

                        return receipt;
                    } else {
                        // Try database first
                        this.appLoggerService.debug(`Get receipt from database, attempt ${attempt}`, { hash });

                        this.appLoggerService.debug(`[TIMING] About to query database, attempt ${attempt}`, {
                            hash,
                            timestamp: new Date().toISOString(),
                        });

                        const dbReceipt = await promiseTimeout(
                            this.databaseTransactionReceiptRepository.findOne({
                                where: { transactionHash: hash },
                            }),
                            DB_QUERY_TIMEOUT
                        );

                        this.appLoggerService.debug(`[TIMING] Database query returned, attempt ${attempt}`, {
                            hash,
                            timestamp: new Date().toISOString(),
                            hasDbReceipt: !!dbReceipt,
                        });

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
                    onRetry: (error, attempt) => {
                        this.appLoggerService.warn(`Database receipt fetch failed, attempt ${attempt}`, {
                            hash,
                            error,
                        });
                    },
                }
            );
        } catch (error) {
            // After all retries failed, delete nonce record if sender address provided
            this.appLoggerService.warn(`Receipt not found after all retries for transaction ${hash}`);

            if (senderAddress) {
                this.appLoggerService.warn('Deleting nonce record due to receipt fetch failure after all retries', {
                    hash,
                    senderAddress,
                });
                await this.nonceService.deleteDBNonceRecord(senderAddress);
            }

            return null;
        }
    }

    private convertToTransactionReceipt(dbReceipt: any): TransactionReceipt {
        // Convert old ReceiptResult format to Viem's TransactionReceipt
        return {
            blockHash: dbReceipt.blockHash as Hash,
            blockNumber: BigInt(dbReceipt.blockNumber),
            contractAddress: dbReceipt.contractAddress || null,
            cumulativeGasUsed: BigInt(dbReceipt.cumulativeGasUsed),
            effectiveGasPrice: BigInt(dbReceipt.effectiveGasPrice || 0),
            from: dbReceipt.from,
            gasUsed: BigInt(dbReceipt.gasUsed),
            logs: dbReceipt.logs || [],
            logsBloom: dbReceipt.logsBloom as `0x${string}`,
            status: dbReceipt.status === true || dbReceipt.status === '0x1' ? 'success' : 'reverted',
            to: dbReceipt.to || null,
            transactionHash: dbReceipt.transactionHash as Hash,
            transactionIndex: dbReceipt.transactionIndex,
            type: 'legacy',
        };
    }

    /**
     * Helper method to get sender address from transaction hash.
     * Returns null if transaction not found or error occurs.
     */
    async getSenderAddressFromHash(hash: Hash): Promise<Address | null> {
        try {
            const publicClient = this.blockchainClientService.getPublicClient();
            const transaction = await publicClient.getTransaction({ hash });
            return transaction?.from || null;
        } catch (error) {
            this.appLoggerService.warn('Failed to get sender address from transaction hash', { hash, error });
            return null;
        }
    }
}
