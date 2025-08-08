import { Injectable } from '@nestjs/common';

import { AppConfigService } from '../app-config/app-config.service';
import { AppLoggerService } from '../app-logger/app-logger.service';
import BuildingBlocksApi from '../../blockchain/blockchain_api/buildingBlocksApi';
import { archiveNodeWeb3Instance, BlockchainConfig } from '../../blockchain/blockchain_api/api';
import { InjectLogger } from '../app-logger/app-logger.decorator';
import ExpiringTokenApi from '../../blockchain/blockchain_api/expiringTokenApi';

@Injectable()
export class BlockchainArchiveService {
    constructor(
        @InjectLogger(BlockchainArchiveService.name)
        private readonly loggerService: AppLoggerService,
        private readonly configService: AppConfigService
    ) {}

    public getBlockchainApi(categories: Array<string>, blockNumber: string): BuildingBlocksApi {
        return new BuildingBlocksApi(
            new BlockchainConfig(this.configService.getBlockchainFacadeConfig().blockchain),
            this.loggerService.getClassicLogger(),
            categories,
            this.configService.getCurrencyConfig(),
            blockNumber
        );
    }
    public getExpiringTokenApi(tokenAddress: string, categories: Array<string>, blockNumber: string): ExpiringTokenApi {
        return new ExpiringTokenApi(
            new BlockchainConfig(this.configService.getBlockchainFacadeConfig().blockchain),
            tokenAddress,
            this.loggerService.getClassicLogger(),
            this.configService.getAllCategories(),
            this.configService.getCurrencyConfig(),
            blockNumber
        );
    }

    public getLastBlock() {
        return archiveNodeWeb3Instance(
            this.configService.getBlockchain(),
            this.loggerService.getClassicLogger()
        ).eth.getBlock('latest');
    }
}
