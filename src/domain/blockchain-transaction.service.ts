import { Injectable } from '@nestjs/common';
import type { Address, Hash, TransactionReceipt } from 'viem';
import { InjectModel } from '@nestjs/sequelize';

import { AppLoggerService } from '../../app-logger/app-logger.service';
import { InjectLogger } from '../../app-logger/app-logger.decorator';
import { BigNumber } from '../../../utils/bigNumber';
import {
    TransactionAttributes,
    TransactionInstance,
    TransactionModel,
    TransactionStatuses,
    AmountTokenTypes,
    TransactionStatus,
} from '../../../models/transaction';
import { InjectClassicModel } from '../../app-config/database.providers';
import { classicModelsAliases } from '../../../models';
import { Beneficiary } from '../../../models/beneficiary.entity';
import { VendorModel } from '../../../models/vendor';
import { TransactionTokens } from '../../../models/transaction-tokens.entity';
import { TokenService } from '../infra/token.service';
import { OrganizationAbiService } from '../abi/organization-abi.service';
import { CommonService } from '../infra/common.service';
import { BlockchainTokenService } from './blockchain-token.service';
import { ExpirationTokenTypes } from '../blockchain.types';
import { TokensForTransfer } from '../tokens/tokens-for-transfer';
import { TokensSquasher } from '../tokens/tokens-squasher';
import { TransactionAmountMissingException } from '../exception/transaction-amount-missing.exception';
import { BeneficiaryNotPresentException } from '../exception/beneficiary-not-present.exception';
import { VendorNotPresentException } from '../exception/vendor-not-present.exception';
import { BeneficiaryProxyAddressMissingException } from '../exception/beneficiary-proxy-address-missing.exception';
import { VendorProxyAddressMissingException } from '../exception/vendor-proxy-address-missing.exception';
import { TokensSelectionException } from '../exception/tokens-selection.exception';
import { OriginalTransactionIdMissingException } from '../exception/original-transaction-id-missing.exception';
import { OriginalTokensNotFoundException } from '../exception/original-tokens-not-found.exception';
import { TokenBalanceMismatchException } from '../exception/token-balance-mismatch.exception';
import { WfpManagerRequiredException } from '../exception/wfp-manager-required.exception';
import { InsufficientBalanceForReverseException } from '../exception/insufficient-balance-for-reverse.exception';
import { GasEstimationException } from '../exception/gas-estimation.exception';
import { NotEnoughFundsException } from '../exception/not-enough-funds.exception';
import { UsedNonceService } from '../infra/used-nonce.service';
import { ReceiptService } from '../infra/receipt.service';
import { TransactionFailureLoggerService } from '../infra/transaction-failure-logger.service';
import { TokenUsed } from '../tokens/token.types';

@Injectable()
export class BlockchainTransactionService {
    constructor(
        @InjectLogger(BlockchainTransactionService.name)
        private readonly appLoggerService: AppLoggerService,
        private readonly tokenService: TokenService,
        private readonly receiptService: ReceiptService,
        private readonly organizationAbiService: OrganizationAbiService,
        private readonly usedNonceService: UsedNonceService,
        private readonly blockchainCommonService: CommonService,
        @InjectClassicModel(classicModelsAliases.Transaction)
        private readonly transactionRepository: TransactionModel,
        @InjectClassicModel(classicModelsAliases.Vendor)
        private readonly vendorRepository: VendorModel,
        @InjectModel(Beneficiary)
        private readonly beneficiaryRepository: typeof Beneficiary,
        @InjectModel(TransactionTokens)
        private readonly transactionTokensRepository: typeof TransactionTokens,
        private readonly transactionFailureLoggerService: TransactionFailureLoggerService,
        private readonly blockchainTokenService: BlockchainTokenService
    ) {}

    private getAuthorizedSecret(): string {
        return this.blockchainCommonService.getAuthorizedSecret();
    }

