import { Injectable } from '@nestjs/common';
import type { Address, Hash } from 'viem';
import { keccak256, toHex } from 'viem';
import { InjectModel } from '@nestjs/sequelize';
import type { Transaction } from 'sequelize';

import Crypto from '../../../crypto';
import { AppLoggerService } from '../../app-logger/app-logger.service';
import { WalletService } from '../infra/wallet.service';
import { TokenService } from '../infra/token.service';
import { BigNumber } from '../../../utils/bigNumber';
import { InjectLogger } from '../../app-logger/app-logger.decorator';
import { BeneficiaryAttributes, BeneficiaryInstance } from '../../../models/beneficiary';
import { InjectClassicModel } from '../../app-config/database.providers';
import { classicModelsAliases } from '../../../models';
import {
    AmountTokenType,
    AmountTokenTypes,
    TransactionAttributes,
    TransactionInstance,
    TransactionModel,
    TransactionStatuses,
} from '../../../models/transaction';
import { Beneficiary } from '../../../models/beneficiary.entity';
import { VendorModel } from '../../../models/vendor';
import { StatusTransitions } from '../../../models/statusTransition';
import { TransactionTokens } from '../../../models/transaction-tokens.entity';
import { BlockchainConfigService } from '../infra/blockchain-config.service';
import { CommonService } from '../infra/common.service';
import { UserAccountService } from '../infra/user-account.service';
import { TokensForTransfer } from '../tokens/tokens-for-transfer';
import { TokensSquasher } from '../tokens/tokens-squasher';
import { TransactionAmountMissingException } from '../exception/transaction-amount-missing.exception';
import { VendorNotPresentException } from '../exception/vendor-not-present.exception';
import { VendorProxyAddressMissingException } from '../exception/vendor-proxy-address-missing.exception';
import { BeneficiaryNotPresentException } from '../exception/beneficiary-not-present.exception';
import { BeneficiaryProxyAddressMissingException } from '../exception/beneficiary-proxy-address-missing.exception';
import { BeneficiaryPrivateKeyMissingException } from '../exception/beneficiary-private-key-missing.exception';
import { BeneficiaryInitializationVectorMissingException } from '../exception/beneficiary-initialization-vector-missing.exception';
import { TokensSelectionException } from '../exception/tokens-selection.exception';
import { TokenBalanceMismatchException } from '../exception/token-balance-mismatch.exception';
import { GasEstimationException } from '../exception/gas-estimation.exception';
import { NotEnoughFundsException } from '../exception/not-enough-funds.exception';
import { OrganizationContractAddressMissingException } from '../exception/organization-contract-address-missing.exception';
import { TransactionIdentifierMissingAfterCreationException } from '../exception/transaction-identifier-missing.exception';
import {
    Balance,
    BalanceEntry,
    BalanceTokenType,
    ExpirationTokenType,
    ExpirationTokenTypes,
    TokenContract,
    TokenContractWithBalance,
} from '../blockchain.types';
import { UsedNonceService } from '../infra/used-nonce.service';
import { AppConfigService } from '../../app-config/app-config.service';
import { BlockchainTokenService } from './blockchain-token.service';
import { ReceiptService } from '../infra/receipt.service';
import { TransactionFailureLoggerService } from '../infra/transaction-failure-logger.service';
import { TokenUsed } from '../tokens/token.types';
import { ProxyWalletAbiService } from '../abi/proxy-wallet-abi.service';

const BENEFICIARY_ROLE = 'BENEFICIARY';

@Injectable()
export class BlockchainBeneficiaryService {
    constructor(
        @InjectLogger(BlockchainBeneficiaryService.name)
        private readonly appLoggerService: AppLoggerService,
        private readonly walletService: WalletService,
        private readonly tokenService: TokenService,
        private readonly usedNonceService: UsedNonceService,
        private readonly appConfigService: AppConfigService,
        private readonly blockchainConfigService: BlockchainConfigService,
        private readonly blockchainCommonService: CommonService,
        private readonly receiptService: ReceiptService,
        private readonly userAccountService: UserAccountService,
        private readonly proxyWalletAbiService: ProxyWalletAbiService,
        @InjectClassicModel(classicModelsAliases.Transaction)
        private readonly transactionRepository: TransactionModel,
        @InjectClassicModel(classicModelsAliases.Vendor)
        private readonly vendorRepository: VendorModel,
        @InjectModel(Beneficiary)
        private readonly beneficiaryRepository: typeof Beneficiary,
        @InjectModel(TransactionTokens)
        private readonly transactionTokensRepository: typeof TransactionTokens,
        private readonly transactionFailureLoggerService: TransactionFailureLoggerService
    ) {}

