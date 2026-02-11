import { Injectable } from '@nestjs/common';
import type { Address, Hash } from 'viem';
import type { Transaction } from 'sequelize';

import { Balance, TokenContractWithBalance, ExpirationTokenTypes, ExpirationTokenType } from '../blockchain.types';
import { BigNumber } from '../../../utils/bigNumber';
import { AppLoggerService } from '../../app-logger/app-logger.service';
import { WalletService } from '../infra/wallet.service';
import { TokenService } from '../infra/token.service';
import { OrganizationAbiService } from '../abi/organization-abi.service';
import { BlockchainConfigService } from '../infra/blockchain-config.service';
import { CommonService } from '../infra/common.service';
import { UserAccountService } from '../infra/user-account.service';
import { InjectLogger } from '../../app-logger/app-logger.decorator';
import { VendorAttributes, VendorInstance, VendorModel } from '../../../models/vendor';
import {
    TransactionAttributes,
    TransactionInstance,
    TransactionModel,
    TransactionStatuses,
} from '../../../models/transaction';
import { InjectClassicModel } from '../../app-config/database.providers';
import { classicModelsAliases } from '../../../models';
import { TokensSquasher } from '../tokens/tokens-squasher';
import { VendorProxyAddressRequiredException } from '../exception/vendor-proxy-address-required.exception';
import { ReclaimTokensMissingException } from '../exception/reclaim-tokens-missing.exception';
import { ReclaimZeroBalanceException } from '../exception/reclaim-zero-balance.exception';
import { TokenBalanceMismatchException } from '../exception/token-balance-mismatch.exception';
import { BlockchainAuthorizedSecretMissingException } from '../exception/blockchain-authorized-secret-missing.exception';
import { BurnAmountExceedsBalanceException } from '../exception/burn-amount-exceeds-balance.exception';
import { GasEstimationException } from '../exception/gas-estimation.exception';
import { NotEnoughFundsException } from '../exception/not-enough-funds.exception';
import { UsedNonceService } from '../infra/used-nonce.service';
import { ReceiptService } from '../infra/receipt.service';
import { TransactionFailureLoggerService } from '../infra/transaction-failure-logger.service';
import { BlockchainTokenService } from './blockchain-token.service';

const VENDOR_ROLE = 'VENDOR';

@Injectable()
export class BlockchainVendorService {
    constructor(
        @InjectLogger(BlockchainVendorService.name)
        private readonly appLoggerService: AppLoggerService,
        private readonly walletService: WalletService,
        private readonly tokenService: TokenService,
        private readonly organizationAbiService: OrganizationAbiService,
        private readonly receiptService: ReceiptService,
        private readonly usedNonceService: UsedNonceService,
        private readonly blockchainConfigService: BlockchainConfigService,
        private readonly blockchainCommonService: CommonService,
        private readonly userAccountService: UserAccountService,
        @InjectClassicModel(classicModelsAliases.Vendor)
        private readonly vendorRepository: VendorModel,
        @InjectClassicModel(classicModelsAliases.Transaction)
        private readonly transactionRepository: TransactionModel,
        private readonly transactionFailureLoggerService: TransactionFailureLoggerService,
        private readonly blockchainTokenService: BlockchainTokenService
    ) {}

    async authorize(params: { proxyContractAddress: Address; blockchainAddress: Address }) {
        const startTime = Date.now();
        this.appLoggerService.debug('VendorBlockchain.authorizeVendor called');
        const result = await this.userAccountService.authorize({
            proxyContractAddress: params.proxyContractAddress,
            blockchainAddress: params.blockchainAddress,
            role: VENDOR_ROLE,
        });
        const duration = Date.now() - startTime;
        this.appLoggerService.log('VendorBlockchain.authorizeVendor completed', {
            proxyContractAddress: params.proxyContractAddress,
            duration,
        });
        return result;
    }

    async assignProxyWallet(vendor: VendorInstance): Promise<Address> {
        const startTime = Date.now();
        this.appLoggerService.debug('VendorBlockchain.assignProxyWallet called');
        const proxyAddress = await this.userAccountService.assignProxyWallet(vendor, VENDOR_ROLE);
        const duration = Date.now() - startTime;
        this.appLoggerService.log('VendorBlockchain.assignProxyWallet completed', {
            vendorId: vendor.id,
            proxyAddress,
            duration,
        });
        return proxyAddress;
    }

