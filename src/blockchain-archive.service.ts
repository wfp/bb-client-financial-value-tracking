import { Injectable, Inject } from '@nestjs/common';
import { AppConfigService } from '../app-config/app-config.service';
import { AppLoggerService } from '../app-logger/app-logger.service';
import BuildingBlocksApi from '../../blockchain/blockchain_api/buildingBlocksApi';
import { BlockchainConfig } from '../../blockchain/blockchain_api/api';
import { BuildingBlocksV2Facade } from '../../blockchain/blockchain_api/facades/BuildingBlocksV2Facade';
import { LEGACY_MODELS } from '../app-config/constants';
import Models from '../../models';
import WalletProxyApi from '../../blockchain/blockchain_api/walletProxyApi';
import { BeneficiaryProxyFacade } from '../../blockchain/blockchain_api/facades/BeneficiaryProxyFacade';
import { Beneficiary } from '../../models/beneficiary.entity';
import { InjectLogger } from '../app-logger/app-logger.decorator';
import ExpiringTokenApi from '../../blockchain/blockchain_api/expiringTokenApi';

@Injectable()
export class BlockchainService {
    constructor(
        @InjectLogger(BlockchainService.name)
        private readonly loggerService: AppLoggerService,
        private readonly configService: AppConfigService,
        @Inject(LEGACY_MODELS)
        private readonly models: Models
    ) {}

    public getBlockchainApi(categories = this.configService.getAllCategories()): BuildingBlocksApi {
        return new BuildingBlocksApi(
            new BlockchainConfig(this.configService.getBlockchainFacadeConfig().blockchain),
            this.loggerService.getClassicLogger(),
            categories,
            this.configService.getCurrencyConfig()
        );
    }

    public getArchiveBlockchainApi(categories: Array<string>, blockNumber: string): BuildingBlocksApi {
        return new BuildingBlocksApi(
            new BlockchainConfig(this.configService.getBlockchainFacadeConfig().blockchain),
            this.loggerService.getClassicLogger(),
            categories,
            this.configService.getCurrencyConfig(),
            blockNumber
        );
    }

    public getV2Facade(categories = this.configService.getAllCategories()): BuildingBlocksV2Facade {
        return new BuildingBlocksV2Facade(
            this.getBlockchainApi(categories),
            this.configService.getBlockchainFacadeConfig(),
            this.models,
            null,
            this.loggerService.getClassicLogger()
        );
    }

    public getBeneficiaryProxyApi(beneficiary: Beneficiary, categories = this.configService.getAllCategories()) {
        return new WalletProxyApi(
            new BlockchainConfig(this.configService.getBlockchainFacadeConfig().blockchain),
            beneficiary,
            this.loggerService.getClassicLogger(),
            categories,
            this.configService.getCurrencyConfig()
        );
    }

    public getBeneficiaryProxyFacade(beneficiary: Beneficiary, categories = this.configService.getAllCategories()) {
        const beneficiaryProxyApi = this.getBeneficiaryProxyApi(beneficiary, categories);

        return new BeneficiaryProxyFacade(
            beneficiaryProxyApi,
            beneficiary,
            this.configService.getBlockchainFacadeConfig(),
            this.models,
            null,
            this.loggerService.getClassicLogger()
        );
    }

    public getArchiveExpiringTokenApi(
        tokenAddress: string,
        categories: Array<string>,
        blockNumber: string
    ): ExpiringTokenApi {
        return new ExpiringTokenApi(
            new BlockchainConfig(this.configService.getBlockchainFacadeConfig().blockchain),
            tokenAddress,
            this.loggerService.getClassicLogger(),
            this.configService.getAllCategories(),
            this.configService.getCurrencyConfig(),
            blockNumber
        );
    }
}
