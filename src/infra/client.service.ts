import { Injectable } from '@nestjs/common';
import { createPublicClient, createWalletClient, defineChain, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

import { AppLoggerService } from '../../app-logger/app-logger.service';
import { BlockchainConfigService } from './blockchain-config.service';
import { InjectLogger } from '../../app-logger/app-logger.decorator';
import { InvalidPrivateKeyFormatException } from '../exception/invalid-private-key-format.exception';

@Injectable()
export class ClientService {
    // Cache optional: keep exact instantiated type from factory via inference
    private publicClient?: ReturnType<ClientService['makePublicClient']>;

    constructor(
        @InjectLogger(ClientService.name)
        private readonly appLoggerService: AppLoggerService,
        private readonly blockchainConfigService: BlockchainConfigService
    ) {}

    makeRuntimeChain(rpcUrl: string) {
        const chainId = this.blockchainConfigService.getChainId() || 1;
        const chain = defineChain({
            id: chainId,
            name: `chain-${chainId}`,
            network: `chain-${chainId}`,
            nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
            rpcUrls: { default: { http: [rpcUrl] }, public: { http: [rpcUrl] } },
        });
        return { chain, rpcUrl, chainId };
    }

    makePublicClient() {
        const rpcUrl = this.blockchainConfigService.getParityUrl();
        const { chain, chainId } = this.makeRuntimeChain(rpcUrl);
        this.appLoggerService.debug(`Creating PublicClient with chain id ${chainId}`, { chainId, rpcUrl });
        return createPublicClient({
            chain,
            transport: http(rpcUrl),
        });
    }

    makeArchiveClient() {
        const rpcUrl = this.blockchainConfigService.getArchiveNodeUrl();
        const { chain, chainId } = this.makeRuntimeChain(rpcUrl);
        this.appLoggerService.debug(`Creating ArchiveClient with chain id ${chainId}`, { chainId, rpcUrl });
        return createPublicClient({
            chain,
            transport: http(rpcUrl),
        });
    }

    private makeWalletClient(privateKey: string) {
        const rpcUrl = this.blockchainConfigService.getParityUrl();
        const { chain, chainId } = this.makeRuntimeChain(rpcUrl);
        if (!privateKey.startsWith('0x') || privateKey.length !== 66) {
            throw new InvalidPrivateKeyFormatException();
        }
        const account = privateKeyToAccount(privateKey as `0x${string}`);
        this.appLoggerService.debug(`Creating WalletClient with chain id ${chainId}`, { chainId });
        return createWalletClient({
            account,
            chain,
            transport: http(rpcUrl),
        });
    }

    getPublicClient(): ReturnType<ClientService['makePublicClient']> {
        if (!this.publicClient) this.publicClient = this.makePublicClient();
        return this.publicClient;
    }

    getWalletClient(privateKey: string) {
        return this.makeWalletClient(privateKey);
    }

    getArchiveClient(): ReturnType<ClientService['makeArchiveClient']> {
        return this.makeArchiveClient();
    }
}
