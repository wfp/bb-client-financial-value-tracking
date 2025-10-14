import { Injectable } from '@nestjs/common';
import type { Address, Hash, Hex } from 'viem';
import { parseEventLogs } from 'viem';

import { AppLoggerService } from '../../app-logger/app-logger.service';
import { walletFactoryAbi } from '../generated-abi';
import { BlockchainConfigService } from '../infra/blockchain-config.service';
import { InjectLogger } from '../../app-logger/app-logger.decorator';
import { ReceiptService } from '../infra/receipt.service';
import { OperationService } from '../infra/operation.service';

@Injectable()
export class WalletFactoryAbiService {
    constructor(
        @InjectLogger(WalletFactoryAbiService.name)
        private readonly appLoggerService: AppLoggerService,
        private readonly blockchainOperationService: OperationService,
        private readonly receiptService: ReceiptService,
        private readonly blockchainConfigService: BlockchainConfigService
    ) {}

    private getFactoryAddress(): Address {
        return this.blockchainConfigService.getWalletFactoryAddress() as Address;
    }

    async newWallet(roleHash: Hex, byKey: string): Promise<{ hash: Hash; proxy?: Address }> {
        this.appLoggerService.debug('WalletFactoryAbi.newWallet called', { roleHash });
        const key = byKey.startsWith('0x') ? byKey : (`0x${byKey}` as `0x${string}`);
        const hash = await this.blockchainOperationService.walletClientWriteContract(key, {
            abi: walletFactoryAbi,
            address: this.getFactoryAddress(),
            functionName: 'newWallet',
            args: [roleHash],
        });
        const receipt = await this.receiptService.getTransactionReceipt(hash);

        // Parse ProxyWalletCreated event from receipt logs (only this transaction's logs)
        let proxy: Address | undefined = undefined;
        if (receipt) {
            const logs = parseEventLogs({
                abi: walletFactoryAbi,
                logs: receipt.logs,
                eventName: 'ProxyWalletCreated',
            });

            if (logs.length > 0) {
                proxy = logs[0].args.wallet;
            }
        } else {
            this.appLoggerService.warn('Receipt not available for newWallet transaction', { hash });
        }

        this.appLoggerService.debug('WalletFactoryAbi.newWallet result', { hash, proxy });
        return { hash, proxy };
    }
}