    private validateTokenBalance(tokens: { balance: BigNumber }[], targetAmount: BigNumber): void {
        const totalBalance = tokens.reduce((acc, token) => acc.plus(token.balance), new BigNumber(0));
        if (!totalBalance.isEqualTo(targetAmount)) {
            throw new TokenBalanceMismatchException(targetAmount.toString(), totalBalance.toString());
        }
    }

    private async validateTransactionAccountsOrFail(
        vendorProxyAddress: Address,
        beneficiaryProxyAddress: Address,
        createTransaction: TransactionAttributes
    ): Promise<TransactionInstance | null> {
        if (vendorProxyAddress.toLowerCase() === beneficiaryProxyAddress.toLowerCase()) {
            const { transaction } = await this.createPendingTransaction(createTransaction);
            transaction.status = TransactionStatuses.failed;
            transaction.blockchainEvent = 'invalid transaction accounts';
            await transaction.save();
            return transaction;
        }
        return null;
    }

    private async processTransactionReceipt(
        transaction: TransactionInstance,
        hash: Hash,
        requestedStatus: TransactionStatus | undefined,
        eventName: string
    ): Promise<{ receiptSuccess: boolean; finalStatus: TransactionStatus }> {
        let receiptSuccess = false;
        try {
            const receipt = await this.receiptService.getTransactionReceipt(hash);
            if (receipt) {
                const status = receipt.status as unknown;
                receiptSuccess = status === 'success' || status === 1 || status === BigInt(1);
            } else {
                this.appLoggerService.warn('Receipt not available for transaction', {
                    transactionId: transaction.id,
                    hash,
                });
            }
        } catch (error) {
            this.appLoggerService.error('Failed to fetch transaction receipt', {
                transactionId: transaction.id,
                hash,
                error,
            });
        }

        // Get nonce from transaction
        const nonce = await this.usedNonceService.getUsedNonceFromHash(hash);
        if (nonce !== null) {
            transaction.nonce = nonce?.toString();
        }

        const finalStatus = receiptSuccess
            ? requestedStatus || TransactionStatuses.unknown
            : TransactionStatuses.failed;
        transaction.status = finalStatus;
        transaction.blockchainEvent = receiptSuccess ? eventName : 'Error';
        await transaction.save();

        if (!receiptSuccess) {
            this.transactionFailureLoggerService.logTransactionFailed(transaction.type);
        }

        return { receiptSuccess, finalStatus };
    }

    private convertTokensToBlockchainAmounts(tokens: { balance: BigNumber }[]): bigint[] {
        return this.blockchainCommonService.convertTokensToBlockchainAmounts(tokens);
    }

    private convertToBlockchainAmount(amount: BigNumber): number {
        return this.blockchainCommonService.convertToBlockchainAmountAsNumber(amount);
    }

    private negatedBlockchainAmount(blockchainAmount: number): number {
        return this.blockchainCommonService.negatedBlockchainAmount(blockchainAmount);
    }

    private async createPendingTransaction(createTransaction: TransactionAttributes): Promise<{
        transaction: TransactionInstance;
        requestedStatus: TransactionStatus | undefined;
    }> {
        const requestedStatus = createTransaction.status;
        const transaction = await this.transactionRepository.create({
            ...createTransaction,
            status: TransactionStatuses.unknown,
            blockchainHash: '0x0',
        });
        return { transaction, requestedStatus };
    }

    private async finalizeTransaction(
        transaction: TransactionInstance,
        hash: Hash,
        requestedStatus: TransactionStatus | undefined,
        eventName: string
    ): Promise<{ receiptSuccess: boolean; finalStatus: TransactionStatus }> {
        transaction.blockchainHash = hash;
        await transaction.save();

        // Wait for receipt and update status
        const { receiptSuccess, finalStatus } = await this.processTransactionReceipt(
            transaction,
            hash,
            requestedStatus,
            eventName
        );

        // Update token record status based on receipt
        await this.blockchainTokenService.updateTokenRecordStatus(
            transaction.id,
            receiptSuccess ? 'outstanding' : 'failed'
        );

        return { receiptSuccess, finalStatus };
    }

