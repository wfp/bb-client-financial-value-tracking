import { Injectable } from '@nestjs/common';
import {
    type Abi,
    type Hash,
    type Chain,
    type Account,
    type WriteContractParameters,
    type ReadContractParameters,
    type ReadContractReturnType,
    type ContractFunctionName,
    type ContractFunctionArgs,
    type Block,
} from 'viem';
import * as retry from 'async-retry';

import { AppLoggerService } from '../../app-logger/app-logger.service';
import { InjectLogger } from '../../app-logger/app-logger.decorator';
import { NonceService } from './nonce.service';
import { ClientService } from './client.service';
import { BlockchainConfigService } from './blockchain-config.service';
import { WRITE_READ_OPERATIONS_RETRY_COUNT, WRITE_READ_OPERATIONS_RETRY_DELAY } from '../blockchain.const';
import { ParityAbiService } from '../abi/parity-abi.service';
import { EthAbiService } from '../abi/eth-abi.service';
import { BlockReceiptResult } from '../blockchain.types';
import { AddressBlockedException } from '../exception/address-blocked.exception';

@Injectable()
export class OperationService {
    constructor(
        @InjectLogger(OperationService.name)
        private readonly appLoggerService: AppLoggerService,
        private readonly blockchainClientService: ClientService,
        private readonly nonceService: NonceService,
        private readonly blockchainConfigService: BlockchainConfigService,
        private readonly parityAbiService: ParityAbiService,
        private readonly ethAbiService: EthAbiService
    ) {}

    private isNonRetriableReadError(error: any): boolean {
        // Check error code at multiple nesting levels (viem errors can be deeply nested)
        const code = error?.code || error?.cause?.code || error?.cause?.cause?.code;

        // -32015: VM execution error (contract reverts like "Organization: unknown token")
        // This means the smart contract explicitly rejected the call
        if (code === -32015) return true;

        // -32000: execution reverted (generic revert without specific message)
        if (code === -32000) return true;

        // -32602: Invalid params (wrong function arguments)
        if (code === -32602) return true;

        // -32601: Method not found (function doesn't exist in contract)
        if (code === -32601) return true;

        return false;
    }

    async walletClientWriteContract<
        const abi extends Abi | readonly unknown[],
        functionName extends ContractFunctionName<abi, 'payable' | 'nonpayable'>,
        args extends ContractFunctionArgs<abi, 'payable' | 'nonpayable', functionName>,
        chainOverride extends Chain | undefined = undefined,
    >(
        privateKey: string,
        params: Omit<
            WriteContractParameters<abi, functionName, args, Chain, Account, chainOverride>,
            'account' | 'chain'
        >
    ): Promise<Hash> {
        const startTime = Date.now();
        const walletClient = this.blockchainClientService.getWalletClient(privateKey);
        const senderAddress = walletClient.account.address;

        // Check if address is blocked before attempting any operations
        const isBlocked = await this.nonceService.isAddressBlocked(senderAddress);
        if (isBlocked) {
            this.appLoggerService.error('Blockchain write operation blocked - address is blocked', {
                functionName: params.functionName,
                address: params.address,
                senderAddress,
            });
            throw new AddressBlockedException(senderAddress);
        }

        this.appLoggerService.info('Blockchain write operation starting', {
            functionName: params.functionName,
            address: params.address,
            senderAddress,
            argsCount: Array.isArray(params.args) ? params.args.length : 0,
        });

        try {
            const hash = await retry(
                async (bail, attempt) => {
                    if (attempt > 1) {
                        this.appLoggerService.debug(`Retrying walletClientWriteContract, attempt ${attempt}`, {
                            functionName: params.functionName,
                            address: params.address,
                        });
                    }

                    // Use DB nonce for first attempt, then fallback to blockchain nonce
                    // This provides self-healing if DB and blockchain nonces are out of sync
                    const nonceSource = attempt > 1 ? 'blockchain' : 'database';
                    const nonce =
                        nonceSource === 'database'
                            ? await this.nonceService.getNextNonce(senderAddress)
                            : await this.nonceService.getNonceFromBlockchain(senderAddress);

                    this.appLoggerService.debug('Using nonce for transaction', {
                        functionName: params.functionName,
                        address: params.address,
                        attempt,
                        nonce,
                        source: nonceSource,
                        senderAddress,
                    });

                    return walletClient.writeContract({
                        ...params,
                        account: walletClient.account,
                        chain: walletClient.chain,
                        nonce,
                    } as any);
                },
                {
                    retries: WRITE_READ_OPERATIONS_RETRY_COUNT,
                    minTimeout: WRITE_READ_OPERATIONS_RETRY_DELAY,
                    maxTimeout: WRITE_READ_OPERATIONS_RETRY_DELAY,
                    onRetry: (error, attempt) => {
                        const errorMsg = (error as any).shortMessage || (error as any).message || 'Unknown error';
                        const errorCode = (error as any).code;
                        this.appLoggerService.warn(
                            `walletClientWriteContract retry attempt ${attempt}: ${errorMsg}, ${(error as any)?.details}`,
                            {
                                functionName: params.functionName,
                                address: params.address,
                                errorCode,
                                error,
                            }
                        );
                    },
                }
            );

            const duration = Date.now() - startTime;
            this.appLoggerService.info('Blockchain write operation completed', {
                functionName: params.functionName,
                address: params.address,
                hash,
                duration,
            });

            return hash;
        } catch (error) {
            const duration = Date.now() - startTime;

            this.appLoggerService.error('Blockchain write operation failed after all retries', {
                functionName: params.functionName,
                address: params.address,
                senderAddress,
                duration,
                error,
            });

            // Block nonce generation for this address after all retries failed
            // This prevents cascading transaction failures due to nonce desync
            await this.nonceService.onTransactionFailed(
                senderAddress,
                (error as any)?.message || (error as any)?.shortMessage || String(error)
            );

            throw error;
        }
    }