    async getBalance(
        beneficiaryProxyAddress: Address,
        entitlements?: string[],
        blockNumber?: bigint
    ): Promise<Balance> {
        const startTime = Date.now();
        this.appLoggerService.debug('Beneficiary.getBalance called', {
            beneficiaryProxyAddress,
            entitlements,
            blockNumber,
        });
        const balance = await this.walletService.getBalance(beneficiaryProxyAddress, blockNumber);
        const duration = Date.now() - startTime;
        const totalBalance = balance.toString();
        this.appLoggerService.debug('Beneficiary.getBalance completed', {
            beneficiaryProxyAddress,
            totalBalance,
            duration,
        });
        return balance;
    }

    async getTokensWithBalance(
        beneficiaryProxyAddress: Address,
        categories?: string[],
        expirationTokenType: ExpirationTokenType = ExpirationTokenTypes.all
    ): Promise<{ category: string; tokens: TokenContractWithBalance[] }[]> {
        const startTime = Date.now();
        this.appLoggerService.debug('Beneficiary.getTokensWithBalance called', {
            beneficiaryProxyAddress,
            categories,
            expirationTokenType,
        });
        const result = await this.walletService.getTokensWithBalance(
            beneficiaryProxyAddress,
            categories,
            expirationTokenType
        );
        const duration = Date.now() - startTime;
        const categoriesCount = result.length;
        this.appLoggerService.debug('Beneficiary.getTokensWithBalance completed', {
            beneficiaryProxyAddress,
            categoriesCount,
            duration,
        });
        return result;
    }

    async createAccount(attributes: BeneficiaryAttributes, transaction?: Transaction): Promise<any> {
        const startTime = Date.now();
        this.appLoggerService.debug('BeneficiaryBlockchain.createVendorAccount called');
        try {
            const accountData = await this.userAccountService.prepareAccountData();

            attributes.blockchainAddress = accountData.blockchainAddress;
            attributes.privateKeyEncrypted = accountData.privateKeyEncrypted;
            attributes.initializationVector = accountData.initializationVector;

            const beneficiary = await this.beneficiaryRepository.create({ ...attributes }, { transaction });
            const duration = Date.now() - startTime;
            this.appLoggerService.log('BeneficiaryBlockchain.createVendorAccount completed', {
                beneficiaryId: beneficiary.id,
                blockchainAddress: beneficiary.blockchainAddress,
                duration,
            });
            return beneficiary;
        } catch (error) {
            const duration = Date.now() - startTime;
            const errorMessage = error?.message || String(error);
            this.appLoggerService.error('Error while creating beneficiary', {
                beneficiaryId: attributes.id,
                blockchainAddress: attributes.blockchainAddress,
                error,
                errorMessage,
                duration,
            });
            throw error;
        }
    }

    async assignProxyWallet(beneficiary: BeneficiaryInstance): Promise<Address> {
        const startTime = Date.now();
        this.appLoggerService.debug('BeneficiaryBlockchain.assignProxyWallet called');
        const proxyAddress = await this.userAccountService.assignProxyWallet(beneficiary, BENEFICIARY_ROLE);
        const duration = Date.now() - startTime;
        this.appLoggerService.log('BeneficiaryBlockchain.assignProxyWallet completed', {
            beneficiaryId: beneficiary.id,
            proxyAddress,
            duration,
        });
        return proxyAddress;
    }

    async authorize(params: { proxyContractAddress: Address; blockchainAddress: Address; beneficiaryId?: string }) {
        const startTime = Date.now();
        this.appLoggerService.debug('BeneficiaryBlockchain.authorize called', {
            beneficiaryId: params.beneficiaryId,
        });
        const result = await this.userAccountService.authorize({
            proxyContractAddress: params.proxyContractAddress,
            blockchainAddress: params.blockchainAddress,
            role: BENEFICIARY_ROLE,
            beneficiaryId: params.beneficiaryId,
        });
        const duration = Date.now() - startTime;
        this.appLoggerService.log('BeneficiaryBlockchain.authorize completed', {
            proxyContractAddress: params.proxyContractAddress,
            beneficiaryId: params.beneficiaryId,
            duration,
        });
        return result;
    }

