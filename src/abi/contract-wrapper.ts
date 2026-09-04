import type { Abi, Address, ContractFunctionArgs, ContractFunctionName, ContractFunctionReturnType, Hash, Hex } from "viem";
import { OperationService } from "@/chain/operation";
import { Logger } from "../logger";

export interface AbiWrapperConfig<TAbi> {
  operationService: OperationService;
  contractName: string;
  abi: TAbi;
  logger?: Logger;
}

export class AbiWrapper<TAbi extends Abi> {
  public readonly contractName: string;
  private readonly abi: TAbi;
  private readonly operationService: OperationService;
  private readonly logger?: Logger;

  constructor(config: AbiWrapperConfig<TAbi>) {
    this.contractName = config.contractName;
    this.operationService = config.operationService;
    this.abi = config.abi;
    this.logger = config.logger;
  }

  async write<TFunctionName extends ContractFunctionName<TAbi, "payable" | "nonpayable">>(params: {
    contractAddress: Address,
    privateKey: Hex,
    functionName: TFunctionName,
    args: ContractFunctionArgs<TAbi, "payable" | "nonpayable", TFunctionName>
  }): Promise<Hash> {
    this.logger?.debug?.(`abi.${this.contractName}.${params.functionName}::write`, { args: params.args });
    const result = await this.operationService.walletClientWriteContract(params.privateKey, {
      address: params.contractAddress,
      abi: this.abi,
      functionName: params.functionName,
      args: params.args as unknown[]
    });
    this.logger?.debug?.(`abi.${this.contractName}.${params.functionName}::writeResult`, { result });
    return result;
  }

  async read<TFunctionName extends ContractFunctionName<TAbi, "pure" | "view">>(params: {
    contractAddress: Address,
    functionName: TFunctionName,
    args: ContractFunctionArgs<TAbi, "pure" | "view", TFunctionName>
  }): Promise<ContractFunctionReturnType<TAbi, "pure" | "view", TFunctionName>> {
    this.logger?.debug?.(`abi.${this.contractName}.${params.functionName}::read`, { args: params.args });
    const result = await this.operationService.publicClientReadContract({
      address: params.contractAddress,
      abi: this.abi,
      functionName: params.functionName,
      args: params.args
    });
    this.logger?.debug?.(`abi.${this.contractName}.${params.functionName}::readResult`, { result });
    return result;
  }

  async readArchive<TFunctionName extends ContractFunctionName<TAbi, "pure" | "view">>(params: {
    contractAddress: Address,
    functionName: TFunctionName,
    args: ContractFunctionArgs<TAbi, "pure" | "view", TFunctionName>
    blockNumber?: bigint
  }): Promise<ContractFunctionReturnType<TAbi, "pure" | "view", TFunctionName>> {
    this.logger?.debug?.(`abi.${this.contractName}.${params.functionName}::readArchive`, { args: params.args });
    const result = await this.operationService.archiveClientReadContract({
      address: params.contractAddress,
      abi: this.abi,
      functionName: params.functionName,
      args: params.args,
      blockNumber: params.blockNumber
    });
    this.logger?.debug?.(`abi.${this.contractName}.${params.functionName}::readArchiveResult`, { result });
    return result;
  }

  // async queryEvents<TEventName extends ContractEventName<TAbi>>(
  //   eventName: TEventName,
  //   options?: Omit<GetContractEventsParameters<TAbi, TEventName>, "abi" | "address" | "eventName">
  // ) {
  //   this.logger?.debug?.(`abi.${this.contractName}.${eventName}::query`, { options });
  //   throw new Error("TODO: support for historical event querying -> need to expose client method for getContractEvents()")
  // }

  // async subscribeEvent<TEventName extends ContractEventName<TAbi>>(
  //   eventName: TEventName,
  //   onLogs: (logs: any[]) => void,
  //   onError?: (error: Error) => void
  // ) {
  //   this.logger?.debug?.(`abi.${this.contractName}.${eventName}::subscribe`);
  //   throw new Error("TODO: support for event subscription -> need to expose client method for watchContractEvent()")
  // }
}
