import { Injectable, Inject } from '@nestjs/common';
import { AppConfigService } from '../app-config/app-config.service';
import { AppLoggerService } from '../app-logger/app-logger.service';
import BuildingBlocksApi from '../../blockchain/blockchain_api/buildingBlocksApi';
import { BlockchainConfig } from '../../blockchain/blockchain_api/api';
import { BuildingBlocksV2Facade } from '../../blockchain/blockchain_api/facades/BuildingBlocksV2Facade';
import { LEGACY_MODELS } from '../app-config/constants';
import Models from '../../models';
import BeneficiaryProxyApi from '../../blockchain/blockchain_api/beneficiaryProxyApi';
import { BeneficiaryProxyFacade } from '../../blockchain/blockchain_api/facades/BeneficiaryProxyFacade';
import { Beneficiary } from '../../models/beneficiary.entity';
import { InjectLogger } from '../app-logger/app-logger.decorator';

@Injectable()
export class BlockchainService {
    constructor(
        @InjectLogger(BlockchainService.name)
        private readonly loggerService: AppLoggerService,
        private readonly configService: AppConfigService,
        @Inject(LEGACY_MODELS)
        private readonly models: Models
    ) {}

    public getBlockchainApiForAllCategories(): BuildingBlocksApi {
        return new BuildingBlocksApi(
            new BlockchainConfig(this.configService.getBlockchainFacadeConfig().blockchain),
            this.loggerService.getClassicLogger(),
            this.configService.getAllCategories(),
            this.configService.getCurrencyConfig()
        );
    }

    public getV2FacadeForAllCategories(): BuildingBlocksV2Facade {
        return new BuildingBlocksV2Facade(
            this.getBlockchainApiForAllCategories(),
            this.configService.getBlockchainFacadeConfig(),
            this.models,
            null,
            this.loggerService.getClassicLogger()
        );
    }

    public getBeneficiaryProxyApiForAllCategories(beneficiary: Beneficiary) {
        return new BeneficiaryProxyApi(
            new BlockchainConfig(this.configService.getBlockchainFacadeConfig().blockchain),
            beneficiary,
            this.loggerService.getClassicLogger(),
            this.configService.getAllCategories(),
            this.configService.getCurrencyConfig()
        );
    }

    public getBeneficiaryProxyFacadeForAllCategories(beneficiary: Beneficiary) {
        const beneficiaryProxyApi = this.getBeneficiaryProxyApiForAllCategories(beneficiary);

        return new BeneficiaryProxyFacade(
            beneficiaryProxyApi,
            beneficiary,
            this.configService.getBlockchainFacadeConfig(),
            this.models,
            null,
            this.loggerService.getClassicLogger()
        );
    }
}
