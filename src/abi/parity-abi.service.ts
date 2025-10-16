import { Injectable } from '@nestjs/common';

import { AppLoggerService } from '../../app-logger/app-logger.service';
import { InjectLogger } from '../../app-logger/app-logger.decorator';
import { ClientService } from '../infra/client.service';
import { BlockReceiptResult } from '../blockchain.types';

@Injectable()
export class ParityAbiService {
    constructor(
        @InjectLogger(ParityAbiService.name)
        private readonly appLoggerService: AppLoggerService,
        private readonly blockchainClientService: ClientService
    ) {}

    async getBlockReceipts(blockNumber: string): Promise<BlockReceiptResult[]> {
        this.appLoggerService.debug('ParityAbi.getBlockReceipts called', { blockNumber });

        const publicClient = this.blockchainClientService.getPublicClient();
        const receipts = await publicClient.request({
            method: 'parity_getBlockReceipts',
            params: [blockNumber],
        });

        const result = receipts as BlockReceiptResult[];
        this.appLoggerService.debug('ParityAbi.getBlockReceipts result', { receiptsCount: result?.length || 0 });
        return result;
    }
}
