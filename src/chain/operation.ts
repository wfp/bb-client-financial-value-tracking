import {
  type Abi,
  type Hex,
  type Hash,
  type Address,
  type ReadContractParameters,
  type ReadContractReturnType,
  type ContractFunctionName,
  type ContractFunctionArgs,
  encodeFunctionData,
  decodeAbiParameters,
} from "viem";
import retry from "async-retry";

import { ClientService, NonceService, ConfigService } from "@/chain";
import { ErrorClassifierService } from "./error-classifier";

import { AddressBlockedException } from "../exception/address-blocked.exception";
import { GasEstimationException } from "../exception/gas-estimation.exception";
import { NotEnoughFundsException } from "../exception/not-enough-funds.exception";
import { MaxRetryAttemptsReachedException } from "../exception/max-retry-attempts-reached.exception";

import { Logger } from "../logger";

import { WRITE_READ_OPERATIONS_RETRY_COUNT, WRITE_READ_OPERATIONS_RETRY_DELAY } from "../constants";
import { RetryOptions } from "@/types";

export interface OperationServiceConfig {
  clientService: ClientService;
  nonceService: NonceService;
  configService: ConfigService;
  logger?: Logger;
}

export type WriteContractParams = {
  abi: Abi;
  address: Address;
  functionName: string;
  args: readonly unknown[];
}

export class OperationService {
  private readonly errorClassifierService: ErrorClassifierService;

  private readonly clientService: ClientService;
  private readonly nonceService: NonceService
  private readonly configService: ConfigService;
  private readonly logger?: Logger;

  constructor(config: OperationServiceConfig) {
    this.clientService = config.clientService;
    this.nonceService = config.nonceService;
    this.configService = config.configService;
    this.logger = config.logger;

    this.errorClassifierService = new ErrorClassifierService(this.configService);
  }

  async walletClientWriteContract(privateKey: Hex, params: WriteContractParams, retryOptions?: RetryOptions): Promise<Hash> {
    this.logger?.debug?.("service.operation.walletClientWriteContract::called", {
      functionName: params.functionName,
      address: params.address,
      argsCount: Array.isArray(params.args) ? params.args.length : 0,
    });
    const startTime = Date.now();
    const walletClient = this.clientService.getWalletClient(privateKey);
    const senderAddress = walletClient.account.address;

    // Check if address is blocked before attempting any operations
    const isBlocked = await this.nonceService.isAddressBlocked(senderAddress);
    if (isBlocked) {
      this.logger?.error?.("service.operation.walletClientWriteContract::blocked", { functionName: params.functionName, address: params.address, senderAddress });
      throw new AddressBlockedException(senderAddress);
    }

    // Manual gas estimation with error handling
    const estimatedGas = await this.estimateGasForContractCall(params, senderAddress);

    try {
      let nonce = await this.nonceService.getNextNonce(senderAddress);
      const hash = await retry(async (bail, attempt) => {
        this.logger?.debug?.(`service.Operation.walletClientWriteContract::attempt`, { attempt, functionName: params.functionName, address: params.address });

        try {
          return await walletClient.writeContract({ ...params, account: walletClient.account, chain: walletClient.chain, nonce, gas: estimatedGas });
        }
        catch (error) {
          // Only retry on retriable errors (network issues, "already imported")
          // All other errors are non-retriable to avoid wasting nonces
          const { isRetriable, shouldIncrementNonce } = this.errorClassifierService.isRetriableWriteError(error);
          if (!isRetriable) {
            this.logger?.error?.("service.operation.walletClientWriteContract::nonRetriable", { functionName: params.functionName, address: params.address, error });
            bail(error);
          }
          if (shouldIncrementNonce) nonce = await this.nonceService.getNextNonce(senderAddress);
          throw error;
        }
      },
      {
        retries: retryOptions?.retries ?? WRITE_READ_OPERATIONS_RETRY_COUNT,
        minTimeout: retryOptions?.interval ?? WRITE_READ_OPERATIONS_RETRY_DELAY,
        maxTimeout: retryOptions?.interval ?? WRITE_READ_OPERATIONS_RETRY_DELAY,
        onRetry: (error, attempt) => {
          const errorMsg = (error as any).shortMessage || (error as any).message || "Unknown error";
          const errorCode = (error as any).code;
          this.logger?.warn?.("service.operation.walletClientWriteContract::retry", {
            attempt, errorMsg, details: (error as any)?.details,
            functionName: params.functionName, address: params.address, errorCode, error
          });
        },
      });

      const duration = Date.now() - startTime;
      this.logger?.debug?.("service.operation.walletClientWriteContract::completed", { functionName: params.functionName, address: params.address, hash, duration });
      return hash;

    } catch (error) {
      const duration = Date.now() - startTime;

      this.logger?.error?.("service.operation.walletClientWriteContract::failed", {
        functionName: params.functionName, address: params.address,
        senderAddress, duration, error
      });

      if (error instanceof MaxRetryAttemptsReachedException) {
        // Delete the nonce record from the database to prevent cascading transaction failures due to nonce desync
        // NOTE: this will only have an effect if an external nonceStrategy.deleteNonceRecord is defined
        await this.nonceService.deleteNonceRecord(senderAddress);
      } else {
        // Block nonce generation for this address after all retries failed
        // This prevents cascading transaction failures due to nonce desync
        // NOTE: this will only have an effect if an external nonceStrategy.onTransactionFailed is defined
        await this.nonceService.onTransactionFailed(
          senderAddress,
          (error as any)?.message || (error as any)?.shortMessage || String(error)
        );
      }

      throw error;
    }
  }