    async publicClientReadContract<
        const abi extends Abi | readonly unknown[],
        functionName extends ContractFunctionName<abi, 'pure' | 'view'>,
        args extends ContractFunctionArgs<abi, 'pure' | 'view', functionName>,
    >(
        params: ReadContractParameters<abi, functionName, args>
    ): Promise<ReadContractReturnType<abi, functionName, args>> {
        const startTime = Date.now();
        this.appLoggerService.info('Blockchain read operation starting', {
            functionName: params.functionName,
            address: params.address,
            argsCount: Array.isArray(params.args) ? params.args.length : 0,
        });

        try {
            const result = await retry(
                async (bail, attempt) => {
                    if (attempt > 1) {
                        this.appLoggerService.debug(`Retrying publicClientReadContract, attempt ${attempt}`, {
                            functionName: params.functionName,
                            address: params.address,
                        });
                    }

                    try {
                        const publicClient = this.blockchainClientService.getPublicClient();
                        return await publicClient.readContract(params);
                    } catch (error) {
                        // Don't retry logical errors (contract reverts, invalid params, etc.)
                        // These represent permanent conditions that won't change with retries
                        if (this.isNonRetriableReadError(error)) {
                            this.appLoggerService.debug(
                                'Non-retriable error detected in publicClientReadContract, bailing',
                                {
                                    code: error?.code || error?.cause?.code || error?.cause?.cause?.code,
                                    functionName: params.functionName,
                                    address: params.address,
                                }
                            );
                            bail(error);
                        }
                        this.appLoggerService.debug('Retriable error detected in publicClientReadContract, retrying', {
                            code: error?.code || error?.cause?.code || error?.cause?.cause?.code,
                            functionName: params.functionName,
                            address: params.address,
                        });
                        // For retriable errors (network issues, etc.), throw to trigger retry
                        throw error;
                    }
                },
                {
                    retries: WRITE_READ_OPERATIONS_RETRY_COUNT,
                    minTimeout: WRITE_READ_OPERATIONS_RETRY_DELAY,
                    maxTimeout: WRITE_READ_OPERATIONS_RETRY_DELAY,
                    onRetry: (error, attempt) => {
                        this.appLoggerService.warn(`publicClientReadContract retry attempt ${attempt}`, {
                            functionName: params.functionName,
                            address: params.address,
                            error,
                        });
                    },
                }
            );

            const duration = Date.now() - startTime;
            this.appLoggerService.info('Blockchain read operation completed', {
                functionName: params.functionName,
                address: params.address,
                duration,
            });

            return result;
        } catch (error) {
            const duration = Date.now() - startTime;
            this.appLoggerService.error('Blockchain read operation failed', {
                functionName: params.functionName,
                address: params.address,
                duration,
                error,
            });
            throw error;
        }
    }

