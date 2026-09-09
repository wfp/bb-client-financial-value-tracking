import type { Hash, TransactionReceipt } from 'viem';
import retry from "async-retry";

import { ClientService } from './client';
import { BlockchainConfigService } from './config';
import { RECEIPT_FETCH_RETRIES } from '../constants';
import { ReceiptNotAvailableException } from '../exception/receipt-not-available.exception';
import type { Logger } from '../logger';
import { RetryOptions } from '@/types';

/**
 * Consumer-supplied receipt resolution, for deferring receipt handling to consumer infrastructure.
 *
 * When supplied in the client options, receipt lookups are deferred to this strategy instead of the default chain polling.
 * See the [multi-worker documentation](docs/multi-worker.md).
 */
export interface ReceiptStrategy {
    /** Resolves the receipt for a transaction hash, or null if it cannot be found. */
    getTransactionReceipt(hash: Hash): Promise<TransactionReceipt | null>;
}

export interface ReceiptServiceConfig {
  clientService: ClientService;
  configService: BlockchainConfigService;
  strategy?: ReceiptStrategy;
  logger?: Logger;
}

export class ReceiptService {
  private readonly clientService: ClientService;
  private readonly configService: BlockchainConfigService;
  private readonly strategy?: ReceiptStrategy;
  private readonly logger?: Logger;

  constructor(config: ReceiptServiceConfig) {
    this.clientService = config.clientService;
    this.configService = config.configService;
    this.strategy = config.strategy;
    this.logger = config.logger;
  }

  async getTransactionReceipt(hash: Hash, options?: RetryOptions): Promise<TransactionReceipt | null> {
    this.logger?.debug?.("service.receipt.getTransactionReceipt::called", { hash, interval: options?.interval, retries: options?.retries });
    if (this.strategy) {
      this.logger?.log?.("service.receipt.getTransactionReceipt::fallback", { message: "Handing off getTransactionReceipt call to backend strategy", hash, interval: options?.interval, retries: options?.retries });
      return this.strategy.getTransactionReceipt(hash);
    }

    return this.getReceiptFromChain(hash, options);
  }

  async getReceiptFromChain(hash: Hash, options?: RetryOptions): Promise<TransactionReceipt | null> {
    const fetchInterval = options?.interval ?? this.configService.getReceiptFetchInterval();
    const maxRetries = options?.retries ?? RECEIPT_FETCH_RETRIES;

    try {
      return await retry(async (_, attempt) => {
        this.logger?.debug?.("service.receipt.getReceiptFromChain::attempt", { attempt, maxRetries });
        const publicClient = this.clientService.getPublicClient();
        const receipt = await publicClient.getTransactionReceipt({ hash });
        if (!receipt) throw new ReceiptNotAvailableException(`Receipt not available after ${maxRetries} attempts`, hash);

        this.logger?.debug?.("service.receipt.getReceiptFromChain::completed", { hash, attempt });
        return receipt;
      },
      {
        retries: maxRetries,
        factor: 1,
        minTimeout: fetchInterval,
        maxTimeout: fetchInterval,
        randomize: false,
        onRetry: (error, attempt) => this.logger?.warn?.("service.receipt.getReceiptFromChain::retry", { attempt, hash, error })
      });

    }
    catch (error) {
      this.logger?.warn?.("service.receipt.getReceiptFromChain::failed", { message: `Receipt not found after all retries for transaction "${hash}"`, error });
      return null;
    }
  }
}