    private async validateAndGetBeneficiary(senderId: string): Promise<{
        beneficiary: Beneficiary;
        proxyAddress: Address;
    }> {
        const beneficiary = await this.beneficiaryRepository.findByPk(senderId);
        if (!beneficiary) {
            throw new BeneficiaryNotPresentException(senderId);
        }
        if (!beneficiary.proxyContractAddress) {
            throw new BeneficiaryProxyAddressMissingException(beneficiary.id);
        }
        return {
            beneficiary,
            proxyAddress: beneficiary.proxyContractAddress as Address,
        };
    }

    private async validateAndGetVendor(vendorId: string): Promise<{
        vendor: any;
        proxyAddress: Address;
    }> {
        const vendor = await this.vendorRepository.findByPk(vendorId);
        if (!vendor) {
            throw new VendorNotPresentException(vendorId);
        }
        if (!vendor.proxyContractAddress) {
            throw new VendorProxyAddressMissingException(vendor.id);
        }
        return {
            vendor,
            proxyAddress: vendor.proxyContractAddress as Address,
        };
    }

    private isWfp(stringToCheck: string): void {
        if (stringToCheck.toUpperCase() !== 'WFP') {
            throw new WfpManagerRequiredException();
        }
    }

    private isGasEstimationError(error: unknown): boolean {
        return error instanceof GasEstimationException || error instanceof NotEnoughFundsException;
    }

    private async handleGasEstimationFailure(
        transaction: TransactionInstance,
        error: GasEstimationException | NotEnoughFundsException
    ): Promise<TransactionInstance> {
        this.appLoggerService.warn('Gas estimation failed, marking transaction as failed', {
            transactionId: transaction.id,
            error: error.message,
        });
        transaction.status = TransactionStatuses.failed;
        transaction.blockchainEvent = error.message;
        await transaction.save();
        this.transactionFailureLoggerService.logTransactionFailedOnGasEstimate(transaction.type);
        return transaction;
    }

    async unload(createTransaction: TransactionAttributes): Promise<TransactionInstance> {
        const startTime = Date.now();
        this.appLoggerService.log('BlockchainTransaction.unload called', {
            senderId: createTransaction.senderId,
            amount: createTransaction.amount,
            category: createTransaction.category,
        });

        if (!createTransaction.amount) {
            throw new TransactionAmountMissingException();
        }

        this.isWfp(createTransaction.receiverId);

        const { proxyAddress } = await this.validateAndGetBeneficiary(createTransaction.senderId);
        const { transaction, requestedStatus } = await this.createPendingTransaction(createTransaction);
        const authorizedSecret = this.getAuthorizedSecret();

        // Get tokens to unload
        const tokens = await this.tokenService.getWithBalance(
            createTransaction.category,
            proxyAddress,
            createTransaction.expirationTokenType || ExpirationTokenTypes.active,
            AmountTokenTypes.positive
        );

        if (!tokens || tokens.length === 0) {
            throw new TokensSelectionException('No tokens available for unload');
        }

        const tokensCount = tokens.length;
        const totalBalance = tokens.reduce((acc, token) => acc.plus(token.balance), new BigNumber(0)).toString();
        this.appLoggerService.log('Tokens selected for unload', {
            tokensCount,
            totalBalance,
        });

        // Validate total balance matches transaction amount
        const targetAmount = new BigNumber(createTransaction.amount);
        this.validateTokenBalance(tokens, targetAmount);

        // Convert to token addresses and amounts for burning
        const tokenAddresses = tokens.map((token) => token.address as Address);
        const tokenAmounts = this.convertTokensToBlockchainAmounts(tokens);

        // Create pending token record BEFORE blockchain tx
        await this.blockchainTokenService.createPendingTokenRecord(
            transaction.id,
            tokens.map((token) => ({ address: token.address as Address, balance: token.balance }))
        );

        // Execute unload (burn tokens)
        let hash: Hash;
        try {
            hash = await this.tokenService.unload({
                beneficiary: proxyAddress,
                tokens: tokenAddresses,
                amounts: tokenAmounts,
                byKey: authorizedSecret,
            });
        } catch (error) {
            await this.blockchainTokenService.updateTokenRecordStatus(transaction.id, 'failed');
            if (this.isGasEstimationError(error)) {
                return this.handleGasEstimationFailure(
                    transaction,
                    error as GasEstimationException | NotEnoughFundsException
                );
            }
            throw error;
        }

        const { receiptSuccess, finalStatus } = await this.finalizeTransaction(
            transaction,
            hash,
            requestedStatus,
            'Burned'
        );

        const duration = Date.now() - startTime;
        this.appLoggerService.log('Unload transaction completed', {
            transactionId: transaction.id,
            hash,
            status: finalStatus,
            receiptSuccess,
            duration,
        });

        return transaction;
    }

