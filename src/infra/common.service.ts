import { Injectable } from '@nestjs/common';

import { BigNumber } from '../../../utils/bigNumber';
import { BlockchainConfigService } from './blockchain-config.service';
import { AppConfigService } from '../../app-config/app-config.service';
import { BlockchainAuthorizedSecretMissingException } from '../exception/blockchain-authorized-secret-missing.exception';

@Injectable()
export class CommonService {
    constructor(
        private readonly blockchainConfigService: BlockchainConfigService,
        private readonly appConfigService: AppConfigService
    ) {}

    getAuthorizedSecret(): string {
        const secret = this.blockchainConfigService.getContractAuthorizedSecret();
        if (!secret) {
            throw new BlockchainAuthorizedSecretMissingException();
        }
        return secret;
    }

    convertToBlockchainAmount(amount: BigNumber): bigint {
        const currency = this.appConfigService.getCurrencyConfig();
        const scale = new BigNumber(10).pow(currency.fractionDigits);
        return BigInt(amount.multipliedBy(scale).toFixed(0));
    }

    convertFromBlockchainAmount(amount: BigNumber): BigNumber {
        const currency = this.appConfigService.getCurrencyConfig();
        const scale = new BigNumber(10).pow(currency.fractionDigits);
        return amount.dividedBy(scale);
    }

    convertToBlockchainAmountAsNumber(amount: BigNumber): number {
        const currency = this.appConfigService.getCurrencyConfig();
        const scale = new BigNumber(10).pow(currency.fractionDigits);
        const scaledValue = amount.multipliedBy(scale);
        return Math.trunc(scaledValue.toNumber());
    }

    negatedBlockchainAmount(blockchainAmount: number): number {
        return new BigNumber(blockchainAmount).negated().toNumber();
    }

    convertTokensToBlockchainAmounts(tokens: { balance: BigNumber }[]): bigint[] {
        return tokens.map((token) => this.convertToBlockchainAmount(token.balance));
    }

    getCurrencyFractionDigits(): number {
        return this.appConfigService.getCurrencyConfig().fractionDigits;
    }
}
