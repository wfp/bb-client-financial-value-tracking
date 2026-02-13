import { Injectable } from '@nestjs/common';
import type { Address, Block, Hash, Hex } from 'viem';
import { InjectModel } from '@nestjs/sequelize';
import * as PromiseConcurrency from 'bluebird';

import { AppLoggerService } from '../../app-logger/app-logger.service';
import { InjectLogger } from '../../app-logger/app-logger.decorator';
import { BigNumber } from '../../../utils/bigNumber';
import { TokenService } from '../infra/token.service';
import { OrganizationAbiService } from '../abi/organization-abi.service';
import { ExpiringTokenAbiService } from '../abi/expiring-token-abi.service';
import { EntitlementToken } from '../../../models/entitlement-token.entity';
import { TransactionTokens } from '../../../models/transaction-tokens.entity';
import { CommonService } from '../infra/common.service';
import { LimitationUtil } from '../../product-limitation/helper/limitation-util';
import { TransactionFailedException } from '../exception/transaction-failed.exception';
import { ExpirationTokenType, ExpirationTokenTypes, TokenContract, TransactionTokenStatus } from '../blockchain.types';
import { BlockchainRoles } from '../blockchain.roles';
import { ReceiptService } from '../infra/receipt.service';
import { BlockchainStateMismatchException } from '../exception/blockchain-state-mismatch.exception';

export type Accounting = {
    type: ExpirationTokenType;
    minted: BigNumber;
    burned: BigNumber;
    spendIn: BigNumber;
    spendOut: BigNumber;
    adjustIn: BigNumber;
    adjustOut: BigNumber;
};

@Injectable()
export class BlockchainTokenService {
    constructor(
        @InjectLogger(BlockchainTokenService.name)
        private readonly appLoggerService: AppLoggerService,
        private readonly tokenService: TokenService,
        private readonly receiptService: ReceiptService,
        private readonly organizationAbiService: OrganizationAbiService,
        private readonly expiringTokenAbiService: ExpiringTokenAbiService,
        private readonly blockchainCommonService: CommonService,
        @InjectModel(EntitlementToken)
        private readonly entitlementTokenRepository: typeof EntitlementToken,
        @InjectModel(TransactionTokens)
        private readonly transactionTokensRepository: typeof TransactionTokens
    ) {}

    async createPendingTokenRecord(
        transactionId: number,
        tokens: { address: Address; balance: BigNumber }[],
        originalTxId?: string
    ): Promise<void> {
        const tokenRecords = tokens.map((token) => ({ address: token.address, balance: token.balance }));
        await this.transactionTokensRepository.create({
            transactionNumber: transactionId,
            originalTxId: originalTxId || null,
            tokens: tokenRecords,
        });
    }

    async updateTokenRecordStatus(
        transactionId: number,
        status: Extract<TransactionTokenStatus, 'outstanding' | 'failed'>
    ): Promise<void> {
        await this.transactionTokensRepository.update({ status }, { where: { transactionNumber: transactionId } });
    }

    private getAuthorizedSecret(): string {
        return this.blockchainCommonService.getAuthorizedSecret();
    }

    private convertToBlockchainAmount(amount: BigNumber): bigint {
        return this.blockchainCommonService.convertToBlockchainAmount(amount);
    }

    async deploy(params: {
        category: string;
        interventionName: string;
        startDate: Date;
        expireDate: Date;
    }): Promise<{ address: Address; clusterId: Hex }> {
        const startTime = Date.now();
        const startDateString = params.startDate.toISOString();
        const expireDateString = params.expireDate.toISOString();
        this.appLoggerService.log('BlockchainToken.deploy called', {
            category: params.category,
            interventionName: params.interventionName,
            startDate: startDateString,
            expireDate: expireDateString,
        });

        const authorizedSecret = this.getAuthorizedSecret();

        // Deploy new token using TokenService
        const { address, clusterId } = await this.tokenService.deployNewExpiringToken({
            category: params.category,
            interventionName: params.interventionName,
            startDate: params.startDate,
            expireDate: params.expireDate,
            byKey: authorizedSecret,
        });

        // Save to database
        const limitationKey = LimitationUtil.getLimitationKeyFromIntervention(params.interventionName);
        const symbol = this.tokenService.categoryToTokenId(params.category);

        await this.entitlementTokenRepository.create({
            address,
            clusterId,
            category: params.category,
            limitationKey,
            validFrom: params.startDate,
            expiry: params.expireDate,
            metadata: { symbol },
        });

        const duration = Date.now() - startTime;
        this.appLoggerService.log('Token deployed and saved to database', {
            address,
            clusterId,
            category: params.category,
            limitationKey,
            duration,
        });

        return { address, clusterId };
    }

