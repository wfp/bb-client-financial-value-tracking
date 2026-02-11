import { Injectable } from '@nestjs/common';
import type { Address } from 'viem';
import * as retry from 'async-retry';
import { Mutex } from 'async-mutex';

import { classicModelsAliases } from '../../../models';
import { ClientService } from './client.service';
import { AppLoggerService } from '../../app-logger/app-logger.service';
import { InjectLogger } from '../../app-logger/app-logger.decorator';
import { BlockchainConfigService } from './blockchain-config.service';
import { InjectClassicModel } from '../../app-config/database.providers';
import { BlockchainAddressNonceModel } from '../../../models/blockchainAddressNonce';
import { MaxRetryAttemptsReachedException } from '../exception/max-retry-attempts-reached.exception';
import { SNSTopicFinder } from '../../../aws/sns';
import { AppConfigService } from '../../app-config/app-config.service';

@Injectable()
export class NonceService {
    private readonly nonceMutexes = new Map<string, Mutex>();
    private readonly snsTopicFinder: SNSTopicFinder = new SNSTopicFinder();

    constructor(
        @InjectLogger(NonceService.name)
        private readonly appLoggerService: AppLoggerService,
        private readonly blockchainClientService: ClientService,
        private readonly blockchainConfigService: BlockchainConfigService,
        @InjectClassicModel(classicModelsAliases.BlockchainAddressNonce)
        private readonly blockchainAddressNonceRepository: BlockchainAddressNonceModel,
        private readonly appConfigService: AppConfigService
    ) {}

    async getNextNonce(address: Address): Promise<number> {
        const normalizedAddress = address.toLowerCase() as Address;

        return this.runWithNonceMutex(normalizedAddress, async () => {
            const startTime = Date.now();
            const nonceResolverType = this.blockchainConfigService.getNonceResolverType();
            this.appLoggerService.debug('NonceService.getNextNonce called', {
                address: normalizedAddress,
                resolverType: nonceResolverType,
            });

            // If configured to use blockchain directly (for tests), skip database
            if (nonceResolverType !== 'database') {
                this.appLoggerService.debug('Using blockchain nonce resolver (bypassing database)', {
                    address: normalizedAddress,
                });
                const nonce = await this.getNonceFromBlockchain(normalizedAddress);
                const duration = Date.now() - startTime;
                this.appLoggerService.info('NonceService.getNextNonce completed (blockchain mode)', {
                    address: normalizedAddress,
                    nonce,
                    duration,
                });
                return nonce;
            }

            // Database-first approach (for production)
            this.appLoggerService.debug('Using database nonce resolver with blockchain fallback', {
                address: normalizedAddress,
            });
            const dbNonce = await this.tryGetNonceFromDb(normalizedAddress);

            if (dbNonce !== null) {
                const duration = Date.now() - startTime;
                this.appLoggerService.info('NonceService.getNextNonce completed from DB', {
                    address: normalizedAddress,
                    nonce: dbNonce,
                    duration,
                });
                return dbNonce;
            }

            // If not in DB, get from blockchain
            const blockchainNonce = await this.getNonceFromBlockchain(normalizedAddress);
            const duration = Date.now() - startTime;
            this.appLoggerService.info('NonceService.getNextNonce completed from blockchain fallback', {
                address: normalizedAddress,
                nonce: blockchainNonce,
                duration,
            });
            return blockchainNonce;
        });
    }

    private async runWithNonceMutex<T>(address: Address, task: () => Promise<T>): Promise<T> {
        const key = address as string;
        const mutex = this.getOrCreateMutex(key);

        try {
            return await mutex.runExclusive(task);
        } finally {
            if (!mutex.isLocked()) {
                this.nonceMutexes.delete(key);
            }
        }
    }

    private getOrCreateMutex(address: string): Mutex {
        let mutex = this.nonceMutexes.get(address);
        if (!mutex) {
            mutex = new Mutex();
            this.nonceMutexes.set(address, mutex);
        }
        return mutex;
    }

