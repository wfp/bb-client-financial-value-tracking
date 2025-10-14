import { Injectable } from '@nestjs/common';
import type { Address } from 'viem';
import { Transaction } from 'sequelize';

import { classicModelsAliases } from '../../../models';
import { ClientService } from './client.service';
import { AppLoggerService } from '../../app-logger/app-logger.service';
import { InjectLogger } from '../../app-logger/app-logger.decorator';
import { BlockchainConfigService } from './blockchain-config.service';
import { InjectClassicModel } from '../../app-config/database.providers';
import { BlockchainAddressNonceModel } from '../../../models/blockchainAddressNonce';
import { MaxRetryAttemptsReachedException } from '../exception/max-retry-attempts-reached.exception';

@Injectable()
export class NonceService {
    constructor(
        @InjectLogger(NonceService.name)
        private readonly appLoggerService: AppLoggerService,
        private readonly blockchainClientService: ClientService,
        private readonly blockchainConfigService: BlockchainConfigService,
        @InjectClassicModel(classicModelsAliases.BlockchainAddressNonce)
        private readonly blockchainAddressNonceRepository: BlockchainAddressNonceModel
    ) {}

    async getNextNonce(address: Address): Promise<number> {
        const startTime = Date.now();
        const lowerAddress = address.toLowerCase() as Address;
        const nonceResolverType = this.blockchainConfigService.getNonceResolverType();
        this.appLoggerService.debug('NonceService.getNextNonce called', {
            address: lowerAddress,
            resolverType: nonceResolverType,
        });

        // If configured to use blockchain directly (for tests), skip database
        if (nonceResolverType !== 'database') {
            this.appLoggerService.debug('Using blockchain nonce resolver (bypassing database)', {
                address: lowerAddress,
            });
            const nonce = await this.getNonceFromBlockchain(lowerAddress);
            const duration = Date.now() - startTime;
            this.appLoggerService.info('NonceService.getNextNonce completed (blockchain mode)', {
                address: lowerAddress,
                nonce,
                duration,
            });
            return nonce;
        }

        // Database-first approach (for production)
        this.appLoggerService.debug('Using database nonce resolver with blockchain fallback', {
            address: lowerAddress,
        });
        const dbNonce = await this.tryGetNonceFromDb(lowerAddress);

        if (dbNonce !== null) {
            const duration = Date.now() - startTime;
            this.appLoggerService.info('NonceService.getNextNonce completed from DB', {
                address: lowerAddress,
                nonce: dbNonce,
                duration,
            });
            return dbNonce;
        }

        // If not in DB, get from blockchain
        const blockchainNonce = await this.getNonceFromBlockchain(lowerAddress);
        const duration = Date.now() - startTime;
        this.appLoggerService.info('NonceService.getNextNonce completed from blockchain fallback', {
            address: lowerAddress,
            nonce: blockchainNonce,
            duration,
        });
        return blockchainNonce;
    }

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

    async getNonceFromDb(senderAddress: Address): Promise<number | null> {
        const startTime = Date.now();
        this.appLoggerService.debug('NonceService.getNonceFromDb called', { address: senderAddress });

        const t = await this.blockchainAddressNonceRepository.sequelize.transaction({
            isolationLevel: Transaction.ISOLATION_LEVELS.SERIALIZABLE,
        });

        const lowerSenderAddress = senderAddress.toLowerCase();

        try {
            // SELECT FOR UPDATE - locks the row for other transactions
            await this.blockchainAddressNonceRepository.sequelize.query(
                'SELECT 1 FROM blockchain_address_nonces WHERE blockchain_address = :lowerSenderAddress AND blocked = false FOR UPDATE',
                {
                    replacements: { lowerSenderAddress },
                    transaction: t,
                }
            );
            // UPDATE and return new nonce
            const [results] = await this.blockchainAddressNonceRepository.sequelize.query(
                'UPDATE blockchain_address_nonces SET nonce = nonce + 1 WHERE blockchain_address = :lowerSenderAddress AND blocked = false RETURNING nonce',
                {
                    replacements: { lowerSenderAddress },
                    transaction: t,
                }
            );

            if (results && results.length > 0) {
                const nextNonce = Number((results[0] as any).nonce);
                await t.commit();

                const duration = Date.now() - startTime;
                this.appLoggerService.debug('NonceService.getNonceFromDb - incremented existing nonce', {
                    address: lowerSenderAddress,
                    nonce: nextNonce,
                    duration,
                });
                return nextNonce;
            }

            // No record found or address is blocked - create new record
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

            const duration = Date.now() - startTime;
            this.appLoggerService.debug('NonceService.getNonceFromDb - created new nonce record', {
                address: lowerSenderAddress,
                nonce: nextNonce,
                duration,
            });
            return nextNonce;
        } catch (error) {
            await t.rollback();
            const duration = Date.now() - startTime;
            const errorName = (error as any).name;
            const errorCode = (error as any).original?.code;
            this.appLoggerService.debug('NonceService.getNonceFromDb failed, transaction rolled back', {
                address: lowerSenderAddress,
                errorName,
                errorCode,
                duration,
            });
            throw error;
        }
    }

    async tryGetNonceFromDb(address: Address): Promise<number | null> {
        const startTime = Date.now();
        const lowerAddress = address.toLowerCase() as Address;
        this.appLoggerService.debug('NonceService.tryGetNonceFromDb called', { address: lowerAddress });

        for (let attempt = 0; attempt < 100; attempt++) {
            try {
                const nonce = await this.getNonceFromDb(lowerAddress);
                const duration = Date.now() - startTime;
                if (attempt > 0) {
                    this.appLoggerService.log('NonceService.tryGetNonceFromDb succeeded after retries', {
                        address: lowerAddress,
                        nonce,
                        attempts: attempt + 1,
                        duration,
                    });
                }
                return nonce;
            } catch (error) {
                const errorName = (error as any).name;
                const errorCode = (error as any).original?.code;

                // Retry on unique constraint errors and serialization failures (concurrent updates)
                const isRetryableError =
                    errorName === 'SequelizeUniqueConstraintError' ||
                    (errorName === 'SequelizeDatabaseError' && errorCode === '40001');

                if (!isRetryableError || attempt === 99) {
                    const duration = Date.now() - startTime;
                    this.appLoggerService.error('NonceService.tryGetNonceFromDb failed', {
                        address: lowerAddress,
                        errorName,
                        errorCode,
                        attempts: attempt + 1,
                        duration,
                        error,
                    });
                    throw error; // Stop retrying for non-retryable errors or max attempts reached
                }

                this.appLoggerService.debug('NonceService.tryGetNonceFromDb retrying', {
                    address: lowerAddress,
                    attempt: attempt + 1,
                    errorName,
                    errorCode,
                });
            }
        }
        throw new MaxRetryAttemptsReachedException('nonce generation', 100);
    }

    async getNonceFromBlockchain(senderAddress: Address): Promise<number> {
        const startTime = Date.now();
        const lowerAddress = senderAddress.toLowerCase() as Address;
        this.appLoggerService.log('NonceService.getNonceFromBlockchain called', { address: lowerAddress });

        const publicClient = this.blockchainClientService.getPublicClient();
        const blockchainNonce = await publicClient.getTransactionCount({ address: lowerAddress });
        const freshNonce = Number(blockchainNonce);

        const duration = Date.now() - startTime;
        this.appLoggerService.debug('NonceService.getNonceFromBlockchain completed', {
            address: lowerAddress,
            nonce: freshNonce,
            duration,
        });

        return freshNonce;
    }
}
