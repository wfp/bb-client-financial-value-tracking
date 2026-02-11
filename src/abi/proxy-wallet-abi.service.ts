import { Injectable } from '@nestjs/common';
import type { Address, Hash, Hex } from 'viem';

import { AppLoggerService } from '../../app-logger/app-logger.service';
import { OperationService } from '../infra/operation.service';
import { proxyWalletAbi } from '../generated-abi';
import { InjectLogger } from '../../app-logger/app-logger.decorator';

@Injectable()
export class ProxyWalletAbiService {
    constructor(
        @InjectLogger(ProxyWalletAbiService.name)
        private readonly appLoggerService: AppLoggerService,
        private readonly blockchainOperationService: OperationService
    ) {}

    async authorize(params: { proxy: Address; organization: Address; owner: Address; byKey: string }): Promise<Hash> {
        this.appLoggerService.debug('ProxyWalletAbi.authorize called', {
            proxy: params.proxy,
            organization: params.organization,
            owner: params.owner,
        });
        const key = params.byKey.startsWith('0x') ? params.byKey : (`0x${params.byKey}` as `0x${string}`);
        const hash = await this.blockchainOperationService.walletClientWriteContract(key, {
            abi: proxyWalletAbi,
            address: params.proxy,
            functionName: 'authorize',
            args: [params.organization, params.owner],
        });
        this.appLoggerService.debug('ProxyWalletAbi.authorize result', { hash });
        return hash;
    }

    async execute(params: { proxy: Address; organization: Address; data: Hex; byKey: string }): Promise<Hash> {
        this.appLoggerService.debug('ProxyWalletAbi.execute called', {
            proxy: params.proxy,
            organization: params.organization,
            dataLength: params.data.length,
        });
        const key = params.byKey.startsWith('0x') ? params.byKey : (`0x${params.byKey}` as `0x${string}`);
        const hash = await this.blockchainOperationService.walletClientWriteContract(key, {
            abi: proxyWalletAbi,
            address: params.proxy,
            functionName: 'execute',
            args: [params.organization, params.data],
        });
        this.appLoggerService.debug('ProxyWalletAbi.execute result', { hash });
        return hash;
    }

    async isAuthorized(params: { proxy: Address; organization: Address; owner: Address }): Promise<boolean> {
        this.appLoggerService.debug('ProxyWalletAbi.isAuthorized called', {
            proxy: params.proxy,
            organization: params.organization,
            owner: params.owner,
        });
        const result = await this.blockchainOperationService.publicClientReadContract({
            abi: proxyWalletAbi,
            address: params.proxy,
            functionName: 'isAuthorized',
            args: [params.organization, params.owner],
            authorizationList: undefined,
        });
        this.appLoggerService.debug('ProxyWalletAbi.isAuthorized result', { result });
        return result as boolean;
    }
}