    async isAddressBlocked(address: Address): Promise<boolean> {
        const lowerAddress = address.toLowerCase() as Address;

        const blockedRecord = await this.blockchainAddressNonceRepository.findOne({
            where: { blockchainAddress: lowerAddress, blocked: true },
        });

        return blockedRecord !== null;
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

            await this.sendNonceBlockedNotification(lowerSenderAddress, reason);
        } else {
            this.appLoggerService.debug('No nonce record found to block', { address: lowerSenderAddress });
        }
    }

    async deleteDBNonceRecord(address: Address): Promise<void> {
        const lowerAddress = address.toLowerCase() as Address;

        this.appLoggerService.warn('NonceService.deleteDBNonceRecord called', {
            address: lowerAddress,
        });

        const deletedCount = await this.blockchainAddressNonceRepository.destroy({
            where: { blockchainAddress: lowerAddress },
        });

        if (deletedCount > 0) {
            this.appLoggerService.log('Deleted nonce record from database', {
                address: lowerAddress,
                deletedCount,
            });

            await this.sendNonceDeletedNotification(lowerAddress);
        } else {
            this.appLoggerService.debug('No nonce record found to delete', { address: lowerAddress });
        }
    }

    private async sendNonceBlockedNotification(address: string, reason: string): Promise<void> {
        try {
            const environment = this.appConfigService.getEnvironment();
            const timestamp = new Date().toISOString();

            const message = [
                'CRITICAL: Blockchain address nonce generation has been blocked',
                '',
                `Environment: ${environment}`,
                `Address: ${address}`,
                `Timestamp: ${timestamp}`,
                `Reason: ${reason}`,
                '',
                'Impact:',
                '- All blockchain transactions for this address are now blocked',
                '- This prevents cascading nonce desynchronization failures',
                '',
                'Recovery Action Required:',
                '1. Investigate the root cause of transaction failures',
                '2. Verify blockchain network connectivity and status',
                '3. Check if the address has sufficient funds for gas',
                '4. Once resolved, manually unblock the address by running:',
                `   DELETE FROM blockchain_address_nonces WHERE blockchain_address = '${address}' AND blocked = true;`,
                '',
                'The system will automatically fetch the current nonce from the blockchain on the next transaction attempt.',
            ].join('\n');

            const snsTopic = await this.nonceBlockedAlertTopic();
            await snsTopic.publish(message);

            this.appLoggerService.log('Nonce blocked notification sent successfully', {
                address,
                environment,
            });
        } catch (error) {
            this.appLoggerService.error('Failed to send nonce blocked notification', {
                address,
                error: error instanceof Error ? error.message : String(error),
            });
        }
    }

    private async nonceBlockedAlertTopic() {
        return await this.snsTopicFinder.find(
            { env: this.appConfigService.getEnvironment() },
            'nonce-blocked',
            this.appLoggerService.getClassicLogger()
        );
    }

    private async sendNonceDeletedNotification(address: string): Promise<void> {
        try {
            const environment = this.appConfigService.getEnvironment();
            const timestamp = new Date().toISOString();

            const message = [
                'WARNING: Blockchain address nonce database record has been deleted',
                '',
                `Environment: ${environment}`,
                `Address: ${address}`,
                `Timestamp: ${timestamp}`,
                '',
                'Reason:',
                '- Database nonce management exhausted all retry attempts',
                '',
                'Impact:',
                '- The nonce record has been removed from the database',
                '- Next transaction will fetch nonce directly from the blockchain',
                '- This is a recovery mechanism to resolve nonce desynchronization',
                '',
                'Recovery Action:',
                '1. Monitor the next transaction attempt for this address',
                '2. Verify blockchain network connectivity and status',
                '3. Check database health and connection pool status',
                '',
                'The system will automatically fetch the current nonce from the blockchain on the next transaction attempt.',
            ].join('\n');

            const snsTopic = await this.nonceDeletedAlertTopic();
            await snsTopic.publish(message);

            this.appLoggerService.log('Nonce deleted notification sent successfully', {
                address,
                environment,
            });
        } catch (error) {
            this.appLoggerService.error('Failed to send nonce deleted notification', {
                address,
                error: error instanceof Error ? error.message : String(error),
            });
        }
    }

    private async nonceDeletedAlertTopic() {
        return await this.snsTopicFinder.find(
            { env: this.appConfigService.getEnvironment() },
            'nonce-deleted',
            this.appLoggerService.getClassicLogger()
        );
    }

    async getNonceFromDb(senderAddress: Address): Promise<number | null> {
        const startTime = Date.now();
        this.appLoggerService.debug('NonceService.getNonceFromDb called', { address: senderAddress });

        const lowerSenderAddress = senderAddress.toLowerCase();

        try {
            // UPDATE and return new nonce
            const [results] = await this.blockchainAddressNonceRepository.sequelize.query(
                'UPDATE blockchain_address_nonces SET nonce = nonce + 1 WHERE blockchain_address = :lowerSenderAddress AND blocked = false RETURNING nonce',
                {
                    replacements: { lowerSenderAddress },
                }
            );

            if (results && results.length > 0) {
                const nextNonce = Number((results[0] as any).nonce);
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
            await this.blockchainAddressNonceRepository.create({
                blockchainAddress: lowerSenderAddress,
                nonce: nextNonce,
                blocked: false,
            });

            const duration = Date.now() - startTime;
            this.appLoggerService.debug('NonceService.getNonceFromDb - created new nonce record', {
                address: lowerSenderAddress,
                nonce: nextNonce,
                duration,
            });
            return nextNonce;
        } catch (error) {
            const duration = Date.now() - startTime;
            const errorName = (error as any).name;
            const errorCode = (error as any).original?.code;
            this.appLoggerService.debug('NonceService.getNonceFromDb failed', {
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

        return retry(
            async (bail, attemptNumber) => {
                try {
                    const nonce = await this.getNonceFromDb(lowerAddress);
                    const duration = Date.now() - startTime;
                    if (attemptNumber > 1) {
                        this.appLoggerService.log('NonceService.tryGetNonceFromDb succeeded after retries', {
                            address: lowerAddress,
                            nonce,
                            attempts: attemptNumber,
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

                    if (!isRetryableError) {
                        const duration = Date.now() - startTime;
                        this.appLoggerService.error('NonceService.tryGetNonceFromDb failed - non-retryable error', {
                            address: lowerAddress,
                            errorName,
                            errorCode,
                            attempts: attemptNumber,
                            duration,
                            error,
                        });
                        bail(error); // Stop retrying for non-retryable errors
                        return null as never; // TypeScript requires return, but bail throws
                    }

                    this.appLoggerService.debug('NonceService.tryGetNonceFromDb retrying', {
                        address: lowerAddress,
                        attempt: attemptNumber,
                        errorName,
                        errorCode,
                    });

                    throw error; // Throw to trigger retry
                }
            },
            {
                retries: 99,
                factor: 1.2,
                minTimeout: 10,
                maxTimeout: 100,
                randomize: true,
                onRetry: (error, attemptNumber) => {
                    const duration = Date.now() - startTime;
                    this.appLoggerService.debug('NonceService.tryGetNonceFromDb retry triggered', {
                        address: lowerAddress,
                        attempt: attemptNumber,
                        duration,
                    });
                },
            }
        ).catch((error) => {
            const duration = Date.now() - startTime;
            const errorName = (error as any).name;
            const errorCode = (error as any).original?.code;

            // Check if this was a retryable error that exhausted retries
            const isRetryableError =
                errorName === 'SequelizeUniqueConstraintError' ||
                (errorName === 'SequelizeDatabaseError' && errorCode === '40001');

            if (isRetryableError) {
                // Exhausted all retries on retryable error
                this.appLoggerService.error('NonceService.tryGetNonceFromDb exhausted all retries', {
                    address: lowerAddress,
                    duration,
                    error,
                });
                throw new MaxRetryAttemptsReachedException('nonce generation', 100);
            } else {
                // Non-retryable error bailed early - re-throw original error
                throw error;
            }
        });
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