    async isAuthorized(params: { proxy: Address; owner: Address }): Promise<boolean> {
        const startTime = Date.now();
        this.appLoggerService.debug('BeneficiaryBlockchain.isAuthorized called', {
            proxy: params.proxy,
            owner: params.owner,
        });
        const organizationAddress = this.blockchainConfigService.getContractAddress() as Address;
        const result = await this.proxyWalletAbiService.isAuthorized({
            proxy: params.proxy,
            organization: organizationAddress,
            owner: params.owner,
        });
        const duration = Date.now() - startTime;
        this.appLoggerService.debug('BeneficiaryBlockchain.isAuthorized result', {
            proxy: params.proxy,
            owner: params.owner,
            isAuthorized: result,
            duration,
        });
        return result;
    }

    async spendInBlockchain(params: {
        beneficiaryProxy: Address;
        orgAddress: Address;
        vendorProxy: Address;
        txId: `0x${string}`;
        tokens: Address[];
        amounts: bigint[];
        beneficiaryKey: string;
    }): Promise<Hash> {
        const startTime = Date.now();
        const tokensCount = params.tokens.length;
        this.appLoggerService.debug('Beneficiary.spendInBlockchain called', {
            beneficiaryProxy: params.beneficiaryProxy,
            vendorProxy: params.vendorProxy,
            txId: params.txId,
            tokensCount,
        });
        const data = this.tokenService.buildTransferCalldata({
            txId: params.txId,
            receiver: params.vendorProxy,
            tokens: params.tokens,
            amounts: params.amounts,
        });
        const hash = await this.walletService.execute(
            params.beneficiaryProxy,
            params.orgAddress,
            data as `0x${string}`,
            params.beneficiaryKey
        );
        const duration = Date.now() - startTime;
        this.appLoggerService.log('Beneficiary.spendInBlockchain completed', {
            hash,
            txId: params.txId,
            duration,
        });
        return hash;
    }

