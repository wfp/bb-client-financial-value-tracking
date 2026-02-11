import { Injectable } from '@nestjs/common';
import {
    type Abi,
    type Hash,
    type Chain,
    type Account,
    type Address,
    type WriteContractParameters,
    type ReadContractParameters,
    type ReadContractReturnType,
    type ContractFunctionName,
    type ContractFunctionArgs,
    type Block,
    encodeFunctionData,
    decodeAbiParameters,
} from 'viem';
import * as retry from 'async-retry';

import { AppLoggerService } from '../../app-logger/app-logger.service';
import { InjectLogger } from '../../app-logger/app-logger.decorator';
import { NonceService } from './nonce.service';
import { ClientService } from './client.service';
import { BlockchainConfigService } from './blockchain-config.service';
import { ErrorClassifierService } from './error-classifier.service';
import { WRITE_READ_OPERATIONS_RETRY_COUNT, WRITE_READ_OPERATIONS_RETRY_DELAY } from '../blockchain.const';
import { ParityAbiService } from '../abi/parity-abi.service';
import { EthAbiService } from '../abi/eth-abi.service';
import { BlockReceiptResult } from '../blockchain.types';
import { AddressBlockedException } from '../exception/address-blocked.exception';
import { GasEstimationException } from '../exception/gas-estimation.exception';
import { NotEnoughFundsException } from '../exception/not-enough-funds.exception';
import { MaxRetryAttemptsReachedException } from '../exception/max-retry-attempts-reached.exception';

@Injectable()
export class OperationService {
    constructor(
        @InjectLogger(OperationService.name)
        private readonly appLoggerService: AppLoggerService,
        private readonly blockchainClientService: ClientService,
        private readonly nonceService: NonceService,
        private readonly blockchainConfigService: BlockchainConfigService,
        private readonly errorClassifierService: ErrorClassifierService,
        private readonly parityAbiService: ParityAbiService,
        private readonly ethAbiService: EthAbiService
    ) {}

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

        // Manual gas estimation with error handling
        const estimatedGas = await this.estimateGasForContractCall(params, senderAddress);

