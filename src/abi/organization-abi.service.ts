import { Injectable } from '@nestjs/common';
import type { Address, Hash, Hex } from 'viem';
import { encodeFunctionData } from 'viem';

import { AppLoggerService } from '../../app-logger/app-logger.service';
import { OperationService } from '../infra/operation.service';
import { organizationAbi } from '../generated-abi';
import { BlockchainConfigService } from '../infra/blockchain-config.service';
import { InjectLogger } from '../../app-logger/app-logger.decorator';
import { ArrayLengthMismatchException } from '../exception/array-length-mismatch.exception';

@Injectable()
export class OrganizationAbiService {
    constructor(
        @InjectLogger(OrganizationAbiService.name)
        private readonly appLoggerService: AppLoggerService,
        private readonly blockchainOperationService: OperationService,
        private readonly blockchainConfigService: BlockchainConfigService
    ) {}

    private getOrgAddress(): Address {
        return this.blockchainConfigService.getContractAddress() as Address;
    }

    async getTokensCount(): Promise<bigint> {
        this.appLoggerService.debug('OrganizationAbi.getTokensCount called');
        const count = await this.blockchainOperationService.publicClientReadContract({
            abi: organizationAbi,
            address: this.getOrgAddress(),
            functionName: 'getTokensCount',
            args: [],
            authorizationList: undefined,
        });
        this.appLoggerService.debug('OrganizationAbi.getTokensCount result', { count });
        return count;
    }

    async getValidities(
        from: bigint,
        to: bigint
    ): Promise<{
        validFrom: readonly bigint[];
        validUntil: readonly bigint[];
        metadata: readonly string[];
        tokenAddresses: readonly Address[];
    }> {
        this.appLoggerService.debug('OrganizationAbi.getValidities called', { from, to });
        const tuple = (await this.blockchainOperationService.publicClientReadContract({
            abi: organizationAbi,
            address: this.getOrgAddress(),
            functionName: 'getValidities',
            args: [from, to],
            authorizationList: undefined,
        })) as readonly [readonly bigint[], readonly bigint[], readonly string[], readonly Address[]];
        const [validFrom, validUntil, metadata, tokenAddresses] = tuple;
        this.appLoggerService.debug('OrganizationAbi.getValidities result', { tokensCount: tokenAddresses.length });
        return { validFrom, validUntil, metadata, tokenAddresses };
    }

    async balanceOf(account: Address, tokens: readonly Address[], blockNumber?: bigint): Promise<readonly bigint[]> {
        this.appLoggerService.debug('OrganizationAbi.balanceOf called', {
            account,
            tokensCount: tokens.length,
            blockNumber: blockNumber?.toString(),
        });

        try {
            if (blockNumber) {
                return await this.blockchainOperationService.archiveClientReadContract({
                    abi: organizationAbi,
                    address: this.getOrgAddress(),
                    functionName: 'balanceOf',
                    args: [account, tokens],
                    authorizationList: undefined,
                    blockNumber,
                });
            } else {
                return await this.blockchainOperationService.publicClientReadContract({
                    abi: organizationAbi,
                    address: this.getOrgAddress(),
                    functionName: 'balanceOf',
                    args: [account, tokens],
                    authorizationList: undefined,
                });
            }
        } catch (error) {
            // Handle case when tokens don't exist (current or historical)
            // Similar to old web3 code with handleRevert = true
            if (this.isUnknownTokenError(error)) {
                this.appLoggerService.warn('OrganizationAbi.balanceOf: unknown token, returning zeros', {
                    account,
                    tokensCount: tokens.length,
                    blockNumber: blockNumber?.toString(),
                    isHistorical: !!blockNumber,
                });
                return tokens.map(() => BigInt(0));
            }
            throw error;
        }
    }