    async createAccount(attributes: VendorAttributes, transaction?: Transaction): Promise<VendorInstance> {
        const startTime = Date.now();
        this.appLoggerService.debug('VendorBlockchain.createVendorAccount called');
        try {
            const accountData = await this.userAccountService.prepareAccountData();

            attributes.blockchainAddress = accountData.blockchainAddress;
            attributes.privateKeyEncrypted = accountData.privateKeyEncrypted;
            attributes.initializationVector = accountData.initializationVector;

            const vendor = await this.vendorRepository.create({ ...attributes }, { transaction });
            const duration = Date.now() - startTime;
            this.appLoggerService.log('VendorBlockchain.createVendorAccount completed', {
                vendorId: vendor.id,
                blockchainAddress: vendor.blockchainAddress,
                duration,
            });
            return vendor;
        } catch (error) {
            const duration = Date.now() - startTime;
            const errorMessage = error?.message || String(error);
            this.appLoggerService.error('Error while creating vendor', {
                vendorId: attributes.id,
                blockchainAddress: attributes.blockchainAddress,
                error,
                errorMessage,
                duration,
            });
            throw error;
        }
    }

    async getBalance(vendorProxyAddress: Address): Promise<Balance> {
        const startTime = Date.now();
        this.appLoggerService.debug('VendorBlockchain.getBalance called', { vendorProxyAddress });
        const balance = await this.walletService.getBalance(vendorProxyAddress);
        const duration = Date.now() - startTime;
        const totalBalance = balance.toString();
        this.appLoggerService.debug('VendorBlockchain.getBalance completed', {
            vendorProxyAddress,
            totalBalance,
            duration,
        });
        return balance;
    }

    async getTokensWithBalance(
        vendorProxyAddress: Address,
        categories?: string[],
        expirationTokenType: ExpirationTokenType = ExpirationTokenTypes.all
    ): Promise<{ category: string; tokens: TokenContractWithBalance[] }[]> {
        const startTime = Date.now();
        this.appLoggerService.debug('Vendor.getTokensWithBalance called', {
            vendorProxyAddress,
            categories,
            expirationTokenType,
        });
        const result = await this.walletService.getTokensWithBalance(
            vendorProxyAddress,
            categories,
            expirationTokenType
        );
        const duration = Date.now() - startTime;
        const categoriesCount = result.length;
        this.appLoggerService.debug('Vendor.getTokensWithBalance completed', {
            vendorProxyAddress,
            categoriesCount,
            duration,
        });
        return result;
    }

