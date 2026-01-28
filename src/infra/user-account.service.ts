import { Injectable } from '@nestjs/common';
import type { Address, Abi } from 'viem';
import { createPublicClient, http, keccak256, toBytes, parseEventLogs } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { InjectModel } from '@nestjs/sequelize';

import Crypto from '../../../crypto';
import { InjectLogger } from '../../app-logger/app-logger.decorator';
import { AppLoggerService } from '../../app-logger/app-logger.service';
import { BlockchainConfigService } from './blockchain-config.service';
import { WalletService } from './wallet.service';
import { OrganizationAbiService } from '../abi/organization-abi.service';
import { CommonService } from './common.service';
import { AccountCreationData } from '../blockchain.types';
import { ReceiptService } from './receipt.service';
import { TransactionFailedException } from '../exception/transaction-failed.exception';
import { proxyWalletAbi, organizationAbi } from '../generated-abi';
import {
    FailedBeneficiaryReauthorization,
    FailedBeneficiaryReauthorizationStatus,
} from '../../../models/failed-beneficiary-reauthorization.entity';
import { DatabaseTransactionReceipt } from '../../../models/transactionReceipt.entity';

@Injectable()
export class UserAccountService {
    constructor(
        @InjectLogger(UserAccountService.name)
        private readonly appLoggerService: AppLoggerService,
        private readonly blockchainConfigService: BlockchainConfigService,
        private readonly walletService: WalletService,
        private readonly organizationAbiService: OrganizationAbiService,
        private readonly receiptService: ReceiptService,
        private readonly blockchainCommonService: CommonService,
        @InjectModel(FailedBeneficiaryReauthorization)
        private readonly failedBeneficiaryReauthorizationRepository: typeof FailedBeneficiaryReauthorization,
        @InjectModel(DatabaseTransactionReceipt)
        private readonly databaseTransactionReceiptRepository: typeof DatabaseTransactionReceipt
    ) {}

    async prepareAccountData(): Promise<AccountCreationData> {
        this.appLoggerService.debug('UserAccount.prepareAccountData called');
        try {
            const privateKey = generatePrivateKey();
            const account = privateKeyToAccount(privateKey);
            const crypto = new Crypto(this.blockchainConfigService.getCryptoKey());

            const { ciphertext, iv } = crypto.encryptText(privateKey);

            const result = {
                blockchainAddress: account.address as `0x${string}`,
                privateKeyEncrypted: ciphertext,
                initializationVector: iv,
            };
            this.appLoggerService.debug('UserAccount.prepareAccountData result', {
                blockchainAddress: result.blockchainAddress,
            });

            // Auto-fund account if configured (for Anvil in tests)
            if (this.blockchainConfigService.shouldAutoFundAccounts()) {
                await this.fundAccountIfNeeded(result.blockchainAddress);
            }

            return result;
        } catch (error) {
            this.appLoggerService.error('Error while preparing account data', {
                error,
                errorMessage: error?.message || String(error),
            });
            throw error;
        }
    }

    /**
     * Fund an account using Anvil's anvil_setBalance RPC method.
     * This is necessary for Anvil because randomly generated accounts start with 0 ETH,
     * which causes gas estimation to fail. Uses instant balance setting (no transaction needed).
     * Only called when blockchain.autoFundAccounts is true (test environments with Anvil).
     */
    private async fundAccountIfNeeded(address: Address): Promise<void> {
        const rpcUrl = this.blockchainConfigService.getParityUrl();
        const publicClient = createPublicClient({
            transport: http(rpcUrl),
        });

        // Use Anvil's anvil_setBalance for instant funding (no transaction needed)
        const balance = BigInt(100) * BigInt(10 ** 18); // 100 ETH in wei
        await publicClient.request({
            method: 'anvil_setBalance' as any,
            params: [address, `0x${balance.toString(16)}`] as any,
        });

        this.appLoggerService.debug('Set account balance to 100 ETH using anvil_setBalance', {
            address,
        });
    }

    async assignProxyWallet(user: any, role: 'VENDOR' | 'BENEFICIARY'): Promise<Address> {
        this.appLoggerService.debug('UserAccount.assignProxyWallet called', { role, userId: user.id });
        const proxy = await this.walletService.deployNewProxyWallet(role);
        user.proxyContractAddress = proxy;
        if (typeof user.save === 'function') {
            await user.save();
        }
        this.appLoggerService.log('UserAccount.assignProxyWallet result', { role, userId: user.id, proxy });
        return proxy;
    }

    private async markReceiptForRetention(hash: Address): Promise<void> {
        try {
            await this.databaseTransactionReceiptRepository.update(
                { retain: true },
                { where: { transactionHash: hash } }
            );
            this.appLoggerService.log('Marked receipt for retention', { hash });
        } catch (error) {
            this.appLoggerService.error('Failed to mark receipt for retention', {
                hash,
                error: error?.message || String(error),
            });
        }
    }

