import type { Address, Block, GetLogsParameters, Hash, Log, Transaction, TransactionReceipt } from "viem";
import retry from "async-retry"

import { ClientService, ConfigService, DefaultReceiptClient, ParityReceiptClient, ReceiptService, type NonceStrategy, type ReceiptStrategy } from "@/chain";
import { RetryOptions } from "@/types";

import { WRITE_READ_OPERATIONS_RETRY_COUNT, WRITE_READ_OPERATIONS_RETRY_DELAY } from "@/constants";

import { IReceiptClient } from "@/chain/client";
import { Logger } from "@/logger";

export interface NetworkConfig {
  clientService: ClientService,
  configService: ConfigService,
  receiptService: ReceiptService,
  logger?: Logger,
}

/**
 * client.network - chain-level reads, below the organisation.
 *
 * Blocks, transactions, receipts, logs, and peer count. All reads retry on failure and throw when retries are exhausted,
 * except getTransactionReceipt which returns null.
 */
export interface Network {
  /** Returns event logs matching a filter. */
  getEventLogs(params: GetLogsParameters, retryOptions?: RetryOptions): Promise<Log[]>;
  /** Returns the most recent block. */
  getLatestBlock(retryOptions?: RetryOptions): Promise<Block>;
  /** Returns a block by number. */
  getBlock(blockNumber: bigint, retryOptions?: RetryOptions): Promise<Block>;
  /** Returns a transaction by hash. The consumer reads whatever fields they need from it, for example nonce for audit or reconciliation. */
  getTransaction(hash: Hash, retryOptions?: RetryOptions): Promise<Transaction>;
  /**
   * Returns the number of transactions an address has sent, its next nonce.
   * A consumer with a custom {@link NonceStrategy} can use this to resolve a nonce on-chain, for example as a fallback when their store has no record for an address.
   */
  getTransactionCount(address: Address, retryOptions?: RetryOptions): Promise<number>;
  /**
   * Returns the receipt for a transaction hash, polling the chain until it is mined or the retries are exhausted, and returns null if it never resolves.
   * A consumer with a custom {@link ReceiptStrategy} can use this to resolve a receipt on-chain as a fallback.
   */
  getTransactionReceipt(hash: Hash, retryOptions?: RetryOptions): Promise<TransactionReceipt | null>;
  /** Returns all transaction receipts in a block, using the configured receipt method. */
  getBlockReceipts(blockNumber: bigint, retryOptions?: RetryOptions): Promise<TransactionReceipt[]>;
  /** Returns the node's peer count. */
  getPeerCount(): Promise<number>;
}

export class NetworkApi implements Network {
  private readonly receiptClient: IReceiptClient;
  private readonly clientService: ClientService;
  private readonly configService: ConfigService;
  private readonly receiptService: ReceiptService;
  private readonly logger?: Logger;

  constructor(config: NetworkConfig) {
    this.clientService = config.clientService;
    this.configService = config.configService;
    this.receiptService = config.receiptService;
    this.logger = config.logger;

    const method = this.configService.getBlockReceiptsMethod();
    if (method === "eth") this.receiptClient = new DefaultReceiptClient(() => this.clientService.getPublicClient(), this.logger);
    else this.receiptClient = new ParityReceiptClient(() => this.clientService.getPublicClient(), this.logger);
  }

  async getEventLogs(params: GetLogsParameters, retryOptions?: RetryOptions): Promise<Log[]> {
    const eventName: string = (params as any).event.name
    this.logger?.debug?.("api.network.getEventLogs::called", {
      address: params.address, eventName,
      fromBlock: params.fromBlock?.toString(), toBlock: params.toBlock?.toString(),
    });
    const startTime = Date.now();

    try {
      const result = await retry(async (_, attempt) => {
        this.logger?.debug?.("api.network.getEventLogs::attempt", { attempt, address: params.address, event: params.event });
        const publicClient = this.clientService.getPublicClient();
        const result = await publicClient.getLogs(params);
        return result;
      },
      {
        retries: retryOptions?.retries ?? WRITE_READ_OPERATIONS_RETRY_COUNT,
        minTimeout: retryOptions?.interval ?? WRITE_READ_OPERATIONS_RETRY_DELAY,
        maxTimeout: retryOptions?.interval ?? WRITE_READ_OPERATIONS_RETRY_DELAY,
        onRetry: (error, attempt) => {
          this.logger?.warn?.("api.network.getEventLogs::retry", { attempt, address: params.address, event: params.event, error });
        },
      });

      const duration = Date.now() - startTime;
      this.logger?.debug?.("api.network.getEventLogs::completed", { address: params.address, eventName, logsCount: result?.length || 0, duration });

      return result;
    } catch (error) {
      const duration = Date.now() - startTime;
      this.logger?.error?.("api.network.getEventLogs::failed", { address: params.address, eventName, duration, error });
      throw error;
    }
  }