    private isUnknownTokenError(error: any): boolean {
        // Try to find revert data in various locations in the error object
        const revertData = error.cause?.cause?.data || error.cause?.data || error.data;

        if (typeof revertData === 'string' && revertData.startsWith('Reverted 0x08c379a0')) {
            // Standard Solidity revert with message
            // Decode hex string to readable text
            try {
                const hexString = revertData.replace('Reverted ', '');
                // Remove 0x08c379a0 signature and length encoding, extract the actual message
                const messageHex = hexString.slice(10); // Remove 0x08c379a0

                // Convert hex to string
                let decodedMessage = '';
                for (let i = 0; i < messageHex.length; i += 2) {
                    const byte = parseInt(messageHex.substr(i, 2), 16);
                    if (byte !== 0) {
                        // Skip null bytes (padding)
                        decodedMessage += String.fromCharCode(byte);
                    }
                }

                // Check if decoded message contains "Organization: unknown token"
                if (decodedMessage.includes('Organization: unknown token')) {
                    return true;
                }
            } catch (e) {
                // If decoding fails, continue to text-based checks
                return false;
            }
        }

        // Fallback: check error messages as text
        const errorTexts = [
            error.message,
            error.details,
            error.cause?.message,
            error.cause?.details,
            JSON.stringify(error),
        ].filter(Boolean);

        return errorTexts.some(
            (text) => text.includes('unknown token') || text.includes('Organization: unknown token')
        );
    }

    async mint(params: { token: Address; beneficiaries: Address[]; amounts: bigint[]; byKey: string }): Promise<Hash> {
        this.appLoggerService.debug('OrganizationAbi.mint called', {
            token: params.token,
            beneficiariesCount: params.beneficiaries.length,
            amounts: params.amounts.slice(0, 3),
        });
        const key = params.byKey.startsWith('0x') ? params.byKey : (`0x${params.byKey}` as `0x${string}`);
        const hash = await this.blockchainOperationService.walletClientWriteContract(key, {
            abi: organizationAbi,
            address: this.getOrgAddress(),
            functionName: 'mint',
            args: [Array(params.beneficiaries.length).fill(params.token), params.beneficiaries, params.amounts],
        });
        this.appLoggerService.debug('OrganizationAbi.mint result', { hash });
        return hash;
    }

    async burn(params: { beneficiary: Address; tokens: Address[]; amounts: bigint[]; byKey: string }): Promise<Hash> {
        this.appLoggerService.debug('OrganizationAbi.burn called', {
            beneficiary: params.beneficiary,
            tokensCount: params.tokens.length,
            amounts: params.amounts.slice(0, 3),
        });
        if (params.tokens.length !== params.amounts.length) {
            throw new ArrayLengthMismatchException('tokens', 'amounts');
        }
        const key = params.byKey.startsWith('0x') ? params.byKey : (`0x${params.byKey}` as `0x${string}`);
        const hash = await this.blockchainOperationService.walletClientWriteContract(key, {
            abi: organizationAbi,
            address: this.getOrgAddress(),
            functionName: 'burn',
            args: [params.tokens, Array(params.tokens.length).fill(params.beneficiary), params.amounts],
        });
        this.appLoggerService.debug('OrganizationAbi.burn result', { hash });
        return hash;
    }

    encodeTransfer(params: { txId: Hex; receiver: Address; tokens: Address[]; amounts: bigint[] }): Hex {
        this.appLoggerService.debug('OrganizationAbi.encodeTransfer called', {
            txId: params.txId,
            receiver: params.receiver,
            tokensCount: params.tokens.length,
        });
        if (params.tokens.length !== params.amounts.length) {
            throw new ArrayLengthMismatchException('tokens', 'amounts');
        }
        const calldata = encodeFunctionData({
            abi: organizationAbi,
            functionName: 'transfer',
            args: [params.txId, params.receiver, params.tokens, params.amounts],
        });
        this.appLoggerService.debug('OrganizationAbi.encodeTransfer result', { calldataLength: calldata.length });
        return calldata;
    }

    async transfer(params: {
        txId: Hex;
        from: Address;
        to: Address;
        tokens: Address[];
        amounts: bigint[];
        byKey: string;
    }): Promise<Hash> {
        this.appLoggerService.debug('OrganizationAbi.transfer called', {
            txId: params.txId,
            from: params.from,
            to: params.to,
            tokensCount: params.tokens.length,
        });
        if (params.tokens.length !== params.amounts.length) {
            throw new ArrayLengthMismatchException('tokens', 'amounts');
        }
        const key = params.byKey.startsWith('0x') ? params.byKey : (`0x${params.byKey}` as `0x${string}`);
        const hash = await this.blockchainOperationService.walletClientWriteContract(key, {
            abi: organizationAbi,
            address: this.getOrgAddress(),
            functionName: 'transfer',
            args: [params.txId, params.to, params.tokens, params.amounts],
        });
        this.appLoggerService.debug('OrganizationAbi.transfer result', { hash });
        return hash;
    }