        try {
            let nonce = await this.nonceService.getNextNonce(senderAddress);
            const hash = await retry(
                async (bail, attempt) => {
                    if (attempt > 1) {
                        this.appLoggerService.debug(`Retrying walletClientWriteContract, attempt ${attempt}`, {
                            functionName: params.functionName,
                            address: params.address,
                        });
                    }

                    this.appLoggerService.debug('Using nonce for transaction', {
                        functionName: params.functionName,
                        address: params.address,
                        attempt,
                        nonce,
                        source: 'database',
                        senderAddress,
                    });

                    try {
                        return await walletClient.writeContract({
                            ...params,
                            account: walletClient.account,
                            chain: walletClient.chain,
                            nonce,
                            gas: estimatedGas,
                        } as any);
                    } catch (error) {
                        // Only retry on retriable errors (network issues, "already imported")
                        // All other errors are non-retriable to avoid wasting nonces
                        const { isRetriable, shouldIncrementNonce } =
                            this.errorClassifierService.isRetriableWriteError(error);
                        if (!isRetriable) {
                            this.appLoggerService.error('Non-retriable write error detected, bailing', {
                                functionName: params.functionName,
                                address: params.address,
                                error,
                            });
                            bail(error);
                        }
                        if (shouldIncrementNonce) {
                            nonce = await this.nonceService.getNextNonce(senderAddress);
                        }
                        throw error;
                    }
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

            if (error instanceof MaxRetryAttemptsReachedException) {
                // Delete the nonce record from the database to prevent cascading transaction failures due to nonce desync
                await this.nonceService.deleteDBNonceRecord(senderAddress);
            } else {
                // Block nonce generation for this address after all retries failed
                // This prevents cascading transaction failures due to nonce desync
                await this.nonceService.onTransactionFailed(
                    senderAddress,
                    (error as any)?.message || (error as any)?.shortMessage || String(error)
                );
            }

            throw error;
        }
    }

    /**
     * Estimates gas for a contract call with error handling.
     * On estimation failure, attempts to get detailed error reason via trace_call.
     * Throws NotEnoughFundsException if the contract returns ERROR_NOT_ENOUGH_FUNDS.
     * Throws GasEstimationException for other gas estimation errors.
     */
    async estimateGasForContractCall<
        const abi extends Abi | readonly unknown[],
        functionName extends ContractFunctionName<abi, 'payable' | 'nonpayable'>,
        args extends ContractFunctionArgs<abi, 'payable' | 'nonpayable', functionName>,
    >(
        params: { abi: abi; address: Address; functionName: functionName; args?: args },
        senderAddress: Address
    ): Promise<bigint> {
        try {
            const estimatedGas = await this.estimateContractGasWithBuffer(params, senderAddress);
            this.appLoggerService.info('Gas estimation successful', {
                functionName: params.functionName,
                address: params.address,
                estimatedGas: estimatedGas.toString(),
            });
            return estimatedGas;
        } catch (gasError) {
            this.appLoggerService.warn('Gas estimation failed, will attempt trace_call for detailed reason', {
                functionName: params.functionName,
                address: params.address,
                error: gasError,
            });

            // Try to get detailed error reason via trace_call
            let reason: string | null = null;
            try {
                reason = await this.fetchReasonFromTraceCall(params, senderAddress);
            } catch (traceError) {
                this.appLoggerService.error('Error while fetching reason from trace_call', {
                    functionName: params.functionName,
                    address: params.address,
                    error: traceError,
                });
                throw new GasEstimationException('Error on gas estimation');
            }

            // Check if this is a "not enough funds" error from the contract
            if (reason !== null && reason.includes(NotEnoughFundsException.ERROR_NOT_ENOUGH_FUNDS)) {
                throw new NotEnoughFundsException(reason);
            }

            throw new GasEstimationException(reason ?? '');
        }
    }

    /**
     * Estimates gas for a contract call with a configurable safety buffer.
     * Default is 10% buffer (multiplier 1.1), configurable via blockchain.gasEstimationMultiplier.
     * Similar to web3's estimateGas but using viem.
     */
    private async estimateContractGasWithBuffer<
        const abi extends Abi | readonly unknown[],
        functionName extends ContractFunctionName<abi, 'payable' | 'nonpayable'>,
        args extends ContractFunctionArgs<abi, 'payable' | 'nonpayable', functionName>,
    >(
        params: { abi: abi; address: Address; functionName: functionName; args?: args },
        senderAddress: Address
    ): Promise<bigint> {
        const publicClient = this.blockchainClientService.getPublicClient();
        const multiplier = this.blockchainConfigService.getGasEstimationMultiplier();

        const gasEstimate = await publicClient.estimateContractGas({
            abi: params.abi,
            address: params.address,
            functionName: params.functionName,
            args: params.args,
            account: senderAddress,
        } as any);

        // Apply configurable safety multiplier (default 10% buffer)
        const gasWithBuffer = BigInt(Math.ceil(Number(gasEstimate) * multiplier));

        this.appLoggerService.debug('Gas estimation with buffer', {
            functionName: params.functionName,
            address: params.address,
            rawEstimate: gasEstimate.toString(),
            withBuffer: gasWithBuffer.toString(),
            multiplier,
        });

        return gasWithBuffer;
    }

    /**
     * Fetches detailed error reason from trace_call when gas estimation fails.
     * This is similar to the web3 implementation in bb-distribution.
     */
    private async fetchReasonFromTraceCall<
        const abi extends Abi | readonly unknown[],
        functionName extends ContractFunctionName<abi, 'payable' | 'nonpayable'>,
        args extends ContractFunctionArgs<abi, 'payable' | 'nonpayable', functionName>,
    >(
        params: { abi: abi; address: Address; functionName: functionName; args?: args },
        senderAddress: Address
    ): Promise<string | null> {
        const publicClient = this.blockchainClientService.getPublicClient();

        this.appLoggerService.warn('Calling trace_call to get detailed error reason', {
            functionName: params.functionName,
            address: params.address,
        });

        // Encode the function data for the trace_call
        const data = encodeFunctionData({
            abi: params.abi,
            functionName: params.functionName,
            args: params.args,
        } as any);

        try {
            const trace = await publicClient.request({
                method: 'trace_call' as any,
                params: [
                    {
                        data,
                        from: senderAddress,
                        to: params.address,
                        gas: `0x${(30_000_000).toString(16)}`,
                        gasPrice: '0x00',
                    },
                    ['trace'],
                    'latest',
                ],
            });

            this.appLoggerService.warn('trace_call result', { trace: JSON.stringify(trace) });

            const output = (trace as any)?.output;
            if (!output || output === '0x' || output.length < 10) {
                return null;
            }

            // Decode the error reason (skip first 10 chars: 0x + 4 byte selector)
            try {
                const [reason] = decodeAbiParameters([{ type: 'string' }], `0x${output.slice(10)}` as `0x${string}`);
                this.appLoggerService.warn('trace_call decoded reason', { reason });
                return reason;
            } catch (decodeError) {
                this.appLoggerService.warn('Failed to decode trace_call output as string', { output });
                return null;
            }
        } catch (traceError) {
            this.appLoggerService.error('trace_call failed', { error: traceError });
            throw traceError;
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
                        if (!this.errorClassifierService.isRetriableReadError(error)) {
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
                        if (!this.errorClassifierService.isRetriableReadError(error)) {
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