    async archiveClientReadContract<
        const abi extends Abi | readonly unknown[],
        functionName extends ContractFunctionName<abi, 'pure' | 'view'>,
        args extends ContractFunctionArgs<abi, 'pure' | 'view', functionName>,
    >(
        params: ReadContractParameters<abi, functionName, args>
    ): Promise<ReadContractReturnType<abi, functionName, args>> {
        const startTime = Date.now();
        this.appLoggerService.info('Blockchain archive read operation starting', {
            functionName: params.functionName,
            address: params.address,
            blockNumber: params.blockNumber?.toString(),
            argsCount: Array.isArray(params.args) ? params.args.length : 0,
        });

        try {
            const result = await retry(
                async (bail, attempt) => {
                    if (attempt > 1) {
                        this.appLoggerService.debug(`Retrying archiveClientReadContract, attempt ${attempt}`, {
                            functionName: params.functionName,
                            address: params.address,
                            blockNumber: params.blockNumber,
                        });
                    }

                    try {
                        const archiveClient = this.blockchainClientService.getArchiveClient();
                        return await archiveClient.readContract(params);
                    } catch (error) {
                        // Don't retry logical errors (contract reverts, invalid params, etc.)
                        // These represent permanent conditions that won't change with retries
                        if (this.isNonRetriableReadError(error)) {
                            this.appLoggerService.debug(
                                'Non-retriable error detected in archiveClientReadContract, bailing',
                                {
                                    code: error?.code || error?.cause?.code || error?.cause?.cause?.code,
                                    functionName: params.functionName,
                                    address: params.address,
                                    blockNumber: params.blockNumber,
                                }
                            );
                            bail(error);
                        }
                        // For retriable errors (network issues, etc.), throw to trigger retry
                        throw error;
                    }
                },
                {
                    retries: WRITE_READ_OPERATIONS_RETRY_COUNT,
                    minTimeout: WRITE_READ_OPERATIONS_RETRY_DELAY,
                    maxTimeout: WRITE_READ_OPERATIONS_RETRY_DELAY,
                    onRetry: (error, attempt) => {
                        this.appLoggerService.warn(`archiveClientReadContract retry attempt ${attempt}`, {
                            functionName: params.functionName,
                            address: params.address,
                            blockNumber: params.blockNumber,
                            error,
                        });
                    },
                }
            );

            const duration = Date.now() - startTime;
            this.appLoggerService.info('Blockchain archive read operation completed', {
                functionName: params.functionName,
                address: params.address,
                blockNumber: params.blockNumber?.toString(),
                duration,
            });

            return result;
        } catch (error) {
            const duration = Date.now() - startTime;
            this.appLoggerService.error('Blockchain archive read operation failed', {
                functionName: params.functionName,
                address: params.address,
                blockNumber: params.blockNumber?.toString(),
                duration,
                error,
            });
            throw error;
        }
    }

    getPublicClient() {
        return this.blockchainClientService.getPublicClient();
    }

    async getEventLogs(params: any): Promise<any> {
        const startTime = Date.now();
        this.appLoggerService.info('Blockchain event logs query starting', {
            address: params.address,
            eventName: params.event?.name,
            fromBlock: params.fromBlock?.toString(),
            toBlock: params.toBlock?.toString(),
        });

        try {
            const result = await retry(
                async (bail, attempt) => {
                    if (attempt > 1) {
                        this.appLoggerService.debug(`Retrying getEventLogs, attempt ${attempt}`, {
                            address: params.address,
                            event: params.event,
                        });
                    }

                    const publicClient = this.blockchainClientService.getPublicClient();
                    return publicClient.getLogs(params);
                },
                {
                    retries: WRITE_READ_OPERATIONS_RETRY_COUNT,
                    minTimeout: WRITE_READ_OPERATIONS_RETRY_DELAY,
                    maxTimeout: WRITE_READ_OPERATIONS_RETRY_DELAY,
                    onRetry: (error, attempt) => {
                        this.appLoggerService.warn(`getEventLogs retry attempt ${attempt}`, {
                            address: params.address,
                            event: params.event,
                            error,
                        });
                    },
                }
            );

            const duration = Date.now() - startTime;
            this.appLoggerService.info('Blockchain event logs query completed', {
                address: params.address,
                eventName: params.event?.name,
                logsCount: result?.length || 0,
                duration,
            });

            return result;
        } catch (error) {
            const duration = Date.now() - startTime;
            this.appLoggerService.error('Blockchain event logs query failed', {
                address: params.address,
                eventName: params.event?.name,
                duration,
                error,
            });
            throw error;
        }
    }

