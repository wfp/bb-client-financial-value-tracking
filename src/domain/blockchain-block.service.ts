import { Injectable } from '@nestjs/common';
import type { Block } from 'viem';
import * as moment from 'moment';

import { AppLoggerService } from '../../app-logger/app-logger.service';
import { InjectLogger } from '../../app-logger/app-logger.decorator';
import { OperationService } from '../infra/operation.service';
import { BlockReceiptResult } from '../blockchain.types';

@Injectable()
export class BlockchainBlockService {
    constructor(
        @InjectLogger(BlockchainBlockService.name)
        private readonly appLoggerService: AppLoggerService,
        private readonly blockchainOperationService: OperationService
    ) {}

    async getLatest(): Promise<Block> {
        this.appLoggerService.debug('BlockchainBlockService.getLatest called');
        const block = await this.blockchainOperationService.getLatestBlock();
        this.appLoggerService.debug('BlockchainBlockService.getLatest result', {
            blockNumber: block.number,
            timestamp: block.timestamp,
        });

        return block;
    }

    async getBlockReceipts(blockNumber: string): Promise<BlockReceiptResult[]> {
        this.appLoggerService.debug('BlockchainBlockService.getBlockReceipts called', { blockNumber });
        const receipts = await this.blockchainOperationService.getBlockReceipts(blockNumber);
        this.appLoggerService.debug('BlockchainBlockService.getBlockReceipts result', {
            receiptsCount: receipts.length,
        });

        return receipts;
    }

    public getBlockTimestamp(lastBlock: Block): string {
        return moment.unix(Number(lastBlock.timestamp)).utc().toISOString();
    }
}
