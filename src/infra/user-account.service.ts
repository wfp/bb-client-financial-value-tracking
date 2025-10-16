import { Injectable } from '@nestjs/common';
import type { Address } from 'viem';
import { keccak256, toBytes } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

import Crypto from '../../../crypto';
import { InjectLogger } from '../../app-logger/app-logger.decorator';
import { AppLoggerService } from '../../app-logger/app-logger.service';
import { BlockchainConfigService } from './blockchain-config.service';
import { WalletService } from './wallet.service';
import { OrganizationAbiService } from '../abi/organization-abi.service';
import { CommonService } from './common.service';
import { AccountCreationData } from '../blockchain.types';
import { ReceiptService } from './receipt.service';

@Injectable()
export class UserAccountService {
    constructor(
        @InjectLogger(UserAccountService.name)
        private readonly appLoggerService: AppLoggerService,
        private readonly blockchainConfigService: BlockchainConfigService,
        private readonly walletService: WalletService,
        private readonly organizationAbiService: OrganizationAbiService,
        private readonly receiptService: ReceiptService,
        private readonly blockchainCommonService: CommonService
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
            return result;
        } catch (error) {
            this.appLoggerService.error('Error while preparing account data', {
                error,
                errorMessage: error?.message || String(error),
            });
            throw error;
        }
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

    async authorize(params: {
        proxyContractAddress: Address;
        blockchainAddress: Address;
        role: 'VENDOR' | 'BENEFICIARY';
    }) {
        this.appLoggerService.debug('UserAccount.authorize called', {
            role: params.role,
            proxyContractAddress: params.proxyContractAddress,
            blockchainAddress: params.blockchainAddress,
        });
        const organizationAddress = this.blockchainConfigService.getContractAddress() as Address;
        const ownerKey = this.blockchainCommonService.getAuthorizedSecret();

        await this.walletService.authorizeProxy(
            params.proxyContractAddress,
            organizationAddress,
            params.blockchainAddress,
            ownerKey
        );

        const roleHash = keccak256(toBytes(params.role)) as `0x${string}`;
        const txHash = await this.organizationAbiService.adjustUserRole({
            account: params.proxyContractAddress,
            roleHash,
            byKey: ownerKey,
        });

        const receipt = await this.receiptService.getTransactionReceipt(txHash);
        this.appLoggerService.log('UserAccount.authorize result', {
            role: params.role,
            txHash,
            receiptStatus: receipt?.status,
        });
        return receipt;
    }
}