  async publicClientReadContract<
    const TAbi extends Abi | readonly unknown[],
      TFunctionName extends ContractFunctionName<TAbi, "pure" | "view">,
    TArgs extends ContractFunctionArgs<TAbi, "pure" | "view", TFunctionName>,
  >(params: ReadContractParameters<TAbi, TFunctionName, TArgs>, retryOptions?: RetryOptions): Promise<ReadContractReturnType<TAbi, TFunctionName, TArgs>> {
    this.logger?.debug?.("service.operation.publicClientReadContract::called", {
      functionName: params.functionName, address: params.address,
      argsCount: Array.isArray(params.args) ? params.args.length : 0,
    });
    const startTime = Date.now();

    try {
      const result = await retry(async (bail, attempt) => {
        this.logger?.debug?.("service.operation.publicClientReadContract::attempt", { attempt, functionName: params.functionName, address: params.address });

        try {
          const publicClient = this.clientService.getPublicClient();
          return await publicClient.readContract(params);
        }
        catch (error: any) {
          // Don't retry logical errors (contract reverts, invalid params, etc.)
          // These represent permanent conditions that won't change with retries
          if (!this.errorClassifierService.isRetriableReadError(error)) {
            this.logger?.debug?.("service.operation.publicClientReadContract::nonRetriable", {
              code: error?.code || error?.cause?.code || error?.cause?.cause?.code,
              functionName: params.functionName,
              address: params.address,
            });
            bail(error);
          }
          this.logger?.debug?.("service.operation.publicClientReadContract::retriable", {
            code: error?.code || error?.cause?.code || error?.cause?.cause?.code,
            functionName: params.functionName,
            address: params.address,
          });
          // For retriable errors (network issues, etc.), throw to trigger retry
          throw error;
        }
      },
      {
        retries: retryOptions?.retries ?? WRITE_READ_OPERATIONS_RETRY_COUNT,
        minTimeout: retryOptions?.interval ?? WRITE_READ_OPERATIONS_RETRY_DELAY,
        maxTimeout: retryOptions?.interval ?? WRITE_READ_OPERATIONS_RETRY_DELAY,
        onRetry: (error, attempt) => this.logger?.warn?.("service.operation.publicClientReadContract::retry", {
          attempt, functionName: params.functionName, address: params.address, error
        })
      });

      const duration = Date.now() - startTime;
      this.logger?.debug?.("service.operation.publicClientReadContract::completed", { functionName: params.functionName, address: params.address, duration });
      return result;
    } catch (error) {
      const duration = Date.now() - startTime;
      this.logger?.error?.("service.operation.publicClientReadContract::failed", {
        functionName: params.functionName, address: params.address,
        duration, error,
      });
      throw error;
    }
  }

