import { Injectable } from '@nestjs/common';
import { keccak256, toBytes } from 'viem';
import type { Address, Hash, Hex } from 'viem';

import {
    Balance,
    BalanceEntry,
    TokenContractWithBalance,
    ExpirationTokenTypes,
    AmountTokenTypes,
    ExpirationTokenType,
} from '../blockchain.types';
import { AppLoggerService } from '../../app-logger/app-logger.service';
import { AppConfigService } from '../../app-config/app-config.service';
import { WalletFactoryAbiService } from '../abi/wallet-factory-abi.service';
import { ProxyWalletAbiService } from '../abi/proxy-wallet-abi.service';
import { TokenService } from './token.service';
import { BlockchainConfigService } from './blockchain-config.service';
import { InjectLogger } from '../../app-logger/app-logger.decorator';
import { BigNumber } from '../../../utils/bigNumber';
import { ProxyWalletEventNotFoundException } from '../exception/proxy-wallet-event-not-found.exception';
import { BlockchainAuthorizedSecretMissingException } from '../exception/blockchain-authorized-secret-missing.exception';

@Injectable()
export class WalletService {
    constructor(
        @InjectLogger(WalletService.name)
        private readonly appLoggerService: AppLoggerService,
        private readonly walletFactoryAbiService: WalletFactoryAbiService,
        private readonly proxyWalletAbiService: ProxyWalletAbiService,
        private readonly tokenService: TokenService,
        private readonly blockchainConfigService: BlockchainConfigService,
        private readonly appConfigService: AppConfigService
    ) {}

    private getAuthorizedSecret(): string {
        const secret = this.blockchainConfigService.getContractAuthorizedSecret();
        if (!secret) {
            throw new BlockchainAuthorizedSecretMissingException();
        }
        return secret;
    }

    async deployNewProxyWallet(role: 'VENDOR' | 'BENEFICIARY'): Promise<Address> {
        this.appLoggerService.debug('Wallet.deployNewProxyWallet called', { role });
        const roleHash = keccak256(toBytes(role));
        const authorizedSecret = this.getAuthorizedSecret();
        const { hash, proxy } = await this.walletFactoryAbiService.newWallet(roleHash as Hex, authorizedSecret);
        if (!proxy) throw new ProxyWalletEventNotFoundException();
        this.appLoggerService.log('Wallet.deployNewProxyWallet result', { hash, proxy });
        return proxy;
    }

    async authorizeProxy(proxy: Address, organization: Address, owner: Address, byKey: string): Promise<Hash> {
        this.appLoggerService.debug('Wallet.authorizeProxy called', { proxy, organization, owner });
        const hash = await this.proxyWalletAbiService.authorize({ proxy, organization, owner, byKey });
        this.appLoggerService.log('Wallet.authorizeProxy result', { hash });
        return hash;
    }

    async execute(proxy: Address, organization: Address, data: Hex, byKey: string): Promise<Hash> {
        this.appLoggerService.debug('Wallet.execute called', { proxy, organization, dataLength: data.length });
        const hash = await this.proxyWalletAbiService.execute({ proxy, organization, data, byKey });
        this.appLoggerService.log('Wallet.execute result', { hash });
        return hash;
    }

    async getBalance(proxyAddress: Address, blockNumber?: bigint): Promise<Balance> {
        this.appLoggerService.debug('Wallet.getBalance called', { proxyAddress, blockNumber });
        const currency = this.appConfigService.getCurrencyConfig();
        const categoriesConfig = this.appConfigService.getCategoryConfig();
        const tokensPerCategory = await this.tokenService.getTokensPerCategory(
            categoriesConfig.map((item) => item.category),
            ExpirationTokenTypes.active
        );
        const entries: BalanceEntry[] = [];
        for (const categoryTokens of tokensPerCategory) {
            const withBalances = await this.tokenService.getTokensBalance(
                categoryTokens.tokens,
                proxyAddress,
                AmountTokenTypes.all,
                blockNumber
            );
            const categorySum = withBalances.reduce((acc, token) => acc.plus(token.balance), new BigNumber(0));
            entries.push(new BalanceEntry(categoryTokens.category, categorySum, currency));
        }
        const balance = new Balance(proxyAddress, entries);
        this.appLoggerService.debug('Wallet.getBalance result', {
            proxyAddress,
            entries: entries.map((e) => ({ category: e.category, value: e.value })),
        });
        return balance;
    }

    async getTokensWithBalance(
        proxyAddress: Address,
        categories?: string[],
        expirationTokenType: ExpirationTokenType = ExpirationTokenTypes.all
    ): Promise<{ category: string; tokens: TokenContractWithBalance[] }[]> {
        categories = categories?.length
            ? Array.from(new Set(categories))
            : this.appConfigService.getEntitlementsCategoriesConfig().allCategories;

        this.appLoggerService.debug('Wallet.getTokensWithBalance called', {
            proxyAddress,
            categories,
            expirationTokenType,
        });

        const tokensWithBalance = await Promise.all(
            categories.map(async (category) => {
                const tokensWithBalances = await this.tokenService.getWithBalance(
                    category,
                    proxyAddress,
                    expirationTokenType,
                    AmountTokenTypes.positive
                );

                return { category, tokens: tokensWithBalances };
            })
        );

        this.appLoggerService.log('Wallet tokens with balance resolved', {
            proxyAddress,
            results: tokensWithBalance.map((result) => ({
                category: result.category,
                tokenCount: result.tokens.length,
            })),
        });

        return tokensWithBalance;
    }
}