  async getLatestBlock(retryOptions?: RetryOptions): Promise<Block> {
    this.logger?.debug?.("api.network.getLatestBlock::called");
    const startTime = Date.now();
    try {
      const block = await retry(async (_, attempt) => {
        this.logger?.debug?.("api.network.getLatestBlock::attempt", { attempt });
        const publicClient = this.clientService.getPublicClient();
        const block = await publicClient.getBlock({ blockTag: 'latest' });
        return block;
      },
      {
        retries: retryOptions?.retries ?? WRITE_READ_OPERATIONS_RETRY_COUNT,
        minTimeout: retryOptions?.interval ?? WRITE_READ_OPERATIONS_RETRY_DELAY,
        maxTimeout: retryOptions?.interval ?? WRITE_READ_OPERATIONS_RETRY_DELAY,
        onRetry: (error, attempt) => this.logger?.warn?.("api.network.getLatestBlock::retry", { attempt, error })
      });

      const duration = Date.now() - startTime;
      this.logger?.debug?.("api.network.getLatestBlock::completed", { blockNumber: block.number.toString(), duration });
      return block

    } catch (error) {
      const duration = Date.now() - startTime;
      this.logger?.error?.("api.network.getLatestBlock::failed", { duration, error });
      throw error;
    }
  }

  async getBlock(blockNumber: bigint, retryOptions?: RetryOptions): Promise<Block> {
    this.logger?.debug?.("api.network.getBlock::called", { blockNumber });
    const startTime = Date.now();
    try {
      const block = await retry(async (_, attempt) => {
        this.logger?.debug?.("api.network.getBlock::attempt", { attempt, blockNumber });
        const publicClient = this.clientService.getPublicClient();
        const block = await publicClient.getBlock({ blockNumber });
        return block;
      },
      {
        retries: retryOptions?.retries ?? WRITE_READ_OPERATIONS_RETRY_COUNT,
        minTimeout: retryOptions?.interval ?? WRITE_READ_OPERATIONS_RETRY_DELAY,
        maxTimeout: retryOptions?.interval ?? WRITE_READ_OPERATIONS_RETRY_DELAY,
        onRetry: (error, attempt) => this.logger?.warn?.("api.network.getBlock::retry", { attempt, blockNumber, error })
      });

      const duration = Date.now() - startTime;
      this.logger?.debug?.("api.network.getBlock::completed", { blockNumber: block.number?.toString(), duration });
      return block

    } catch (error) {
      const duration = Date.now() - startTime;
      this.logger?.error?.("api.network.getBlock::failed", { blockNumber, duration, error });
      throw error;
    }
  }

  async getTransaction(hash: Hash, retryOptions?: RetryOptions): Promise<Transaction> {
    this.logger?.debug?.("api.network.getTransaction::called", { hash });
    const startTime = Date.now();
    try {
      const transaction = await retry(async (_, attempt) => {
        this.logger?.debug?.("api.network.getTransaction::attempt", { attempt, hash });
        const publicClient = this.clientService.getPublicClient();
        const transaction = await publicClient.getTransaction({ hash });
        return transaction;
      },
      {
        retries: retryOptions?.retries ?? WRITE_READ_OPERATIONS_RETRY_COUNT,
        minTimeout: retryOptions?.interval ?? WRITE_READ_OPERATIONS_RETRY_DELAY,
        maxTimeout: retryOptions?.interval ?? WRITE_READ_OPERATIONS_RETRY_DELAY,
        onRetry: (error, attempt) => this.logger?.warn?.("api.network.getTransaction::retry", { attempt, hash, error })
      });

      const duration = Date.now() - startTime;
      this.logger?.debug?.("api.network.getTransaction::completed", { hash, nonce: transaction.nonce, duration });
      return transaction;

    } catch (error) {
      const duration = Date.now() - startTime;
      this.logger?.error?.("api.network.getTransaction::failed", { hash, duration, error });
      throw error;
    }
  }