    async swap(params: {
        account: { proxyContractAddress: Address };
        tokenFrom: { address: Address };
        tokenTo: { address: Address };
        amountFrom: BigNumber;
        amountTo: BigNumber;
    }): Promise<Hash> {
        const startTime = Date.now();
        const amountFromString = params.amountFrom.toString();
        const amountToString = params.amountTo.toString();
        this.appLoggerService.log('BlockchainToken.swap called', {
            account: params.account.proxyContractAddress,
            tokenFrom: params.tokenFrom.address,
            tokenTo: params.tokenTo.address,
            amountFrom: amountFromString,
            amountTo: amountToString,
        });

        const authorizedSecret = this.getAuthorizedSecret();

        // Convert amounts to blockchain format
        const amountFromBlockchain = this.convertToBlockchainAmount(params.amountFrom);
        const amountToBlockchain = this.convertToBlockchainAmount(params.amountTo);

        // Execute swap directly through organization using authorized secret (like in old implementation)
        const hash = await this.organizationAbiService.swap({
            account: params.account.proxyContractAddress,
            tokenFrom: params.tokenFrom.address,
            tokenTo: params.tokenTo.address,
            amountFrom: amountFromBlockchain,
            amountTo: amountToBlockchain,
            byKey: authorizedSecret,
        });

        // Wait for receipt
        try {
            const receipt = await this.receiptService.getTransactionReceipt(hash);
            if (!receipt) {
                this.appLoggerService.error('Swap transaction receipt not available', {
                    hash,
                    operation: 'Swap',
                });
                throw new TransactionFailedException('Swap', hash, 'no receipt');
            }

            const status = receipt.status as unknown;
            const receiptSuccess = status === 'success' || status === 1 || status === BigInt(1);

            if (!receiptSuccess) {
                this.appLoggerService.error('Swap transaction failed on blockchain', {
                    hash,
                    status,
                    operation: 'Swap',
                });
                throw new TransactionFailedException('Swap', hash, status);
            }

            const duration = Date.now() - startTime;
            this.appLoggerService.log('Swap transaction completed successfully', {
                hash,
                receiptSuccess,
                duration,
            });
        } catch (error) {
            // Re-throw if it's already our custom exception (already logged above)
            if (error instanceof TransactionFailedException) {
                throw error;
            }
            // Log and re-throw unexpected errors
            const duration = Date.now() - startTime;
            this.appLoggerService.error('Unexpected error during swap transaction receipt processing', {
                hash,
                error,
                duration,
            });
            throw error;
        }

        return hash;
    }

