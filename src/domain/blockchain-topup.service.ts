import type { Address, Hash, Hex } from 'viem';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';

import { InjectClassicModel } from '../../app-config/database.providers';
import { classicModelsAliases } from '../../../models';
import { EntitlementToken } from '../../../models/entitlement-token.entity';
import { TransactionInstance, TransactionModel, TransactionStatuses } from '../../../models/transaction';
import { AppLoggerService } from '../../app-logger/app-logger.service';
import { InjectLogger } from '../../app-logger/app-logger.decorator';
import { TokenService } from '../infra/token.service';
import { BlockchainConfigService } from '../infra/blockchain-config.service';
import { CommonService } from '../infra/common.service';
import { AppConfigService } from '../../app-config/app-config.service';
import { BigNumber } from '../../../utils/bigNumber';
import { StatusTransitions } from '../../../models/statusTransition';
import { TokensSelectionException } from '../exception/tokens-selection.exception';
import { BlockchainAuthorizedSecretMissingException } from '../exception/blockchain-authorized-secret-missing.exception';
import { GasEstimationException } from '../exception/gas-estimation.exception';
import { NotEnoughFundsException } from '../exception/not-enough-funds.exception';
import { LimitationUtil } from '../../product-limitation/helper/limitation-util';
import { TopUpBatchParams, TopUpBatchResponse, TopUpBeneficiaryPayload, TopUpParams } from '../blockchain.types';
import { UsedNonceService } from '../infra/used-nonce.service';
import { ReceiptService } from '../infra/receipt.service';
import { TransactionFailureLoggerService } from '../infra/transaction-failure-logger.service';

@Injectable()
export class BlockchainTopupService {
    constructor(
        @InjectLogger(BlockchainTopupService.name)
        private readonly logger: AppLoggerService,
        private readonly tokenService: TokenService,
        private readonly blockchainConfigService: BlockchainConfigService,
        private readonly blockchainCommonService: CommonService,
        private readonly appConfigService: AppConfigService,
        private readonly receiptService: ReceiptService,
        private readonly usedNonceService: UsedNonceService,
        @InjectClassicModel(classicModelsAliases.Transaction)
        private readonly transactionRepository: TransactionModel,
        @InjectModel(EntitlementToken)
        private readonly entitlementTokenRepository: typeof EntitlementToken,
        private readonly transactionFailureLoggerService: TransactionFailureLoggerService
    ) {}

    async topUp(params: TopUpParams): Promise<TopUpBatchResponse> {
        const startTime = Date.now();
        this.logger.log('BlockchainTopup.topUp called', {
            beneficiaryAddress: params.beneficiaryAddress,
            amount: params.amount.toString(),
            category: params.category,
            interventionName: params.interventionName,
        });
        const result = await this.topUpBatch({
            beneficiaries: [{ address: params.beneficiaryAddress, amount: params.amount }],
            category: params.category,
            interventionName: params.interventionName,
            startDate: params.startDate,
            expireDate: params.expireDate,
            transaction: params.transaction,
        });
        const duration = Date.now() - startTime;
        this.logger.log('BlockchainTopup.topUp completed', { duration });
        return result;
    }