    async adjust(params: {
        txId: Hex;
        from: Address;
        to: Address;
        tokens: Address[];
        amounts: bigint[];
        byKey: string;
    }): Promise<Hash> {
        this.appLoggerService.debug('OrganizationAbi.adjust called', {
            txId: params.txId,
            from: params.from,
            to: params.to,
            tokensCount: params.tokens.length,
        });
        if (params.tokens.length !== params.amounts.length) {
            throw new ArrayLengthMismatchException('tokens', 'amounts');
        }
        const key = params.byKey.startsWith('0x') ? params.byKey : (`0x${params.byKey}` as `0x${string}`);
        const hash = await this.blockchainOperationService.walletClientWriteContract(key, {
            abi: organizationAbi,
            address: this.getOrgAddress(),
            functionName: 'adjust',
            args: [params.txId, params.from, params.to, params.tokens, params.amounts],
        });
        this.appLoggerService.debug('OrganizationAbi.adjust result', { hash });
        return hash;
    }

    async swap(params: {
        account: Address;
        tokenFrom: Address;
        tokenTo: Address;
        amountFrom: bigint;
        amountTo: bigint;
        byKey: string;
    }): Promise<Hash> {
        this.appLoggerService.debug('OrganizationAbi.swap called', {
            account: params.account,
            tokenFrom: params.tokenFrom,
            tokenTo: params.tokenTo,
            amountFrom: params.amountFrom,
            amountTo: params.amountTo,
        });
        const key = params.byKey.startsWith('0x') ? params.byKey : (`0x${params.byKey}` as `0x${string}`);
        const hash = await this.blockchainOperationService.walletClientWriteContract(key, {
            abi: organizationAbi,
            address: this.getOrgAddress(),
            functionName: 'swap',
            args: [params.account, params.tokenFrom, params.tokenTo, params.amountFrom, params.amountTo],
        });
        this.appLoggerService.debug('OrganizationAbi.swap result', { hash });
        return hash;
    }

    async getTokenById(tokenId: Hex): Promise<Address> {
        this.appLoggerService.debug('OrganizationAbi.getTokenById called', { tokenId });
        const address = await this.blockchainOperationService.publicClientReadContract({
            abi: organizationAbi,
            address: this.getOrgAddress(),
            functionName: 'getTokenById',
            args: [tokenId],
            authorizationList: undefined,
        });
        this.appLoggerService.debug('OrganizationAbi.getTokenById result', { address });
        return address;
    }

    async doesTokenExist(tokenId: Hex): Promise<boolean> {
        this.appLoggerService.debug('OrganizationAbi.doesTokenExist called', { tokenId });
        const address = await this.getTokenById(tokenId);
        const emptyAddress = '0x0000000000000000000000000000000000000000' as Address;
        const exists = address !== emptyAddress;
        this.appLoggerService.debug('OrganizationAbi.doesTokenExist result', { exists });
        return exists;
    }

    async adjustUserRole(params: { account: Address; roleHash: `0x${string}`; byKey: string }): Promise<Hash> {
        this.appLoggerService.debug('OrganizationAbi.adjustUserRole called', {
            account: params.account,
            roleHash: params.roleHash,
        });
        const key = params.byKey.startsWith('0x') ? params.byKey : (`0x${params.byKey}` as `0x${string}`);
        const hash = await this.blockchainOperationService.walletClientWriteContract(key, {
            abi: organizationAbi,
            address: this.getOrgAddress(),
            functionName: 'adjustUserRole',
            args: [params.account, params.roleHash],
        });
        this.appLoggerService.debug('OrganizationAbi.adjustUserRole result', { hash });
        return hash;
    }
}
