import { Injectable } from '@nestjs/common';
import type { Address, Hash, Hex } from 'viem';
import { keccak256, toHex } from 'viem';
import { randomUUID } from 'crypto';
import { InjectModel } from '@nestjs/sequelize';

import {
    AmountTokenType,
    AmountTokenTypes,
    ExpirationTokenType,
    ExpirationTokenTypes,
    TokenContract,
    TokenContractWithBalance,
} from '../blockchain.types';
import { AppLoggerService } from '../../app-logger/app-logger.service';
import { AppConfigService } from '../../app-config/app-config.service';
import { OrganizationAbiService } from '../abi/organization-abi.service';
import { TokenFactoryAbiService } from '../abi/token-factory-abi.service';
import { ExpiringTokenAbiService, TokenAccounting } from '../abi/expiring-token-abi.service';
import { BlockchainConfigService } from './blockchain-config.service';
import { CommonService } from './common.service';
import { ReceiptService } from './receipt.service';
import { InjectLogger } from '../../app-logger/app-logger.decorator';
import { BigNumber } from '../../../utils/bigNumber';
import { BlockchainRoles } from '../blockchain.roles';
import { EntitlementToken } from '../../../models/entitlement-token.entity';
import { LimitationUtil } from '../../product-limitation/helper/limitation-util';
import { ArrayLengthMismatchException } from '../exception/array-length-mismatch.exception';
import { OrganizationContractAddressMissingException } from '../exception/organization-contract-address-missing.exception';
import { CategoryTokenMappingNotFoundException } from '../exception/category-token-mapping-not-found.exception';

@Injectable()
export class TokenService {
    constructor(
        @InjectLogger(TokenService.name)
        private readonly appLoggerService: AppLoggerService,
        private readonly organizationAbiService: OrganizationAbiService,
        private readonly tokenFactoryAbiService: TokenFactoryAbiService,
        private readonly expiringTokenAbiService: ExpiringTokenAbiService,
        private readonly blockchainConfigService: BlockchainConfigService,
        private readonly blockchainCommonService: CommonService,
        private readonly receiptService: ReceiptService,
        private readonly appConfigService: AppConfigService,
        @InjectModel(EntitlementToken)
        private readonly entitlementTokenRepository: typeof EntitlementToken
    ) {}

    async balanceOfTokens(params: {
        account: Address;
        tokens: Address[];
        blockNumber?: bigint;
    }): Promise<readonly bigint[]> {
        this.appLoggerService.debug('Token.balanceOfTokens called', {
            account: params.account,
            tokensCount: params.tokens.length,
            blockNumber: params.blockNumber,
        });
        const balances = await this.organizationAbiService.balanceOf(params.account, params.tokens, params.blockNumber);
        this.appLoggerService.debug('Token.balanceOfTokens result', {
            balances: balances.slice(0, 10), // show first 10 to avoid huge logs
        });
        return balances;
    }

    async balanceOfTokensNormalized(params: {
        account: Address;
        tokens: Address[];
        blockNumber?: bigint;
    }): Promise<BigNumber[]> {
        this.appLoggerService.debug('Token.balanceOfTokensNormalized called', {
            account: params.account,
            tokensCount: params.tokens.length,
            blockNumber: params.blockNumber,
        });
        const raw = await this.balanceOfTokens(params);
        const normalized = !this.appConfigService
            ? raw.map((b) => new BigNumber(b.toString()))
            : raw.map((b) => this.blockchainCommonService.convertFromBlockchainAmount(new BigNumber(b.toString())));
        this.appLoggerService.debug('Token.balanceOfTokensNormalized result', {
            balances: normalized.slice(0, 10), // show first 10 to avoid huge logs
        });
        return normalized;
    }

    async topUpBatch(params: { token: Address; beneficiaries: Address[]; amounts: bigint[] }): Promise<Hash> {
        this.appLoggerService.debug('Token.topUpBatch called', {
            token: params.token,
            beneficiariesCount: params.beneficiaries.length,
            amounts: params.amounts.slice(0, 5), // show first 5 amounts
        });
        if (params.beneficiaries.length !== params.amounts.length) {
            throw new ArrayLengthMismatchException('beneficiaries', 'amounts');
        }
        const hash = await this.organizationAbiService.mint({
            token: params.token,
            beneficiaries: params.beneficiaries,
            amounts: params.amounts,
            byKey: this.blockchainConfigService.getContractAuthorizedSecret(),
        });
        this.appLoggerService.log('Token.topUpBatch completed', { hash });
        return hash;
    }