  async archiveClientReadContract<
    const abi extends Abi | readonly unknown[],
    functionName extends ContractFunctionName<abi, "pure" | "view">,
    args extends ContractFunctionArgs<abi, "pure" | "view", functionName>,
  >(params: ReadContractParameters<abi, functionName, args>, retryOptions?: RetryOptions): Promise<ReadContractReturnType<abi, functionName, args>> {
    this.logger?.debug?.("service.operation.archiveClientReadContract::called", {
      functionName: params.functionName, address: params.address,
      blockNumber: params.blockNumber?.toString(), argsCount: Array.isArray(params.args) ? params.args.length : 0,
    });
    const startTime = Date.now();

    try {
      const result = await retry(async (bail, attempt) => {
        this.logger?.debug?.("service.operation.archiveClientReadContract::attempt", { attempt, functionName: params.functionName, address: params.address, blockNumber: params.blockNumber });

        try {
          const archiveClient = this.clientService.getArchiveClient();
          return await archiveClient.readContract(params);
        }

        catch (error: any) {
          // Don't retry logical errors (contract reverts, invalid params, etc.)
          // These represent permanent conditions that won't change with retries
          if (!this.errorClassifierService.isRetriableReadError(error)) {
            this.logger?.debug?.("service.operation.archiveClientReadContract::nonRetriable", {
              code: error?.code || error?.cause?.code || error?.cause?.cause?.code, functionName: params.functionName,
              address: params.address, blockNumber: params.blockNumber
            });
            bail(error);
          }
          this.logger?.debug?.("service.operation.archiveClientReadContract::retriable", {
            code: error?.code || error?.cause?.code || error?.cause?.cause?.code,
            functionName: params.functionName,
            address: params.address,
          });
          // For retriable errors (network issues, etc.), throw to trigger retry
          throw error;
        }
      },
      {
        retries: retryOptions?.retries ?? WRITE_READ_OPERATIONS_RETRY_COUNT,
        minTimeout: retryOptions?.interval ?? WRITE_READ_OPERATIONS_RETRY_DELAY,
        maxTimeout: retryOptions?.interval ?? WRITE_READ_OPERATIONS_RETRY_DELAY,
        onRetry: (error, attempt) => this.logger?.warn?.("service.operation.archiveClientReadContract::retry", {
          attempt, functionName: params.functionName, address: params.address,
          blockNumber: params.blockNumber, error,
        })
      });

      const duration = Date.now() - startTime;
      this.logger?.debug?.("service.operation.archiveClientReadContract::completed", { functionName: params.functionName, address: params.address, blockNumber: params.blockNumber?.toString(), duration });

      return result;
    } catch (error) {
      const duration = Date.now() - startTime;
      this.logger?.error?.("service.operation.archiveClientReadContract::failed", { functionName: params.functionName, address: params.address, blockNumber: params.blockNumber?.toString(), duration, error });
      throw error;
    }
  }