    async topUpBatch(params: TopUpBatchParams): Promise<TopUpBatchResponse> {
        const startTime = Date.now();
        const beneficiariesCount = params.beneficiaries.length;
        this.logger.log('BlockchainTopup.topUpBatch called', {
            beneficiariesCount,
            category: params.category,
            interventionName: params.interventionName,
        });

        if (beneficiariesCount === 0) {
            this.logger.error('No beneficiaries provided for top up', {
                category: params.category,
                interventionName: params.interventionName,
            });
            throw new TokensSelectionException('No beneficiaries provided for top up');
        }

        const requestedStatus = params.transaction.status;
        const transactionRecord = await this.transactionRepository.create({
            ...params.transaction,
            status: TransactionStatuses.unknown,
            blockchainHash: '0x0',
        });

        const { addresses, amounts } = this.mapAmountsToBlockchainUnits(params.beneficiaries);

        const { address: tokenAddress, clusterId } = await this.resolveTokenAddress({
            category: params.category,
            interventionName: params.interventionName,
            startDate: params.startDate,
            expireDate: params.expireDate,
        });

        this.logger.log('Executing top-up batch', {
            beneficiaries: addresses,
            token: tokenAddress,
        });

        let hash: Hash;
        try {
            hash = await this.tokenService.topUpBatch({
                token: tokenAddress,
                beneficiaries: addresses,
                amounts,
            });
        } catch (error) {
            if (error instanceof GasEstimationException || error instanceof NotEnoughFundsException) {
                this.logger.warn('Gas estimation failed, marking transaction as failed', {
                    transactionId: transactionRecord.id,
                    error: error.message,
                });
                transactionRecord.status = TransactionStatuses.failed;
                transactionRecord.blockchainEvent = error.message;
                await transactionRecord.save();
                this.transactionFailureLoggerService.logTransactionFailedOnGasEstimate(transactionRecord.type);
                return {
                    blockchainTransaction: transactionRecord as TransactionInstance,
                    clusterId,
                };
            }
            throw error;
        }

        await transactionRecord.update({ blockchainHash: hash });

        let receiptSuccess = false;
        try {
            const receipt = await this.receiptService.getTransactionReceipt(hash);
            if (receipt) {
                const status = receipt.status as unknown;
                receiptSuccess = status === 'success' || status === 1 || status === BigInt(1);
            } else {
                this.logger.warn('Receipt not available for top-up transaction', {
                    transactionId: transactionRecord.id,
                    hash,
                });
            }
        } catch (error) {
            this.logger.error('Failed to obtain top-up transaction receipt', {
                transactionId: transactionRecord.id,
                hash,
                error,
            });
        }

        // Get nonce from transaction
        const nonce = await this.usedNonceService.getUsedNonceFromHash(hash);
        if (nonce !== null) {
            await transactionRecord.update({ nonce });
        }

        const transitions = new StatusTransitions(transactionRecord as TransactionInstance);
        const finalStatus = receiptSuccess
            ? requestedStatus || TransactionStatuses.unknown
            : TransactionStatuses.failed;
        transitions.transitionTo(finalStatus);
        transactionRecord.blockchainEvent = receiptSuccess ? 'Minted' : 'Error';
        await transactionRecord.save();

        if (!receiptSuccess) {
            this.transactionFailureLoggerService.logTransactionFailed(transactionRecord.type);
        }

        const duration = Date.now() - startTime;
        this.logger.log('TopUpBatch transaction completed', {
            transactionId: transactionRecord.id,
            hash,
            status: finalStatus,
            receiptSuccess,
            clusterId,
            duration,
        });

        return {
            blockchainTransaction: transactionRecord as TransactionInstance,
            clusterId,
        };
    }

    private mapAmountsToBlockchainUnits(beneficiaries: TopUpBeneficiaryPayload[]): {
        addresses: Address[];
        amounts: bigint[];
        totalAmount: BigNumber;
    } {
        const addresses: Address[] = [];
        const amounts: bigint[] = [];
        let totalAmount = new BigNumber(0);

        for (const entry of beneficiaries) {
            addresses.push(entry.address);
            amounts.push(this.blockchainCommonService.convertToBlockchainAmount(entry.amount));
            totalAmount = totalAmount.plus(entry.amount);
        }

        return { addresses, amounts, totalAmount };
    }

    private async resolveTokenAddress(params: {
        category: string;
        interventionName: string;
        startDate: Date;
        expireDate: Date;
    }): Promise<{ address: Address; clusterId: Hex }> {
        let token = await this.tokenService.findTokenInDb({
            category: params.category,
            interventionName: params.interventionName,
            startDate: params.startDate,
            expireDate: params.expireDate,
        });

        if (!token) {
            // Calculate limitation key for new token deployment
            const { shouldOverride, value } = this.appConfigService.getLimitationKeyOverrideConfig();
            const limitationKey = shouldOverride
                ? value
                : LimitationUtil.getLimitationKeyFromIntervention(params.interventionName);

            this.logger.log('Token does not exist, deploying new token', {
                category: params.category,
                interventionName: params.interventionName,
                limitationKey,
            });

            const authorizedSecret = this.blockchainConfigService.getContractAuthorizedSecret();
            if (!authorizedSecret) {
                throw new BlockchainAuthorizedSecretMissingException();
            }

            // Deploy new token
            const { address: tokenAddress, clusterId } = await this.tokenService.deployNewExpiringToken({
                category: params.category,
                interventionName: params.interventionName,
                startDate: params.startDate,
                expireDate: params.expireDate,
                byKey: authorizedSecret,
            });

            // Save to database
            const categoryConfig = this.appConfigService.getCategoryConfig();
            const categoryItem = categoryConfig.find((item) => item.category === params.category);
            const symbol = categoryItem?.abbreviation || params.category.toUpperCase();

            token = await this.entitlementTokenRepository.create({
                address: tokenAddress,
                clusterId,
                category: params.category,
                limitationKey,
                validFrom: params.startDate,
                expiry: params.expireDate,
                metadata: { symbol },
            });

            this.logger.log('Token deployed and saved to database', {
                address: tokenAddress,
                category: params.category,
                limitationKey,
            });
        } else {
            this.logger.log('Token already exists', {
                address: token.address,
                category: params.category,
                limitationKey: token.limitationKey,
            });
        }

        return { address: token.address as Address, clusterId: token.clusterId as Hex };
    }
}