    async reverse(createTransaction: TransactionAttributes): Promise<TransactionInstance> {
        const startTime = Date.now();
        this.appLoggerService.log('BlockchainTransaction.reverse called', {
            senderId: createTransaction.senderId,
            receiverId: createTransaction.receiverId,
            amount: createTransaction.amount,
            originalTxId: createTransaction.txId,
        });

        if (!createTransaction.amount) {
            throw new TransactionAmountMissingException();
        }

        const { proxyAddress: vendorProxyAddress } = await this.validateAndGetVendor(createTransaction.senderId);
        const { proxyAddress: beneficiaryProxyAddress } = await this.validateAndGetBeneficiary(
            createTransaction.receiverId
        );

        // Validate that vendor and beneficiary have different addresses
        const accountsValidationResult = await this.validateTransactionAccountsOrFail(
            vendorProxyAddress,
            beneficiaryProxyAddress,
            createTransaction
        );
        if (accountsValidationResult) {
            return accountsValidationResult;
        }

        const originalTxId = createTransaction.txId;
        if (!originalTxId) {
            throw new OriginalTransactionIdMissingException();
        }

        const { transaction, requestedStatus } = await this.createPendingTransaction(createTransaction);
        const authorizedSecret = this.getAuthorizedSecret();

        // Get tokens used in original transaction
        const originalTokensRecord = await this.transactionTokensRepository.findOne({
            where: { originalTxId, status: 'outstanding' },
        });

        if (!originalTokensRecord || !originalTokensRecord.tokens) {
            throw new OriginalTokensNotFoundException(originalTxId);
        }

        const tokensForReverse = originalTokensRecord.tokens as TokenUsed[];
        const targetAmount = new BigNumber(createTransaction.amount);

        // Select tokens for reverse using TokensForTransfer
        const candidateTokens = tokensForReverse.map((token) => ({
            address: token.address as Address,
            balance: new BigNumber(token.balance),
        }));

        const selectedTokens = new TokensForTransfer().select(targetAmount, candidateTokens, []);
        if (!selectedTokens || selectedTokens.length === 0) {
            throw new TokensSelectionException('Unable to select tokens for reverse transaction');
        }

        // Squash tokens if needed
        const squashedTokens = new TokensSquasher<{ address: Address; balance: BigNumber }>().squash(selectedTokens);

        // Check if vendor actually has the tokens to reverse
        const tokenAddressesToCheck = squashedTokens.map((token) => token.address);
        const vendorActualBalances = await this.tokenService.balanceOfTokensNormalized({
            account: vendorProxyAddress,
            tokens: tokenAddressesToCheck,
        });

        // Validate that vendor has sufficient balance for each token
        this.appLoggerService.log('Checking vendor balances for reverse', {
            vendorAddress: vendorProxyAddress,
            tokensToCheck: squashedTokens.length,
        });

        for (let i = 0; i < squashedTokens.length; i++) {
            const requestedBalance = squashedTokens[i].balance;
            const actualBalance = vendorActualBalances[i];

            this.appLoggerService.log('Token balance check', {
                token: squashedTokens[i].address,
                requested: requestedBalance.toString(),
                actual: actualBalance.toString(),
                hasSufficient: actualBalance.isGreaterThanOrEqualTo(requestedBalance),
            });

            if (actualBalance.isLessThan(requestedBalance)) {
                this.appLoggerService.error('Vendor insufficient balance for reverse', {
                    token: squashedTokens[i].address,
                    requested: requestedBalance.toString(),
                    actual: actualBalance.toString(),
                });
                throw new InsufficientBalanceForReverseException(
                    squashedTokens[i].address,
                    requestedBalance.toString(),
                    actualBalance.toString()
                );
            }
        }

        const tokenAddresses = squashedTokens.map((token) => token.address);

        // Use exactly the same logic as old createAdjustDown implementation
        const amountsConverted = squashedTokens.map((token) =>
            this.negatedBlockchainAmount(this.convertToBlockchainAmount(token.balance))
        );
        // Convert to BigInt for Viem (the blockchain expects int256 array)
        const negativeAmounts = amountsConverted.map((amount) => BigInt(amount));

        // Create pending token record BEFORE blockchain tx
        await this.blockchainTokenService.createPendingTokenRecord(transaction.id, squashedTokens, originalTxId);

        let hash: Hash;
        try {
            hash = await this.organizationAbiService.adjust({
                txId: originalTxId,
                from: beneficiaryProxyAddress,
                to: vendorProxyAddress,
                tokens: tokenAddresses,
                amounts: negativeAmounts,
                byKey: authorizedSecret,
            });
        } catch (error) {
            await this.blockchainTokenService.updateTokenRecordStatus(transaction.id, 'failed');
            if (this.isGasEstimationError(error)) {
                return this.handleGasEstimationFailure(
                    transaction,
                    error as GasEstimationException | NotEnoughFundsException
                );
            }
            throw error;
        }

        const { receiptSuccess, finalStatus } = await this.finalizeTransaction(
            transaction,
            hash,
            requestedStatus,
            'Adjusted'
        );

        const duration = Date.now() - startTime;
        this.appLoggerService.log('Reverse transaction completed', {
            transactionId: transaction.id,
            hash,
            status: finalStatus,
            receiptSuccess,
            duration,
        });

        return transaction;
    }