    async unload(params: { beneficiary: Address; tokens: Address[]; amounts: bigint[]; byKey: string }): Promise<Hash> {
        this.appLoggerService.debug('Token.unload called', {
            beneficiary: params.beneficiary,
            tokensCount: params.tokens.length,
            amounts: params.amounts.slice(0, 5), // show first 5 amounts
        });
        if (params.tokens.length !== params.amounts.length) {
            throw new ArrayLengthMismatchException('tokens', 'amounts');
        }
        const hash = await this.organizationAbiService.burn({
            beneficiary: params.beneficiary,
            tokens: params.tokens,
            amounts: params.amounts,
            byKey: params.byKey,
        });
        this.appLoggerService.log('Token.unload completed', { hash });
        return hash;
    }

    buildTransferCalldata(params: { txId: Hex; receiver: Address; tokens: Address[]; amounts: bigint[] }): Hex {
        this.appLoggerService.debug('Token.buildTransferCalldata called', {
            txId: params.txId,
            receiver: params.receiver,
            tokensCount: params.tokens.length,
            amounts: params.amounts.slice(0, 5), // show first 5 amounts
        });
        if (params.tokens.length !== params.amounts.length) {
            throw new ArrayLengthMismatchException('tokens', 'amounts');
        }
        const calldata = this.organizationAbiService.encodeTransfer({
            txId: params.txId,
            receiver: params.receiver,
            tokens: params.tokens,
            amounts: params.amounts,
        });
        this.appLoggerService.debug('Token.buildTransferCalldata result', { calldataLength: calldata.length });
        return calldata;
    }

    async swap(params: {
        account: Address;
        tokenFrom: Address;
        tokenTo: Address;
        amountFrom: bigint;
        amountTo: bigint;
        byKey: string;
    }): Promise<Hash> {
        this.appLoggerService.debug('Token.swap called', {
            account: params.account,
            tokenFrom: params.tokenFrom,
            tokenTo: params.tokenTo,
            amountFrom: params.amountFrom,
            amountTo: params.amountTo,
        });
        const hash = await this.organizationAbiService.swap(params);
        this.appLoggerService.log('Token.swap completed', { hash });
        return hash;
    }

    async get(
        category: string,
        expirationTokenType: ExpirationTokenType = ExpirationTokenTypes.all
    ): Promise<TokenContract[]> {
        this.appLoggerService.debug('Token.get called', { category, expirationTokenType });
        const allTokens = await this.fetchAllTokens();
        const categoryConfigItem = this.appConfigService.getCategoryConfig().find((item) => item.category === category);
        if (!categoryConfigItem) return [];
        const abbreviation = categoryConfigItem.abbreviation as string;
        const tokens = allTokens.filter((token) => {
            const symbol = (token.metadata?.symbol as string) || '';
            return symbol.includes(abbreviation);
        });
        const filtered = this.filterByExpiration(expirationTokenType, tokens);
        this.appLoggerService.debug('Token.get result', { tokensCount: filtered.length });
        return filtered;
    }

    async getTokensPerCategory(
        categories: string[],
        expirationTokenType: ExpirationTokenType = ExpirationTokenTypes.all,
        timestampMs?: number
    ): Promise<{ category: string; tokens: TokenContract[] }[]> {
        this.appLoggerService.debug('Token.getTokensPerCategory called', {
            categories,
            expirationTokenType,
            timestampMs,
        });
        const allTokens = await this.fetchAllTokens();
        const categoriesConfig = this.appConfigService.getCategoryConfig();
        const result = categories.map((category) => {
            const categoryConfig = categoriesConfig.find((item) => item.category === category);
            if (!categoryConfig) return { category, tokens: [] };
            const abbreviation = categoryConfig.abbreviation as string;
            const tokens = allTokens.filter((token) =>
                ((token.metadata?.symbol as string) || '').includes(abbreviation)
            );
            return { category, tokens: this.filterByExpiration(expirationTokenType, tokens, timestampMs) };
        });
        this.appLoggerService.debug('Token.getTokensPerCategory result', {
            categoriesWithTokens: result.map((r) => ({ category: r.category, tokensCount: r.tokens.length })),
        });
        return result;
    }