    async updateValidity(params: { tokenAddress: Address; startDate: Date; expireDate: Date }): Promise<Hash> {
        const startTime = Date.now();
        const startDateString = params.startDate.toISOString();
        const expireDateString = params.expireDate.toISOString();
        this.appLoggerService.log('BlockchainToken.updateValidity called', {
            tokenAddress: params.tokenAddress,
            startDate: startDateString,
            expireDate: expireDateString,
        });

        const authorizedSecret = this.getAuthorizedSecret();

        // Convert dates to blockchain timestamps
        const validFrom = BigInt(Math.floor(params.startDate.getTime() / 1000));
        const validUntil = BigInt(Math.floor(params.expireDate.getTime() / 1000));

        // Execute updateValidity directly on token contract
        const hash = await this.expiringTokenAbiService.updateValidity({
            tokenAddress: params.tokenAddress,
            validFrom,
            validUntil,
            byKey: authorizedSecret,
        });

        // Wait for receipt
        try {
            const receipt = await this.receiptService.getTransactionReceipt(hash);
            if (!receipt) {
                this.appLoggerService.error('UpdateValidity transaction receipt not available', {
                    hash,
                    tokenAddress: params.tokenAddress,
                    operation: 'UpdateValidity',
                });
                throw new TransactionFailedException('UpdateValidity', hash, 'no receipt');
            }

            const status = receipt.status as unknown;
            const receiptSuccess = status === 'success' || status === 1 || status === BigInt(1);

            if (!receiptSuccess) {
                this.appLoggerService.error('UpdateValidity transaction failed on blockchain', {
                    hash,
                    tokenAddress: params.tokenAddress,
                    status,
                    operation: 'UpdateValidity',
                });
                throw new TransactionFailedException('UpdateValidity', hash, status);
            }

            const duration = Date.now() - startTime;
            this.appLoggerService.log('UpdateValidity transaction completed successfully', {
                hash,
                tokenAddress: params.tokenAddress,
                receiptSuccess,
                duration,
            });
        } catch (error) {
            // Re-throw if it's already our custom exception (already logged above)
            if (error instanceof TransactionFailedException) {
                throw error;
            }
            // Log and re-throw unexpected errors
            const duration = Date.now() - startTime;
            this.appLoggerService.error('Unexpected error during updateValidity transaction receipt processing', {
                hash,
                tokenAddress: params.tokenAddress,
                error,
                duration,
            });
            throw error;
        }

        return hash;
    }

    async getTokensPerCategory(
        categories: string[],
        expirationTokenType: ExpirationTokenType = ExpirationTokenTypes.all,
        timestampMs?: number
    ): Promise<{ category: string; tokens: TokenContract[] }[]> {
        const startTime = Date.now();
        const expirationTokenTypeString = expirationTokenType.toString();
        this.appLoggerService.log('BlockchainToken.getTokensPerCategory called', {
            categories: categories,
            expirationTokenType: expirationTokenTypeString,
            timestampMs,
        });
        const result = await this.tokenService.getTokensPerCategory(categories, expirationTokenType, timestampMs);
        const duration = Date.now() - startTime;
        const categoriesCount = result.length;
        const totalTokens = result.reduce((sum, cat) => sum + cat.tokens.length, 0);
        this.appLoggerService.log('BlockchainToken.getTokensPerCategory completed', {
            categoriesCount,
            totalTokens,
            duration,
        });
        return result;
    }

