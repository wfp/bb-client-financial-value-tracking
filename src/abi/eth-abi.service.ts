import { Injectable } from '@nestjs/common';

import { AppLoggerService } from '../../app-logger/app-logger.service';
import { InjectLogger } from '../../app-logger/app-logger.decorator';
import { ClientService } from '../infra/client.service';
import { BlockReceiptResult } from '../blockchain.types';

@Injectable()
export class EthAbiService {
    constructor(
        @InjectLogger(EthAbiService.name)
        private readonly appLoggerService: AppLoggerService,
        private readonly blockchainClientService: ClientService
    ) {}

    async getBlockReceipts(blockNumber: string): Promise<BlockReceiptResult[]> {
        this.appLoggerService.debug('EthAbi.getBlockReceipts called', { blockNumber });

        const publicClient = this.blockchainClientService.getPublicClient();

        try {
            const receipts = await publicClient.request({
                method: 'eth_getBlockReceipts',
                params: [blockNumber],
            });

            const result = receipts as BlockReceiptResult[];
            this.appLoggerService.debug('EthAbi.getBlockReceipts result (via eth_getBlockReceipts)', {
                receiptsCount: result?.length || 0,
            });
            return result;
        } catch (error: any) {
            // If eth_getBlockReceipts is not supported, fall back to fetching receipts individually
            this.appLoggerService.warn(
                'eth_getBlockReceipts not supported, falling back to individual receipt fetching',
                {
                    error: error?.message,
                    code: error?.code,
                    blockNumber,
                }
            );

            return this.getBlockReceiptsFallback(blockNumber);
        }
    }

    private async getBlockReceiptsFallback(blockNumber: string): Promise<BlockReceiptResult[]> {
        this.appLoggerService.debug('EthAbi.getBlockReceiptsFallback called', { blockNumber });

        const publicClient = this.blockchainClientService.getPublicClient();

        // Get the block with full transaction data
        const block =
            blockNumber === 'latest'
                ? await publicClient.getBlock({
                      blockTag: 'latest',
                      includeTransactions: true,
                  })
                : await publicClient.getBlock({
                      blockNumber: BigInt(blockNumber),
                      includeTransactions: true,
                  });

        if (!block.transactions || block.transactions.length === 0) {
            this.appLoggerService.debug('EthAbi.getBlockReceiptsFallback: no transactions in block', {
                blockNumber,
            });
            return [];
        }

        // Fetch receipts for all transactions in parallel
        const receiptPromises = block.transactions.map(async (tx: any) => {
            const txHash = typeof tx === 'string' ? tx : tx.hash;
            return publicClient.getTransactionReceipt({ hash: txHash });
        });

        const receipts = await Promise.all(receiptPromises);

        // Convert viem receipt format to BlockReceiptResult format
        const result: BlockReceiptResult[] = receipts.map((receipt) => ({
            logs: receipt.logs.map((log: any) => ({
                address: log.address,
                topics: log.topics || [],
                data: log.data,
                blockNumber: log.blockNumber.toString(),
                transactionHash: log.transactionHash,
                transactionIndex: log.transactionIndex,
                blockHash: log.blockHash,
                logIndex: log.logIndex,
                removed: log.removed || false,
            })),
            transactionHash: receipt.transactionHash,
            status: receipt.status === 'success' ? '0x1' : '0x0',
            transactionIndex: receipt.transactionIndex,
            blockNumber: receipt.blockNumber.toString(),
            blockHash: receipt.blockHash,
            from: receipt.from,
            cumulativeGasUsed: receipt.cumulativeGasUsed.toString(),
            gasUsed: receipt.gasUsed.toString(),
            contractAddress: receipt.contractAddress || undefined,
        }));

        this.appLoggerService.debug('EthAbi.getBlockReceiptsFallback result', {
            receiptsCount: result.length,
        });

        return result;
    }
}