    async spend(
        createTransactionParam: TransactionAttributes,
        tokens: { address: Address; balance: BigNumber }[] = []
    ): Promise<TransactionInstance> {
        const startTime = Date.now();
        const tokensCount = tokens.length;
        this.appLoggerService.log('BeneficiaryBlockchain.spend called', {
            senderId: createTransactionParam.senderId,
            receiverId: createTransactionParam.receiverId,
            amount: createTransactionParam.amount,
            category: createTransactionParam.category,
            tokensCount,
        });

        if (!createTransactionParam.amount) {
            throw new TransactionAmountMissingException();
        }

        const vendor = await this.vendorRepository.findByPk(createTransactionParam.receiverId);
        if (!vendor) {
            throw new VendorNotPresentException(createTransactionParam.receiverId);
        }
        if (!vendor.proxyContractAddress) {
            throw new VendorProxyAddressMissingException(vendor.id);
        }

        const beneficiary = await this.beneficiaryRepository.findByPk(createTransactionParam.senderId);
        if (!beneficiary) {
            throw new BeneficiaryNotPresentException(createTransactionParam.senderId);
        }
        if (!beneficiary.proxyContractAddress) {
            throw new BeneficiaryProxyAddressMissingException(beneficiary.id);
        }
        if (!beneficiary.privateKeyEncrypted) {
            throw new BeneficiaryPrivateKeyMissingException(beneficiary.id);
        }

        const requestedStatus = createTransactionParam.status;
        const transaction = await this.transactionRepository.create({
            ...createTransactionParam,
            status: TransactionStatuses.unknown,
            blockchainHash: '0x0',
        });
        await transaction.reload();

        const crypto = new Crypto(this.blockchainConfigService.getCryptoKey());
        if (!beneficiary.initializationVector) {
            const { ciphertext, iv } = crypto.__exchange_IV(
                beneficiary.privateKeyEncrypted,
                this.blockchainConfigService.getCryptoIv()
            );
            await beneficiary.update({ privateKeyEncrypted: ciphertext, initializationVector: iv });
            await beneficiary.reload();
        }
        if (!beneficiary.initializationVector) {
            throw new BeneficiaryInitializationVectorMissingException(beneficiary.id);
        }
        const beneficiaryKey = crypto.decryptText(beneficiary.privateKeyEncrypted, beneficiary.initializationVector);

        const targetAmount = new BigNumber(createTransactionParam.amount);
        let tokensToUse = tokens;
        if (!tokensToUse || tokensToUse.length === 0) {
            const fetched = await this.tokenService.getWithBalance(
                createTransactionParam.category,
                beneficiary.proxyContractAddress as Address,
                ExpirationTokenTypes.active,
                AmountTokenTypes.positive
            );
            const candidateTokens = fetched.map((token) => ({
                address: token.address as Address,
                balance: token.balance,
            }));
            tokensToUse = new TokensForTransfer().select(targetAmount, candidateTokens, []);
        }

        if (!tokensToUse || tokensToUse.length === 0) {
            throw new TokensSelectionException('Unable to select tokens for spend transaction');
        }

        const selectedTokensCount = tokensToUse.length;
        const selectedTotalBalance = tokensToUse.reduce((sum, t) => sum.plus(t.balance), new BigNumber(0)).toString();
        this.appLoggerService.log('Tokens selected for spend', {
            tokensCount: selectedTokensCount,
            totalBalance: selectedTotalBalance,
        });

        const squashedTokens = new TokensSquasher<{ address: Address; balance: BigNumber }>().squash(tokensToUse);
        const totalBalance = squashedTokens.reduce((acc, token) => acc.plus(token.balance), new BigNumber(0));
        if (!totalBalance.isEqualTo(targetAmount)) {
            throw new TokenBalanceMismatchException(targetAmount.toString(), totalBalance.toString());
        }

        const tokenAddresses: Address[] = [];
        const tokenAmounts: bigint[] = [];

        for (const token of squashedTokens) {
            tokenAddresses.push(token.address);
            tokenAmounts.push(this.blockchainCommonService.convertToBlockchainAmount(token.balance));
        }

        const txId = this.generateTxId(transaction, targetAmount);
        transaction.txId = txId;
        await transaction.update({ txId });

        const organizationAddress = this.blockchainConfigService.getContractAddress();
        if (!organizationAddress) {
            throw new OrganizationContractAddressMissingException();
        }

        let hash: Hash;
        try {
            hash = await this.spendInBlockchain({
                beneficiaryProxy: beneficiary.proxyContractAddress as Address,
                orgAddress: organizationAddress as Address,
                vendorProxy: vendor.proxyContractAddress as Address,
                txId: txId,
                tokens: tokenAddresses,
                amounts: tokenAmounts,
                beneficiaryKey,
            });
        } catch (error) {
            if (error instanceof GasEstimationException || error instanceof NotEnoughFundsException) {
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
            throw error;
        }

        transaction.blockchainHash = hash;

        // Get nonce from transaction
        const nonce = await this.usedNonceService.getUsedNonceFromHash(hash);
        if (nonce !== null) {
            transaction.nonce = nonce?.toString();
        }

        await transaction.save();

        let receiptSuccess = false;
        try {
            const receipt = await this.receiptService.getTransactionReceipt(hash);
            if (receipt) {
                const status = receipt.status as unknown;
                receiptSuccess = status === 'success' || status === 1 || status === BigInt(1);
            } else {
                this.appLoggerService.warn('Receipt not available for spend transaction', {
                    transactionId: transaction.id,
                    hash,
                });
            }
        } catch (error) {
            this.appLoggerService.error('Failed to fetch spend transaction receipt', {
                transactionId: transaction.id,
                hash,
                error,
            });
        }

        const transitions = new StatusTransitions(transaction);
        const finalStatus = receiptSuccess
            ? requestedStatus || TransactionStatuses.unknown
            : TransactionStatuses.failed;
        transitions.transitionTo(finalStatus);
        transaction.blockchainEvent = receiptSuccess ? 'Transfer' : 'Error';
        await transaction.save();

        if (!receiptSuccess) {
            this.transactionFailureLoggerService.logTransactionFailed(transaction.type);
        }

        if (!transaction.id) {
            throw new TransactionIdentifierMissingAfterCreationException();
        }

        const tokenRecords = squashedTokens.map(
            (token) => ({ address: token.address, balance: token.balance }) as TokenUsed
        );
        await this.transactionTokensRepository.create({
            transactionNumber: transaction.id,
            originalTxId: txId,
            tokens: tokenRecords,
            status: receiptSuccess ? 'outstanding' : 'failed',
        });

        const duration = Date.now() - startTime;
        this.appLoggerService.log('BeneficiaryBlockchain.spend completed', {
            transactionId: transaction.id,
            hash,
            status: finalStatus,
            receiptSuccess,
            txId,
            duration,
        });

        return transaction;
    }

    async getBalancesForTokens(params: { beneficiary: Address; tokens: Address[] }): Promise<BigNumber[]> {
        const startTime = Date.now();
        const tokensCount = params.tokens.length;
        this.appLoggerService.debug('Beneficiary.getBalancesForTokens called', {
            beneficiary: params.beneficiary,
            tokensCount,
        });
        const balances = await this.tokenService.balanceOfTokensNormalized({
            account: params.beneficiary,
            tokens: params.tokens,
        });
        const duration = Date.now() - startTime;
        const balancesCount = balances.length;
        this.appLoggerService.debug('Beneficiary.getBalancesForTokens completed', {
            beneficiary: params.beneficiary,
            balancesCount,
            duration,
        });
        return balances;
    }

    private generateTxId(transaction: TransactionInstance, amount: BigNumber): `0x${string}` {
        const createdAtRaw =
            (typeof transaction.get === 'function'
                ? (transaction.get('created_at') as Date | string | undefined)
                : undefined) ??
            transaction.created_at ??
            new Date();
        const createdAtIso =
            createdAtRaw instanceof Date ? createdAtRaw.toISOString() : new Date(createdAtRaw).toISOString();
        const payload = `${transaction.id ?? ''};${createdAtIso};${transaction.receiverId ?? ''};${transaction.senderId ?? ''};${amount.toString()};`;
        return keccak256(toHex(payload)) as `0x${string}`;
    }

    public async getTokenContractsWithBalance(
        tokens: TokenContract[],
        beneficiary: Address,
        amountType: AmountTokenType = AmountTokenTypes.all,
        blockNumber?: bigint
    ): Promise<TokenContractWithBalance[]> {
        return this.tokenService.getTokensBalance(tokens, beneficiary, amountType, blockNumber);
    }

    prepareBalanceWithTokenTypeFromTokenClusters(params: {
        beneficiaryProxyAddress: Address;
        categories: string[];
        date: Date;
        tokensInfos: { category: string; tokens: TokenContractWithBalance[] }[];
    }): BalanceTokenType {
        const currency = this.appConfigService.getCurrencyConfig();

        const prepareEmptyBalance = (categories: string[]): Balance => {
            return new Balance(
                params.beneficiaryProxyAddress,
                categories.map((category) => new BalanceEntry(category, new BigNumber(0), currency))
            );
        };

        const resultObject: BalanceTokenType = {
            active: prepareEmptyBalance(params.categories),
            all: prepareEmptyBalance(params.categories),
            inactive: prepareEmptyBalance(params.categories),
            expired: prepareEmptyBalance(params.categories),
            future: prepareEmptyBalance(params.categories),
        };

        params.tokensInfos.forEach((clusterInfo) => {
            const entitlementForCategory = resultObject.all.entitlements.find(
                (ent) => ent.category === clusterInfo.category
            );
            const expiredEntitlementForCategory = resultObject.expired.entitlements.find(
                (ent) => ent.category === clusterInfo.category
            );
            const futureEntitlementForCategory = resultObject.future.entitlements.find(
                (ent) => ent.category === clusterInfo.category
            );
            const inactiveEntitlementForCategory = resultObject.inactive.entitlements.find(
                (ent) => ent.category === clusterInfo.category
            );
            const activeEntitlementForCategory = resultObject.active.entitlements.find(
                (ent) => ent.category === clusterInfo.category
            );

            clusterInfo.tokens.forEach((token) => {
                const expiredToken = BlockchainTokenService.isTokenExpired(params.date, token);
                const futureToken = BlockchainTokenService.isTokenFuture(params.date, token);

                if (expiredToken) {
                    expiredEntitlementForCategory.value = expiredEntitlementForCategory.value.plus(token.balance);
                } else if (futureToken) {
                    futureEntitlementForCategory.value = futureEntitlementForCategory.value.plus(token.balance);
                }

                if (expiredToken || futureToken) {
                    inactiveEntitlementForCategory.value = inactiveEntitlementForCategory.value.plus(token.balance);
                } else {
                    activeEntitlementForCategory.value = activeEntitlementForCategory.value.plus(token.balance);
                }
                entitlementForCategory.value = entitlementForCategory.value.plus(token.balance);
            });
        });

        return resultObject;
    }

    async getAllBalanceWithTokenType(params: {
        beneficiaryProxyAddress: Address;
        categories: string[];
        date: Date;
    }): Promise<BalanceTokenType> {
        this.appLoggerService.debug('Beneficiary.getAllBalanceWithTokenType called', {
            beneficiaryProxyAddress: params.beneficiaryProxyAddress,
            categories: params.categories,
        });

        const tokensInfos = await this.getTokensWithBalance(
            params.beneficiaryProxyAddress,
            params.categories,
            ExpirationTokenTypes.all
        );

        return this.prepareBalanceWithTokenTypeFromTokenClusters({
            beneficiaryProxyAddress: params.beneficiaryProxyAddress,
            categories: params.categories,
            date: params.date,
            tokensInfos,
        });
    }
}