    async getStatistics(
        category: string,
        role: BlockchainRoles,
        block: Block,
        expirationTokenType: ExpirationTokenType = ExpirationTokenTypes.all
    ): Promise<Accounting> {
        const startTime = Date.now();
        this.appLoggerService.log('BlockchainToken.getStatistics called', {
            category,
            role,
            expirationTokenType,
        });

        this.appLoggerService.debug('Using block for statistics', {
            blockNumber: block.number.toString(),
            timestamp: block.timestamp.toString(),
        });

        // Convert block timestamp (seconds) to milliseconds for token filtering
        const timestampMs = Number(block.timestamp) * 1000;

        // Get all active tokens for this category using block timestamp
        const tokens = await this.tokenService.getTokensPerCategory([category], expirationTokenType, timestampMs);

        if (!tokens || tokens.length === 0 || !tokens[0] || !tokens[0].tokens) {
            this.appLoggerService.warn('No tokens found for statistics', { category, expirationTokenType });
            return {
                type: expirationTokenType,
                minted: new BigNumber(0),
                burned: new BigNumber(0),
                spendIn: new BigNumber(0),
                spendOut: new BigNumber(0),
                adjustIn: new BigNumber(0),
                adjustOut: new BigNumber(0),
            };
        }

        const categoryTokens = tokens[0].tokens;

        this.appLoggerService.debug('Fetching accounting for tokens', {
            category,
            tokenCount: categoryTokens.length,
        });

        // Fetch accounting for all tokens in parallel with concurrency limit
        const tokensAccounting = await PromiseConcurrency.map(
            categoryTokens,
            async (token) => {
                return this.tokenService.getRoleAccounting(token.address as Address, role, block.number);
            },
            { concurrency: 25 }
        );

        // Aggregate all accounting data
        const aggregatedAccounting = tokensAccounting.reduce(
            (prevAccounting, currentTokenAccounting) => {
                return {
                    minted: prevAccounting.minted.plus(currentTokenAccounting.minted),
                    burned: prevAccounting.burned.plus(currentTokenAccounting.burned),
                    spendIn: prevAccounting.spendIn.plus(currentTokenAccounting.spendIn),
                    spendOut: prevAccounting.spendOut.plus(currentTokenAccounting.spendOut),
                    adjustIn: prevAccounting.adjustIn.plus(currentTokenAccounting.adjustIn),
                    adjustOut: prevAccounting.adjustOut.plus(currentTokenAccounting.adjustOut),
                };
            },
            {
                minted: new BigNumber(0),
                burned: new BigNumber(0),
                spendIn: new BigNumber(0),
                spendOut: new BigNumber(0),
                adjustIn: new BigNumber(0),
                adjustOut: new BigNumber(0),
            }
        );

        const duration = Date.now() - startTime;
        const mintedString = aggregatedAccounting.minted.toString();
        const burnedString = aggregatedAccounting.burned.toString();
        this.appLoggerService.log('Statistics aggregated successfully', {
            category,
            role,
            expirationTokenType,
            minted: mintedString,
            burned: burnedString,
            duration,
        });

        return { ...aggregatedAccounting, type: expirationTokenType };
    }

    static isTokenExpired(dateNow: Date, token: TokenContract): boolean {
        return token.validUntil.getTime() < dateNow.getTime();
    }

    static isTokenFuture(dateNow: Date, token: TokenContract): boolean {
        return token.validFrom.getTime() > dateNow.getTime();
    }

    static isTokenActive(dateNow: Date, token: TokenContract): boolean {
        return (
            !BlockchainTokenService.isTokenFuture(dateNow, token) &&
            !BlockchainTokenService.isTokenExpired(dateNow, token)
        );
    }

    async doesTokenExist(params: {
        category: string;
        interventionName: string;
        startDate: Date;
        expireDate: Date;
    }): Promise<boolean> {
        const startTime = Date.now();
        const startDateString = params.startDate.toISOString();
        const expireDateString = params.expireDate.toISOString();
        this.appLoggerService.log('BlockchainToken.doesTokenExist called', {
            category: params.category,
            interventionName: params.interventionName,
            startDate: startDateString,
            expireDate: expireDateString,
        });

        // Find token in database
        const token = await this.tokenService.findTokenInDb({
            category: params.category,
            interventionName: params.interventionName,
            startDate: params.startDate,
            expireDate: params.expireDate,
        });

        // If token doesn't exist in DB, return false
        if (!token) {
            this.appLoggerService.log('Token does not exist in database', {
                category: params.category,
                interventionName: params.interventionName,
            });
            return false;
        }

        // Check if token exists in blockchain
        const existsInBlockchain = await this.organizationAbiService.doesTokenExist(token.clusterId as `0x${string}`);

        this.appLoggerService.log('Token blockchain existence check', {
            clusterId: token.clusterId,
            existsInBlockchain,
        });

        // Validate consistency between DB and blockchain
        if (token && !existsInBlockchain) {
            this.appLoggerService.error('DB/Blockchain state mismatch: Token exists in DB but not in blockchain', {
                clusterId: token.clusterId,
                address: token.address,
                category: token.category,
                limitationKey: token.limitationKey,
            });
            throw new BlockchainStateMismatchException(`Token ${token.clusterId} exists in DB but not in blockchain`);
        }

        const duration = Date.now() - startTime;
        this.appLoggerService.log('BlockchainToken.doesTokenExist completed', {
            existsInBlockchain,
            duration,
        });

        return existsInBlockchain;
    }
}