    async reclaimBalance(params: {
        proxyAddress: Address;
        tokens: { address: Address; balance: BigNumber }[];
        transaction: TransactionAttributes;
    }): Promise<TransactionInstance> {
        const startTime = Date.now();
        const tokenCount = params.tokens?.length ?? 0;
        this.appLoggerService.log('VendorBlockchain.reclaimBalance called', {
            proxyAddress: params.proxyAddress,
            tokenCount,
            amount: params.transaction.amount,
        });

        if (!params.proxyAddress) {
            throw new VendorProxyAddressRequiredException();
        }
        if (!params.tokens || params.tokens.length === 0) {
            throw new ReclaimTokensMissingException();
        }

        // Validate that token balances match transaction amount
        const totalTokenBalance = params.tokens.reduce((acc, token) => acc.plus(token.balance), new BigNumber(0));
        const transactionAmount = new BigNumber(params.transaction.amount || 0);
        if (params.transaction.amount && !totalTokenBalance.isEqualTo(transactionAmount)) {
            throw new TokenBalanceMismatchException(transactionAmount.toString(), totalTokenBalance.toString());
        }

        const requestedStatus = params.transaction.status;
        const transactionRecord = await this.transactionRepository.create({
            ...params.transaction,
            status: TransactionStatuses.unknown,
            blockchainHash: '0x0',
        });

        const squashed = new TokensSquasher<{ address: Address; balance: BigNumber }>().squash(params.tokens);
        const positiveBalances = squashed.filter((token) => token.balance.isGreaterThan(0));
        if (positiveBalances.length === 0) {
            throw new ReclaimZeroBalanceException();
        }

        // Check actual blockchain balances to ensure vendor has enough tokens
        const tokensToCheck = positiveBalances.map((token) => token.address);
        const actualBalances = await this.tokenService.balanceOfTokensNormalized({
            account: params.proxyAddress,
            tokens: tokensToCheck,
        });

        // Validate that vendor has sufficient balance for each token
        for (let i = 0; i < positiveBalances.length; i++) {
            const requestedBalance = positiveBalances[i].balance;
            const actualBalance = actualBalances[i];
            if (actualBalance.isLessThan(requestedBalance)) {
                throw new BurnAmountExceedsBalanceException(
                    positiveBalances[i].address,
                    requestedBalance.toString(),
                    actualBalance.toString()
                );
            }
        }

        const tokenAddresses: Address[] = [];
        const tokenAmounts: bigint[] = [];

        for (const token of positiveBalances) {
            tokenAddresses.push(token.address);
            tokenAmounts.push(this.blockchainCommonService.convertToBlockchainAmount(token.balance));
        }

        const authorizedSecret = this.blockchainConfigService.getContractAuthorizedSecret();
        if (!authorizedSecret) {
            throw new BlockchainAuthorizedSecretMissingException();
        }

        this.appLoggerService.log('VendorBlockchain.reclaimBalance executing burn', {
            proxyAddress: params.proxyAddress,
            tokenAddresses,
            total: totalTokenBalance.toString(),
        });

        // Create pending token record BEFORE blockchain tx
        await this.blockchainTokenService.createPendingTokenRecord(transactionRecord.id, params.tokens);

        let hash: Hash;
        try {
            hash = await this.tokenService.unload({
                beneficiary: params.proxyAddress,
                tokens: tokenAddresses,
                amounts: tokenAmounts,
                byKey: authorizedSecret,
            });
        } catch (error) {
            await this.blockchainTokenService.updateTokenRecordStatus(transactionRecord.id, 'failed');
            if (error instanceof GasEstimationException || error instanceof NotEnoughFundsException) {
                this.appLoggerService.warn('Gas estimation failed, marking transaction as failed', {
                    transactionId: transactionRecord.id,
                    error: error.message,
                });
                transactionRecord.status = TransactionStatuses.failed;
                transactionRecord.blockchainEvent = error.message;
                await transactionRecord.save();
                this.transactionFailureLoggerService.logTransactionFailedOnGasEstimate(transactionRecord.type);
                return transactionRecord as TransactionInstance;
            }
            throw error;
        }

        await transactionRecord.update({ blockchainHash: hash });

        // Get nonce from transaction
        const nonce = await this.usedNonceService.getUsedNonceFromHash(hash);
        if (nonce !== null) {
            transactionRecord.nonce = nonce?.toString();
        }

        let receiptSuccess = false;
        try {
            const receipt = await this.receiptService.getTransactionReceipt(hash);
            if (receipt) {
                const status = receipt.status as unknown;
                receiptSuccess = status === 'success' || status === 1 || status === BigInt(1);
            } else {
                this.appLoggerService.warn('Receipt not available for reclaim transaction', {
                    transactionId: transactionRecord.id,
                    hash,
                });
            }
        } catch (error) {
            this.appLoggerService.error('Failed to obtain reclaim transaction receipt', {
                transactionId: transactionRecord.id,
                hash,
                error,
            });
        }

        const finalStatus = receiptSuccess
            ? requestedStatus || TransactionStatuses.unknown
            : TransactionStatuses.failed;
        transactionRecord.status = finalStatus;
        transactionRecord.blockchainEvent = receiptSuccess ? 'Burned' : 'Error';
        await transactionRecord.save();

        if (!receiptSuccess) {
            this.transactionFailureLoggerService.logTransactionFailed(transactionRecord.type);
        }

        // Update token record status based on receipt
        await this.blockchainTokenService.updateTokenRecordStatus(
            transactionRecord.id,
            receiptSuccess ? 'outstanding' : 'failed'
        );

        const duration = Date.now() - startTime;
        this.appLoggerService.log('VendorBlockchain.reclaimBalance completed', {
            transactionId: transactionRecord.id,
            hash,
            status: finalStatus,
            receiptSuccess,
            duration,
        });

        return transactionRecord as TransactionInstance;
    }

