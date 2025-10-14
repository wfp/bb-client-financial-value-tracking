import { Injectable } from '@nestjs/common';
import type { Hash } from 'viem';
import * as retry from 'async-retry';

import { AppLoggerService } from '../../app-logger/app-logger.service';
import { InjectLogger } from '../../app-logger/app-logger.decorator';
import { ClientService } from './client.service';
import { WRITE_READ_OPERATIONS_RETRY_COUNT, WRITE_READ_OPERATIONS_RETRY_DELAY } from '../blockchain.const';

@Injectable()
export class UsedNonceService {
    constructor(
        @InjectLogger(UsedNonceService.name)
        private readonly appLoggerService: AppLoggerService,
        private readonly blockchainClientService: ClientService
    ) {}

    async getUsedNonceFromHash(hash: Hash, interval?: number, retries?: number): Promise<number | null> {
        try {
            this.appLoggerService.debug('UsedNonceService.getUsedNonceFromHash called', { hash });

            const retryInterval = interval ?? WRITE_READ_OPERATIONS_RETRY_DELAY;
            const retryCount = retries ?? WRITE_READ_OPERATIONS_RETRY_COUNT;

            const nonce = await retry(
                async (bail, attempt) => {
                    if (attempt > 1) {
                        this.appLoggerService.debug(`Retrying getUsedNonceFromHash, attempt ${attempt}`, { hash });
                    }

                    const publicClient = this.blockchainClientService.getPublicClient();
                    const transaction = await publicClient.getTransaction({ hash });

                    if (transaction.nonce !== undefined) {
                        return Number(transaction.nonce);
                    }

                    this.appLoggerService.warn('UsedNonceService.getUsedNonceFromHash - nonce undefined', { hash });
                    return null;
                },
                {
                    retries: retryCount,
                    minTimeout: retryInterval,
                    maxTimeout: retryInterval,
                    onRetry: (error, attempt) => {
                        this.appLoggerService.warn(`getUsedNonceFromHash retry attempt ${attempt}`, { hash, error });
                    },
                }
            );

            this.appLoggerService.debug('UsedNonceService.getUsedNonceFromHash result', { hash, nonce });
            return nonce;
        } catch (error) {
            this.appLoggerService.error('UsedNonceService.getUsedNonceFromHash failed', {
                hash,
                error,
            });
            return null;
        }
    }
}