  /**
   * Estimates gas for a contract call with error handling.
   * On estimation failure, attempts to get detailed error reason via trace_call.
   * Throws NotEnoughFundsException if the contract returns ERROR_NOT_ENOUGH_FUNDS.
   * Throws GasEstimationException for other gas estimation errors.
   */
  async estimateGasForContractCall(params: WriteContractParams, senderAddress: Address): Promise<bigint> {
    try {
      const estimatedGas = await this.estimateContractGasWithBuffer(params, senderAddress);
      this.logger?.debug?.("service.operation.estimateGasForContractCall::completed", { functionName: params.functionName, address: params.address, estimatedGas: estimatedGas.toString() });
      return estimatedGas;
    }
    catch (gasError) {
      this.logger?.warn?.("service.operation.estimateGasForContractCall::fallback", { functionName: params.functionName, address: params.address, error: gasError });

      // Try to get detailed error reason via trace_call
      let reason: string | null = null;
      try {
        reason = await this.fetchReasonFromTraceCall(params, senderAddress);
      }
      catch (traceError) {
        this.logger?.error?.("service.operation.estimateGasForContractCall::traceFailed", { functionName: params.functionName, address: params.address, error: traceError });
        throw new GasEstimationException("Error on gas estimation");
      }
      // Check if this is a "not enough funds" error from the contract
      if (reason !== null && reason.includes(NotEnoughFundsException.ERROR_NOT_ENOUGH_FUNDS)) throw new NotEnoughFundsException(reason);
      throw new GasEstimationException(reason ?? "");
    }
  }

  /**
   * Estimates gas for a contract call with a configurable safety buffer.
   * Default is 10% buffer (multiplier 1.1), configurable via config.gasEstimationMultiplier.
   * Similar to web3's estimateGas but using viem.
   */
  private async estimateContractGasWithBuffer(params: WriteContractParams, senderAddress: Address): Promise<bigint> {
    const publicClient = this.clientService.getPublicClient();
    const multiplier = this.configService.getGasEstimationMultiplier();

    const gasEstimate = await publicClient.estimateContractGas({
      abi: params.abi,
      address: params.address,
      functionName: params.functionName,
      args: params.args,
      account: senderAddress,
    });

    // Apply configurable safety multiplier (default 10% buffer)
    const gasWithBuffer = BigInt(Math.ceil(Number(gasEstimate) * multiplier));

    this.logger?.debug?.("service.operation.estimateContractGasWithBuffer::completed", {
      functionName: params.functionName, address: params.address, rawEstimate: gasEstimate.toString(),
      withBuffer: gasWithBuffer.toString(), multiplier,
    });

    return gasWithBuffer;
  }

  /**
   * Fetches detailed error reason from trace_call when gas estimation fails.
   * This is similar to the web3 implementation in bb-distribution.
   */
  private async fetchReasonFromTraceCall(params: WriteContractParams, senderAddress: Address): Promise<string | null> {
    const publicClient = this.clientService.getPublicClient();
    this.logger?.debug?.("service.operation.fetchReasonFromTraceCall::called", { functionName: params.functionName, address: params.address });

    // Encode the function data for the trace_call
    const data = encodeFunctionData({ abi: params.abi, functionName: params.functionName, args: params.args });

    try {
      const trace = await publicClient.request({
        // @ts-ignore: advanced execution api with no built-in wrapper in viem
        method: "trace_call",
        params: [
          { data, from: senderAddress, to: params.address, gas: `0x${(30_000_000).toString(16)}`, gasPrice: "0x00" },
          ["trace"] as any,
          "latest" as any,
        ],
      });

      this.logger?.debug?.("service.operation.fetchReasonFromTraceCall::result", { trace: JSON.stringify(trace) });

      const output = (trace as any)?.output;
      if (!output || output === "0x" || output.length < 10) {
        return null;
      }

      // Decode the error reason (skip first 10 chars: 0x + 4 byte selector)
      try {
        const [reason] = decodeAbiParameters([{ type: "string" }], `0x${output.slice(10)}` as Hex);
        this.logger?.debug?.("service.operation.fetchReasonFromTraceCall::decoded", { reason });
        return reason;
      } catch (decodeError) {
        this.logger?.warn?.("service.operation.fetchReasonFromTraceCall::decodeFailed", { output });
        return null;
      }
    } catch (traceError) {
      this.logger?.warn?.("service.operation.fetchReasonFromTraceCall::failed", { error: traceError });
      throw traceError;
    }
  }
}