    private async validateTransactionReceipt(
        hash: Address,
        operationType: string,
        context: Record<string, unknown>,
        abi?: Abi,
        expectedEventName?: string
    ) {
        const receipt = await this.receiptService.getTransactionReceipt(hash);

        if (!receipt) {
            this.appLoggerService.error(`${operationType} receipt not available`, {
                hash,
                operation: operationType,
                ...context,
            });
            const error = new TransactionFailedException(operationType, hash, 'no receipt');
            await this.handleAuthorizationFailure(context, error);
            return null;
        }

        if (receipt.status !== 'success') {
            this.appLoggerService.error(`${operationType} transaction failed on blockchain`, {
                hash,
                status: receipt.status,
                operation: operationType,
                ...context,
            });
            await this.markReceiptForRetention(hash);
            const error = new TransactionFailedException(operationType, hash, receipt.status);
            await this.handleAuthorizationFailure(context, error);
            return null;
        }

        // Decode and validate events
        if (abi && receipt.logs.length > 0) {
            try {
                const decodedEvents = parseEventLogs({
                    abi,
                    logs: receipt.logs,
                });

                this.appLoggerService.log(`${operationType} decoded events`, {
                    hash,
                    operation: operationType,
                    eventsCount: decodedEvents.length,
                    events: decodedEvents.map((event) => ({
                        eventName: event.eventName,
                        args: event.args,
                    })),
                    context,
                });

                // Validate expected event is present
                if (expectedEventName) {
                    const hasExpectedEvent = decodedEvents.some((e) => e.eventName === expectedEventName);
                    if (!hasExpectedEvent) {
                        this.appLoggerService.error(`${operationType} missing expected event`, {
                            hash,
                            expectedEvent: expectedEventName,
                            actualEvents: decodedEvents.map((e) => e.eventName),
                            operation: operationType,
                            ...context,
                        });
                        const error = new TransactionFailedException(
                            operationType,
                            hash,
                            `missing ${expectedEventName} event`
                        );
                        await this.handleAuthorizationFailure(context, error);
                        return null;
                    }
                }
            } catch (error) {
                // Re-throw if it's already our custom exception
                if (error instanceof TransactionFailedException) {
                    throw error;
                }
                this.appLoggerService.error(`Failed to decode events for ${operationType}`, {
                    hash,
                    operation: operationType,
                    error: error?.message || String(error),
                    logsCount: receipt.logs.length,
                });
            }
        }

        return receipt;
    }

    private async handleAuthorizationFailure(
        context: Record<string, unknown>,
        error: TransactionFailedException
    ): Promise<void> {
        const beneficiaryId = context.beneficiaryId as string | undefined;
        const shouldQueue = beneficiaryId && this.blockchainConfigService.shouldQueueFailedAuthorizations();

        if (!shouldQueue) {
            throw error;
        }

        try {
            const existingRecord = await this.failedBeneficiaryReauthorizationRepository.findOne({
                where: {
                    beneficiaryId,
                    status: FailedBeneficiaryReauthorizationStatus.PENDING,
                },
            });

            if (existingRecord) {
                this.appLoggerService.debug('Pending reauthorization record already exists', { beneficiaryId });
                return;
            }

            await this.failedBeneficiaryReauthorizationRepository.create({
                id: crypto.randomUUID(),
                beneficiaryId,
                status: FailedBeneficiaryReauthorizationStatus.PENDING,
                errorMessage: error.message,
            });

            this.appLoggerService.log('Queued failed authorization for retry', { beneficiaryId });
        } catch (queueError) {
            this.appLoggerService.error('Failed to queue authorization for retry', {
                beneficiaryId,
                error: queueError,
            });
            throw error;
        }
    }

    async authorize(params: {
        proxyContractAddress: Address;
        blockchainAddress: Address;
        role: 'VENDOR' | 'BENEFICIARY';
        beneficiaryId?: string;
    }) {
        this.appLoggerService.debug('UserAccount.authorize called', {
            role: params.role,
            proxyContractAddress: params.proxyContractAddress,
            blockchainAddress: params.blockchainAddress,
            beneficiaryId: params.beneficiaryId,
        });
        const organizationAddress = this.blockchainConfigService.getContractAddress() as Address;
        const ownerKey = this.blockchainCommonService.getAuthorizedSecret();

        const proxyAuthHash = await this.walletService.authorizeProxy(
            params.proxyContractAddress,
            organizationAddress,
            params.blockchainAddress,
            ownerKey
        );

        const proxyAuthReceipt = await this.validateTransactionReceipt(
            proxyAuthHash,
            'ProxyAuthorization',
            {
                role: params.role,
                proxyContractAddress: params.proxyContractAddress,
                beneficiaryId: params.beneficiaryId,
            },
            proxyWalletAbi,
            'Authorized'
        );

        if (!proxyAuthReceipt) {
            return null;
        }

        this.appLoggerService.debug('Proxy authorization completed successfully', {
            role: params.role,
            hash: proxyAuthHash,
        });

        const roleHash = keccak256(toBytes(params.role)) as `0x${string}`;
        const roleAssignmentHash = await this.organizationAbiService.adjustUserRole({
            account: params.proxyContractAddress,
            roleHash,
            byKey: ownerKey,
        });

        const roleAssignmentReceipt = await this.validateTransactionReceipt(
            roleAssignmentHash,
            'RoleAssignment',
            {
                role: params.role,
                proxyContractAddress: params.proxyContractAddress,
                beneficiaryId: params.beneficiaryId,
            },
            organizationAbi,
            'RoleAdjusted'
        );

        if (!roleAssignmentReceipt) {
            return null;
        }

        this.appLoggerService.log('UserAccount.authorize completed successfully', {
            role: params.role,
            proxyAuthHash,
            roleAssignmentHash,
            proxyContractAddress: params.proxyContractAddress,
        });

        return roleAssignmentReceipt;
    }
}