    async adjustUp(
        createTransaction: TransactionAttributes,
        tokens: { address: Address; balance: BigNumber }[] = []
    ): Promise<TransactionInstance> {
        const startTime = Date.now();
        this.appLoggerService.log('BlockchainTransaction.adjustUp called', {
            senderId: createTransaction.senderId,
            receiverId: createTransaction.receiverId,
            amount: createTransaction.amount,
            originalTxId: createTransaction.txId,
        });

        if (!createTransaction.amount) {
            throw new TransactionAmountMissingException();
        }

        const { proxyAddress: vendorProxyAddress } = await this.validateAndGetVendor(createTransaction.receiverId);
        const { proxyAddress: beneficiaryProxyAddress } = await this.validateAndGetBeneficiary(
            createTransaction.senderId
        );

        // Validate that vendor and beneficiary have different addresses
        const accountsValidationResult = await this.validateTransactionAccountsOrFail(
            vendorProxyAddress,
            beneficiaryProxyAddress,
            createTransaction
        );
        if (accountsValidationResult) {
            return accountsValidationResult;
        }

        const originalTxId = createTransaction.txId;
        if (!originalTxId) {
            throw new OriginalTransactionIdMissingException();
        }

        const { transaction, requestedStatus } = await this.createPendingTransaction(createTransaction);
        const authorizedSecret = this.getAuthorizedSecret();

        let tokensToUse = tokens;
        const targetAmount = new BigNumber(createTransaction.amount);

        // If no tokens provided, get them from beneficiary
        if (!tokensToUse || tokensToUse.length === 0) {
            const availableTokens = await this.tokenService.getWithBalance(
                createTransaction.category,
                beneficiaryProxyAddress,
                ExpirationTokenTypes.active,
                AmountTokenTypes.positive
            );

            const candidateTokens = availableTokens.map((token) => ({
                address: token.address as Address,
                balance: token.balance,
            }));

            tokensToUse = new TokensForTransfer().select(targetAmount, candidateTokens, []);
        }

        if (!tokensToUse || tokensToUse.length === 0) {
            throw new TokensSelectionException('Unable to select tokens for adjustUp transaction');
        }

        const adjustUpTokensCount = tokensToUse.length;
        const adjustUpTotalBalance = tokensToUse
            .reduce((acc, token) => acc.plus(token.balance), new BigNumber(0))
            .toString();
        this.appLoggerService.log('Tokens selected for adjustUp', {
            tokensCount: adjustUpTokensCount,
            totalBalance: adjustUpTotalBalance,
        });

        // Validate total balance matches transaction amount
        this.validateTokenBalance(tokensToUse, targetAmount);

        // Squash tokens if needed
        const squashedTokens = new TokensSquasher<{ address: Address; balance: BigNumber }>().squash(tokensToUse);

        const tokenAddresses = squashedTokens.map((token) => token.address);

        // Use exactly the same logic as old createAdjustUp implementation
        const amountsConverted = squashedTokens.map((token) => this.convertToBlockchainAmount(token.balance));
        // Convert to BigInt for Viem (positive amounts for adjust up)
        const positiveAmounts = amountsConverted.map((amount) => BigInt(amount));

        // Create pending token record BEFORE blockchain tx
        await this.blockchainTokenService.createPendingTokenRecord(transaction.id, squashedTokens, originalTxId);

        // Execute adjustUp transaction directly through organization using adjust (like in old implementation)
        let hash: Hash;
        try {
            hash = await this.organizationAbiService.adjust({
                txId: originalTxId,
                from: beneficiaryProxyAddress,
                to: vendorProxyAddress,
                tokens: tokenAddresses,
                amounts: positiveAmounts,
                byKey: authorizedSecret,
            });
        } catch (error) {
            await this.blockchainTokenService.updateTokenRecordStatus(transaction.id, 'failed');
            if (this.isGasEstimationError(error)) {
                return this.handleGasEstimationFailure(
                    transaction,
                    error as GasEstimationException | NotEnoughFundsException
                );
            }
            throw error;
        }

        const { receiptSuccess, finalStatus } = await this.finalizeTransaction(
            transaction,
            hash,
            requestedStatus,
            'Adjusted'
        );

        const duration = Date.now() - startTime;
        this.appLoggerService.log('AdjustUp transaction completed', {
            transactionId: transaction.id,
            hash,
            status: finalStatus,
            receiptSuccess,
            duration,
        });

        return transaction;
    }

    async getTransactionReceiptFromBlockchain(
        hash: Hash,
        interval: number = 1500,
        retries: number = 3
    ): Promise<TransactionReceipt | null> {
        const startTime = Date.now();
        this.appLoggerService.log('BlockchainTransaction.getTransactionReceiptFromBlockchain called', {
            hash,
            interval,
            retries,
        });

        const blockchainReceipt = await this.receiptService.getReceiptFromBlockchainWithRetry(hash, interval, retries);
        const duration = Date.now() - startTime;
        this.appLoggerService.log('BlockchainTransaction.getTransactionReceiptFromBlockchain completed', {
            blockchainReceipt,
            duration,
        });

        return blockchainReceipt;
    }
}
