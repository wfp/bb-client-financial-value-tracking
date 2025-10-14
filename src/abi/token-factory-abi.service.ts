import { Injectable } from '@nestjs/common';
import type { Address, Hash, Hex } from 'viem';

import { AppLoggerService } from '../../app-logger/app-logger.service';
import { OperationService } from '../infra/operation.service';
import { BlockchainConfigService } from '../infra/blockchain-config.service';
import { InjectLogger } from '../../app-logger/app-logger.decorator';
import { tokenFactoryAbi } from '../generated-abi';
import { ConfigurationMissingException } from '../exception/configuration-missing.exception';

@Injectable()
export class TokenFactoryAbiService {
    constructor(
        @InjectLogger(TokenFactoryAbiService.name)
        private readonly appLoggerService: AppLoggerService,
        private readonly blockchainOperationService: OperationService,
        private readonly blockchainConfigService: BlockchainConfigService
    ) {}

    private getTokenFactoryAddress(): Address {
        const address = this.blockchainConfigService.getTokenFactoryAddress();
        if (!address) {
            throw new ConfigurationMissingException('blockchain.tokenFactoryContractAddress');
        }
        return address as Address;
    }

    async newExpiringToken(params: {
        tokenId: Hex;
        name: string;
        symbol: string;
        decimals: number;
        organization: Address;
        validFrom: bigint;
        validUntil: bigint;
        byKey: string;
    }): Promise<Hash> {
        this.appLoggerService.debug('TokenFactoryAbi.newExpiringToken called', {
            tokenId: params.tokenId,
            symbol: params.symbol,
            organization: params.organization,
            validFrom: params.validFrom,
            validUntil: params.validUntil,
        });

        const key = params.byKey.startsWith('0x') ? params.byKey : (`0x${params.byKey}` as `0x${string}`);
        const hash = await this.blockchainOperationService.walletClientWriteContract(key, {
            abi: tokenFactoryAbi,
            address: this.getTokenFactoryAddress(),
            functionName: 'newExpiringToken',
            args: [
                params.tokenId,
                params.name,
                params.symbol,
                params.decimals,
                params.organization,
                params.validFrom,
                params.validUntil,
            ],
        });
        this.appLoggerService.debug('TokenFactoryAbi.newExpiringToken result', { hash });
        return hash;
    }
}