  async getTransactionCount(address: Address, retryOptions?: RetryOptions): Promise<number> {
    this.logger?.debug?.("api.network.getTransactionCount::called", { address });
    const startTime = Date.now();
    try {
      const count = await retry(async (_, attempt) => {
        this.logger?.debug?.("api.network.getTransactionCount::attempt", { attempt, address });
        const publicClient = this.clientService.getPublicClient();
        const count = await publicClient.getTransactionCount({ address });
        return count;
      },
      {
        retries: retryOptions?.retries ?? WRITE_READ_OPERATIONS_RETRY_COUNT,
        minTimeout: retryOptions?.interval ?? WRITE_READ_OPERATIONS_RETRY_DELAY,
        maxTimeout: retryOptions?.interval ?? WRITE_READ_OPERATIONS_RETRY_DELAY,
        onRetry: (error, attempt) => this.logger?.warn?.("api.network.getTransactionCount::retry", { attempt, address, error })
      });

      const duration = Date.now() - startTime;
      this.logger?.debug?.("api.network.getTransactionCount::completed", { address, count, duration });
      return count;

    } catch (error) {
      const duration = Date.now() - startTime;
      this.logger?.error?.("api.network.getTransactionCount::failed", { address, duration, error });
      throw error;
    }
  }

  async getTransactionReceipt(hash: Hash, retryOptions?: RetryOptions): Promise<TransactionReceipt | null> {
    this.logger?.debug?.("api.network.getTransactionReceipt::called", { hash });
    const startTime = Date.now();
    const receipt = await this.receiptService.getReceiptFromChain(hash, retryOptions);
    const duration = Date.now() - startTime;
    this.logger?.debug?.("api.network.getTransactionReceipt::completed", { hash, found: receipt !== null, duration });
    return receipt;
  }

  async getBlockReceipts(blockNumber: bigint, retryOptions?: RetryOptions): Promise<TransactionReceipt[]> {
    this.logger?.debug?.("api.network.getBlockReceipts::called", { blockNumber });
    const startTime = Date.now();

    try {
      const receipts = await retry(
        async (_, attempt) => {
          this.logger?.debug?.("api.network.getBlockReceipts::attempt", { attempt, blockNumber });
          return await this.receiptClient.getBlockReceipts(blockNumber);
        },
        {
          retries: retryOptions?.retries ?? WRITE_READ_OPERATIONS_RETRY_COUNT,
          minTimeout: retryOptions?.interval ?? WRITE_READ_OPERATIONS_RETRY_DELAY,
          maxTimeout: retryOptions?.interval ?? WRITE_READ_OPERATIONS_RETRY_DELAY,
          onRetry: (error, attempt) => this.logger?.warn?.("api.network.getBlockReceipts::retry", { attempt, blockNumber, error })
        },
      );

      const duration = Date.now() - startTime;
      this.logger?.debug?.("api.network.getBlockReceipts::completed", { blockNumber, receiptsCount: receipts?.length || 0, duration });
      return receipts;
    } catch (error) {
      const duration = Date.now() - startTime;
      this.logger?.error?.("api.network.getBlockReceipts::failed", { blockNumber, duration, error });
      throw error;
    }
  }

  async getPeerCount(): Promise<number> {
    this.logger?.debug?.("api.network.getPeerCount::called");
    const client = this.clientService.getPublicClient();
    const peerCount = Number(await client.request({ method: "net_peerCount" }));
    this.logger?.debug?.("api.network.getPeerCount::completed", { peerCount });
    return Number(peerCount);
  }
}
