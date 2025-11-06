import { Injectable } from '@nestjs/common';
import type { Address, Hash } from 'viem';
import { keccak256, toBytes, stringToHex } from 'viem';

import { AppLoggerService } from '../../app-logger/app-logger.service';
import { OperationService } from '../infra/operation.service';
import { InjectLogger } from '../../app-logger/app-logger.decorator';
import { expiringTokenAbi } from '../generated-abi';
import { BigNumber } from '../../../utils/bigNumber';
import { BlockchainRoles } from '../blockchain.roles';

export type TokenAccounting = {
    minted: BigNumber;
    burned: BigNumber;
    spendIn: BigNumber;
    spendOut: BigNumber;
    adjustIn: BigNumber;
    adjustOut: BigNumber;
};

@Injectable()
export class ExpiringTokenAbiService {
    constructor(
        @InjectLogger(ExpiringTokenAbiService.name)
        private readonly appLoggerService: AppLoggerService,
        private readonly blockchainOperationService: OperationService
    ) {}

    async updateValidity(params: {
        tokenAddress: Address;
        validFrom: bigint;
        validUntil: bigint;
        byKey: string;
    }): Promise<Hash> {
        this.appLoggerService.debug('ExpiringTokenAbi.updateValidity called', {
            tokenAddress: params.tokenAddress,
            validFrom: params.validFrom,
            validUntil: params.validUntil,
        });
        const key = params.byKey.startsWith('0x') ? params.byKey : (`0x${params.byKey}` as `0x${string}`);
        const hash = await this.blockchainOperationService.walletClientWriteContract(key, {
            abi: expiringTokenAbi,
            address: params.tokenAddress,
            functionName: 'updateValidity',
            args: [params.validFrom, params.validUntil],
        });
        this.appLoggerService.debug('ExpiringTokenAbi.updateValidity result', { hash });
        return hash;
    }

    async setMetadata(params: { tokenAddress: Address; metadata: { symbol: string }; byKey: string }): Promise<Hash> {
        this.appLoggerService.debug('ExpiringTokenAbi.setMetadata called', {
            tokenAddress: params.tokenAddress,
            metadata: params.metadata,
        });
        const key = params.byKey.startsWith('0x') ? params.byKey : (`0x${params.byKey}` as `0x${string}`);
        const hash = await this.blockchainOperationService.walletClientWriteContract(key, {
            abi: expiringTokenAbi,
            address: params.tokenAddress,
            functionName: 'setMetadata',
            args: [stringToHex(JSON.stringify(params.metadata))],
        });
        this.appLoggerService.debug('ExpiringTokenAbi.setMetadata result', { hash });
        return hash;
    }

    async getRoleAccounting(
        tokenAddress: Address,
        role: BlockchainRoles,
        blockNumber: bigint
    ): Promise<TokenAccounting> {
        this.appLoggerService.debug('ExpiringTokenAbi.getRoleAccounting called', { tokenAddress, role, blockNumber });
        const roleHash = keccak256(toBytes(role));
        const result = await this.blockchainOperationService.archiveClientReadContract({
            abi: expiringTokenAbi,
            address: tokenAddress,
            functionName: 'roleAccounting',
            args: [roleHash],
            blockNumber,
            authorizationList: undefined,
        });

        const accounting = {
            minted: new BigNumber(result[0].toString()),
            burned: new BigNumber(result[1].toString()),
            spendIn: new BigNumber(result[2].toString()),
            spendOut: new BigNumber(result[3].toString()),
            adjustIn: new BigNumber(result[4].toString()),
            adjustOut: new BigNumber(result[5].toString()),
        };
        this.appLoggerService.debug('ExpiringTokenAbi.getRoleAccounting result', accounting);
        return accounting;
    }
}