    async addBalance(params: {
        vendorProxyAddress: Address;
        amount: BigNumber;
        category: string;
        interventionName: string;
        transaction: TransactionAttributes;
    }): Promise<TransactionInstance> {
        const startTime = Date.now();
        const amountString = params.amount.toString();
        this.appLoggerService.log('VendorBlockchain.addBalance called', {
            vendorProxyAddress: params.vendorProxyAddress,
            amount: amountString,
            category: params.category,
            interventionName: params.interventionName,
        });

        const requestedStatus = params.transaction.status;
        const transactionRecord = await this.transactionRepository.create({
            ...params.transaction,
            status: TransactionStatuses.unknown,
            blockchainHash: '0x0',
        });

        const authorizedSecret = this.blockchainConfigService.getContractAuthorizedSecret();
        if (!authorizedSecret) {
            throw new BlockchainAuthorizedSecretMissingException();
        }

        // Create indefinite time token (similar to original addVendorBalance)
        const indefiniteStartDate = new Date();
        indefiniteStartDate.setFullYear(indefiniteStartDate.getFullYear() - 50);
        const indefiniteEndDate = new Date();
        indefiniteEndDate.setFullYear(indefiniteEndDate.getFullYear() + 50);

        const tokenAddress = await this.resolveTokenAddress({
            category: params.category,
            interventionName: params.interventionName,
            startDate: indefiniteStartDate,
            expireDate: indefiniteEndDate,
        });

        // Convert amount to blockchain units
        const blockchainAmount = this.blockchainCommonService.convertToBlockchainAmount(params.amount);

        this.appLoggerService.log('Executing vendor balance addition', {
            vendorAddress: params.vendorProxyAddress,
            token: tokenAddress,
            amount: blockchainAmount.toString(),
        });

        let hash: Hash;
        try {
            hash = await this.organizationAbiService.mint({
                token: tokenAddress,
                beneficiaries: [params.vendorProxyAddress],
                amounts: [blockchainAmount],
                byKey: authorizedSecret,
            });
        } catch (error) {
            if (error instanceof GasEstimationException || error instanceof NotEnoughFundsException) {
                this.appLoggerService.warn('Gas estimation failed, marking transaction as failed', {
                    transactionId: transactionRecord.id,
                    error: error.message,
                });
                transactionRecord.status = TransactionStatuses.failed;
                transactionRecord.blockchainEvent = error.message;
                await transactionRecord.save();
                this.transactionFailureLoggerService.logTransactionFailedOnGasEstimate(transactionRecord.type);
                return transactionRecord as TransactionInstance;
            }
            throw error;
        }

        await transactionRecord.update({ blockchainHash: hash });

        // Get nonce from transaction
        const nonceAddBalance = await this.usedNonceService.getUsedNonceFromHash(hash);
        if (nonceAddBalance !== null) {
            transactionRecord.nonce = nonceAddBalance?.toString();
        }

        let receiptSuccess = false;
        try {
            const receipt = await this.receiptService.getTransactionReceipt(hash);
            if (receipt) {
                const status = receipt.status as unknown;
                receiptSuccess = status === 'success' || status === 1 || status === BigInt(1);
            } else {
                this.appLoggerService.warn('Receipt not available for addBalance transaction', {
                    transactionId: transactionRecord.id,
                    hash,
                });
            }
        } catch (error) {
            this.appLoggerService.error('Failed to obtain addBalance transaction receipt', {
                transactionId: transactionRecord.id,
                hash,
                error,
            });
        }

        const finalStatus = receiptSuccess
            ? requestedStatus || TransactionStatuses.unknown
            : TransactionStatuses.failed;
        transactionRecord.status = finalStatus;
        transactionRecord.blockchainEvent = receiptSuccess ? 'Minted' : 'Error';
        await transactionRecord.save();

        if (!receiptSuccess) {
            this.transactionFailureLoggerService.logTransactionFailed(transactionRecord.type);
        }

        const duration = Date.now() - startTime;
        this.appLoggerService.log('VendorBlockchain.addBalance completed', {
            transactionId: transactionRecord.id,
            hash,
            status: finalStatus,
            receiptSuccess,
            duration,
        });

        return transactionRecord as TransactionInstance;
    }

    private async resolveTokenAddress(params: {
        category: string;
        interventionName: string;
        startDate: Date;
        expireDate: Date;
    }): Promise<Address> {
        this.appLoggerService.debug('VendorBlockchain.resolveTokenAddress called');

        // Try to find existing token (vendor service doesn't use limitation key override)
        const existingToken = await this.tokenService.findTokenInDb({
            category: params.category,
            interventionName: params.interventionName,
            startDate: params.startDate,
            expireDate: params.expireDate,
        });

        if (existingToken) {
            this.appLoggerService.log('Using existing token', { address: existingToken.address });
            return existingToken.address as Address;
        }

        // Deploy new token if it doesn't exist
        this.appLoggerService.log('Deploying new token for vendor balance');
        const authorizedSecret = this.blockchainConfigService.getContractAuthorizedSecret();
        if (!authorizedSecret) {
            throw new BlockchainAuthorizedSecretMissingException();
        }

        const result = await this.tokenService.deployNewExpiringToken({
            category: params.category,
            interventionName: params.interventionName,
            startDate: params.startDate,
            expireDate: params.expireDate,
            byKey: authorizedSecret,
        });

        this.appLoggerService.log('New token deployed for vendor balance', { address: result.address });
        return result.address;
    }
}