    async getWithBalance(
        category: string,
        address: Address,
        expirationTokenType: ExpirationTokenType = ExpirationTokenTypes.all,
        amountType: AmountTokenType = AmountTokenTypes.all
    ): Promise<TokenContractWithBalance[]> {
        this.appLoggerService.debug('Token.getWithBalance called', {
            category,
            address,
            expirationTokenType,
            amountType,
        });
        const tokens = await this.get(category, expirationTokenType);
        // expired-first sort (by validUntil ascending)
        tokens.sort((left, right) => left.validUntil.getTime() - right.validUntil.getTime());
        const result = await this.getTokensBalance(tokens, address, amountType);
        this.appLoggerService.debug('Token.getWithBalance result', { tokensWithBalanceCount: result.length });
        return result;
    }

    async getTokensBalance(
        tokens: TokenContract[],
        address: Address,
        amountType: AmountTokenType = AmountTokenTypes.all,
        blockNumber?: bigint
    ): Promise<TokenContractWithBalance[]> {
        this.appLoggerService.debug('Token.getTokensBalance called', {
            tokensCount: tokens.length,
            address,
            amountType,
            blockNumber,
        });
        if (tokens.length === 0) return [];
        const balances = await this.balanceOfTokensNormalized({
            account: address,
            tokens: tokens.map((token) => token.address),
            blockNumber,
        });
        const withBalances: TokenContractWithBalance[] = tokens.map((token, index) => ({
            ...token,
            balance: balances[index] || new BigNumber(0),
        }));
        const result =
            amountType === AmountTokenTypes.positive
                ? withBalances.filter((tb) => tb.balance.isGreaterThan(0))
                : withBalances;
        this.appLoggerService.debug('Token.getTokensBalance result', {
            tokensWithBalanceCount: result.length,
            balances: result.slice(0, 5).map((t) => ({ address: t.address, balance: t.balance })),
        });
        return result;
    }

    private filterByExpiration(
        expirationTokenType: ExpirationTokenType,
        tokens: TokenContract[],
        timestampMs?: number
    ): TokenContract[] {
        const nowMs = timestampMs ?? Date.now();
        return tokens.filter((token) => {
            const validFromTime = token.validFrom.getTime();
            const validUntilTime = token.validUntil.getTime();
            switch (expirationTokenType) {
                case ExpirationTokenTypes.active:
                    return validFromTime <= nowMs && validUntilTime > nowMs;
                case ExpirationTokenTypes.expired:
                    return validUntilTime < nowMs;
                case ExpirationTokenTypes.future:
                    return validFromTime > nowMs;
                case ExpirationTokenTypes.inactive:
                    return validFromTime > nowMs || validUntilTime < nowMs;
                case ExpirationTokenTypes.all:
                default:
                    return true;
            }
        });
    }

    public async fetchAllTokens(): Promise<TokenContract[]> {
        this.appLoggerService.debug('Token.fetchAllTokens called');
        const total = Number(await this.organizationAbiService.getTokensCount());
        this.appLoggerService.debug('Token.fetchAllTokens total tokens', { total });
        if (!total) return [];
        const pageSize = 25;
        const tokens: TokenContract[] = [];
        for (let from = 0; from < total; from += pageSize) {
            const toIndex = Math.min(total - 1, from + pageSize - 1);
            const { validFrom, validUntil, metadata, tokenAddresses } = await this.organizationAbiService.getValidities(
                BigInt(from),
                BigInt(toIndex)
            );
            for (let i = 0; i < tokenAddresses.length; i++) {
                try {
                    const parsed = this.decodeMetadata(metadata[i] as unknown as string);
                    const validFromMs = Number(validFrom[i]) * 1000;
                    const validUntilMs = Number(validUntil[i]) * 1000;
                    if (parsed?.symbol) {
                        tokens.push({
                            address: tokenAddresses[i] as Address,
                            validFrom: new Date(validFromMs),
                            validUntil: new Date(validUntilMs),
                            metadata: parsed,
                        });
                    }
                } catch (error) {
                    this.appLoggerService.error('Failed to parse token metadata', {
                        error,
                        pageFrom: from,
                        pageTo: toIndex,
                        indexInPage: i,
                    });
                }
            }
        }
        this.appLoggerService.debug('Token.fetchAllTokens result', { tokensCount: tokens.length });
        return tokens;
    }

