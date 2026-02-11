import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { ConfigurationMissingException } from '../exception/configuration-missing.exception';
import { InvalidConfigurationException } from '../exception/invalid-configuration.exception';
import { DEFAULT_GAS_ESTIMATION_MULTIPLIER } from '../blockchain.const';

@Injectable()
export class BlockchainConfigService {
    constructor(private readonly configService: ConfigService) {}

    private getRequired<T>(key: string): T {
        const value = this.configService.get<T>(key);
        if (value === undefined || value === null) {
            throw new ConfigurationMissingException(key);
        }
        return value;
    }

    getCryptoKey(): string {
        return this.getRequired<string>('cryptoKey');
    }

    getCryptoIv(): string {
        return this.getRequired<string>('cryptoIV');
    }

    getParityUrl(): string {
        return this.getRequired<string>('blockchain.parityUrl');
    }

    getArchiveNodeUrl(): string {
        return this.configService.get<string>('blockchain.archiveNodeUrl');
    }

    getChainId(): number | undefined {
        return Number(this.configService.get<string>('blockchain.chainId'));
    }

    getContractAuthorizedAddress(): string | undefined {
        return this.configService.get<string>('blockchain.contractAuthorizedAddress');
    }

    getContractAuthorizedSecret(): string | undefined {
        return this.configService.get<string>('blockchain.contractAuthorizedSecret');
    }

    getContractAddress(): string | undefined {
        return this.configService.get<string>('blockchain.contractAddress');
    }

    getWalletFactoryAddress(): string | undefined {
        return this.configService.get<string>('blockchain.walletFactoryContractAddress');
    }

    getTokenFactoryAddress(): string | undefined {
        return this.configService.get<string>('blockchain.tokenFactoryContractAddress');
    }

    getCategoryToTokenIdMapping(): Record<string, string> {
        const configValue = this.configService.get<string>('blockchain.categoryToTokenId');
        if (!configValue) {
            throw new ConfigurationMissingException('blockchain.categoryToTokenId');
        }

        try {
            return JSON.parse(configValue);
        } catch (error) {
            throw new InvalidConfigurationException('blockchain.categoryToTokenId', error.message);
        }
    }

    getReceiptFetcherMode(): 'blockchain' | 'database' {
        const mode = this.configService.get<string>('blockchain.receiptFetcher');
        if (mode === 'database' || mode === 'databaseRetry') {
            return 'database';
        }
        return 'blockchain';
    }

    getNonceResolverType(): 'blockchain' | 'database' {
        const type = this.configService.get<string>('blockchain.nonceResolver');
        if (type === 'database') {
            return 'database';
        }
        return 'blockchain';
    }

    shouldAutoFundAccounts(): boolean {
        return this.configService.get<string>('blockchain.autoFundAccounts') === 'true';
    }

    getBlockReceiptsMethod(): 'eth' | 'parity' {
        const method = this.configService.get<'eth' | 'parity'>('blockchain.getBlockReceiptsMethod');
        return method || 'parity'; // Default to 'parity' for backward compatibility
    }

    getReceiptFetchInterval(): number {
        const interval = this.configService.get<string>('blockchain.receiptFetchInterval');
        return interval ? Number(interval) : 2500; // Default to 2500ms (2.5 seconds)
    }

    getClientType(): 'besu' | 'parity' {
        const clientType = this.configService.get<'besu' | 'parity'>('blockchain.clientType');
        return clientType || 'parity'; // Default to 'parity' for backward compatibility
    }

    retryOnSpecificErrors(): boolean {
        const value = this.configService.get<string>('blockchain.retryOnSpecificErrors');
        return value === 'true'; // Default to false for backward compatibility (retry on all errors)
    }

    shouldQueueFailedAuthorizations(): boolean {
        const value = this.configService.get<string>('blockchain.queueFailedAuthorizations');
        return value === 'true';
    }

    getGasEstimationMultiplier(): number {
        const value = this.configService.get<string>('blockchain.gasEstimationMultiplier');
        if (value) {
            const multiplier = Number(value);
            if (!isNaN(multiplier) && multiplier > 0) {
                return multiplier;
            }
        }
        return DEFAULT_GAS_ESTIMATION_MULTIPLIER;
    }
}
