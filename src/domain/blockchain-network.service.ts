import { Injectable } from '@nestjs/common';

import { AppLoggerService } from '../../app-logger/app-logger.service';
import { InjectLogger } from '../../app-logger/app-logger.decorator';
import { OperationService } from '../infra/operation.service';

@Injectable()
export class BlockchainNetworkService {
    constructor(
        @InjectLogger(BlockchainNetworkService.name)
        private readonly appLoggerService: AppLoggerService,
        private readonly blockchainOperationService: OperationService
    ) {}

    async getPeerCount(): Promise<number> {
        this.appLoggerService.debug('BlockchainNetworkService.getPeerCount called');
        const peerCount = await this.blockchainOperationService.getPeerCount();
        this.appLoggerService.debug('BlockchainNetworkService.getPeerCount result', { peerCount });

        return peerCount;
    }
}