    async getLatestBlock(): Promise<Block> {
        const startTime = Date.now();
        this.appLoggerService.debug('BlockchainOperationService.getLatestBlock called');

        try {
            const block = await retry(
                async (bail, attempt) => {
                    if (attempt > 1) {
                        this.appLoggerService.debug(`Retrying getLatestBlock, attempt ${attempt}`);
                    }

                    const publicClient = this.blockchainClientService.getPublicClient();
                    return publicClient.getBlock({ blockTag: 'latest' });
                },
                {
                    retries: WRITE_READ_OPERATIONS_RETRY_COUNT,
                    minTimeout: WRITE_READ_OPERATIONS_RETRY_DELAY,
                    maxTimeout: WRITE_READ_OPERATIONS_RETRY_DELAY,
                    onRetry: (error, attempt) => {
                        this.appLoggerService.warn(`getLatestBlock retry attempt ${attempt}`, { error });
                    },
                }
            );

            const duration = Date.now() - startTime;
            this.appLoggerService.debug('getLatestBlock completed', {
                blockNumber: block.number?.toString(),
                duration,
            });

            return block;
        } catch (error) {
            const duration = Date.now() - startTime;
            this.appLoggerService.error('getLatestBlock failed', {
                duration,
                error,
            });
            throw error;
        }
    }

    async getBlockReceipts(blockNumber: string): Promise<BlockReceiptResult[]> {
        const startTime = Date.now();
        this.appLoggerService.debug('BlockchainOperationService.getBlockReceipts called', { blockNumber });

        const method = this.blockchainConfigService.getBlockReceiptsMethod();
        this.appLoggerService.debug('Using getBlockReceipts method', { method });

        try {
            const receipts = await retry(
                async (bail, attempt) => {
                    if (attempt > 1) {
                        this.appLoggerService.debug(`Retrying getBlockReceipts, attempt ${attempt}`, { blockNumber });
                    }

                    // Choose the appropriate ABI service based on config
                    if (method === 'eth') {
                        return this.ethAbiService.getBlockReceipts(blockNumber);
                    } else {
                        return this.parityAbiService.getBlockReceipts(blockNumber);
                    }
                },
                {
                    retries: WRITE_READ_OPERATIONS_RETRY_COUNT,
                    minTimeout: WRITE_READ_OPERATIONS_RETRY_DELAY,
                    maxTimeout: WRITE_READ_OPERATIONS_RETRY_DELAY,
                    onRetry: (error, attempt) => {
                        this.appLoggerService.warn(`getBlockReceipts retry attempt ${attempt}`, {
                            blockNumber,
                            method,
                            error,
                        });
                    },
                }
            );

            const duration = Date.now() - startTime;
            this.appLoggerService.debug('getBlockReceipts completed', {
                blockNumber,
                method,
                receiptsCount: receipts?.length || 0,
                duration,
            });

            return receipts;
        } catch (error) {
            const duration = Date.now() - startTime;
            this.appLoggerService.error('getBlockReceipts failed', {
                blockNumber,
                method,
                duration,
                error,
            });
            throw error;
        }
    }

    async getPeerCount(): Promise<number> {
        this.appLoggerService.debug('BlockchainOperationService.getPeerCount called');

        const publicClient = this.blockchainClientService.getPublicClient();
        const peerCount = await publicClient.request({
            method: 'net_peerCount',
            params: [],
        });

        return Number(peerCount);
    }
}