    async deployNewExpiringToken(params: {
        category: string;
        interventionName: string;
        startDate: Date;
        expireDate: Date;
        byKey: string;
    }): Promise<{ address: Address; clusterId: Hex }> {
        this.appLoggerService.debug('Token.deployNewExpiringToken called', {
            category: params.category,
            interventionName: params.interventionName,
        });

        // Generate unique token ID
        const clusterId = this.generateTokenId();

        // Get organization address
        const organizationAddress = this.blockchainConfigService.getContractAddress() as Address;
        if (!organizationAddress) {
            throw new OrganizationContractAddressMissingException();
        }

        // Convert category to token ID
        const symbol = this.categoryToTokenId(params.category);

        // Convert dates to timestamps
        const startTimestamp = BigInt(Math.floor(params.startDate.getTime() / 1000));
        const expireTimestamp = BigInt(Math.floor(params.expireDate.getTime() / 1000));

        // Deploy token using TokenFactory
        const hash = await this.tokenFactoryAbiService.newExpiringToken({
            tokenId: clusterId,
            name: symbol,
            symbol: symbol,
            decimals: this.blockchainCommonService.getCurrencyFractionDigits(),
            organization: organizationAddress,
            validFrom: startTimestamp,
            validUntil: expireTimestamp,
            byKey: params.byKey,
        });

        this.appLoggerService.log('Token deployment transaction sent', {
            hash,
            clusterId,
            symbol,
        });

        // Wait for transaction to be mined before reading token address
        await this.receiptService.getTransactionReceipt(hash);

        // Get the deployed token address using organization contract
        const tokenAddress = await this.organizationAbiService.getTokenById(clusterId);

        // Set metadata after deployment to match old facade behavior
        await this.expiringTokenAbiService.setMetadata({
            tokenAddress,
            metadata: { symbol },
            byKey: params.byKey,
        });

        return { address: tokenAddress, clusterId };
    }

    private generateTokenId(): Hex {
        const uuid = randomUUID();
        return keccak256(toHex(uuid));
    }

    categoryToTokenId(category: string): string {
        const mapping = this.blockchainConfigService.getCategoryToTokenIdMapping();
        if (!mapping[category]) {
            throw new CategoryTokenMappingNotFoundException(category);
        }
        return mapping[category];
    }

    private decodeMetadata(encoded: string): any {
        if (!encoded) return {};
        const jsonString = (
            encoded.startsWith('0x') ? Buffer.from(encoded.slice(2), 'hex').toString('utf8') : encoded
        ).replace(/\u0000/g, '');
        return JSON.parse(jsonString);
    }

    async getRoleAccounting(
        tokenAddress: Address,
        role: BlockchainRoles,
        blockNumber: bigint
    ): Promise<TokenAccounting> {
        this.appLoggerService.debug('Token.getRoleAccounting called', { tokenAddress, role, blockNumber });
        const accounting = await this.expiringTokenAbiService.getRoleAccounting(tokenAddress, role, blockNumber);
        this.appLoggerService.debug('Token.getRoleAccounting result', accounting);
        return accounting;
    }

    async findTokenInDb(params: {
        category: string;
        interventionName: string;
        startDate: Date;
        expireDate: Date;
    }): Promise<EntitlementToken | null> {
        this.appLoggerService.debug('Token.findTokenInDb called', {
            category: params.category,
            interventionName: params.interventionName,
            startDate: params.startDate.toISOString(),
            expireDate: params.expireDate.toISOString(),
        });

        const { shouldOverride, value } = this.appConfigService.getLimitationKeyOverrideConfig();
        const limitationKey = shouldOverride
            ? value
            : LimitationUtil.getLimitationKeyFromIntervention(params.interventionName);

        this.appLoggerService.debug('Searching for token in database', {
            category: params.category,
            limitationKey,
            validFrom: params.startDate.toISOString(),
            expiry: params.expireDate.toISOString(),
        });

        const token = await this.entitlementTokenRepository.findOne({
            where: {
                category: params.category,
                limitationKey,
                validFrom: params.startDate,
                expiry: params.expireDate,
            },
        });

        if (token) {
            this.appLoggerService.log('Token found in database', {
                address: token.address,
                clusterId: token.clusterId,
            });
        } else {
            this.appLoggerService.log('Token not found in database');
        }

        return token;
    }
}
