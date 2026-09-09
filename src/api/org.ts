import type { Hash } from "viem";
import { keccak256, toBytes } from "viem";

import { ReceiptService, ConfigService } from "@/chain";
import { OrganizationService } from "@/contracts";
import { BlockchainRoles, OperationResult } from "@/types";
import { TransactionFailedException } from "@/exception/transaction-failed.exception";
import type { Logger } from "@/logger";

/**
 * client.org - organisation configuration and control.
 *
 * Foundational ORG_ADMIN operations for setting up and controlling the org contract itself: the transfer-authorisation matrix (which roles may transfer
 * to which) and the global pause switch.
 *
 * These are single raw contract writes, delegated directly to the {@link OrganizationService}
 * This class still owns the operations-layer responsibilities: resolving the deployer key and org address from config, hashing role names, and awaiting the receipt.
 */
export interface OrgApiConfig {
  organizationService: OrganizationService;
  receiptService: ReceiptService;
  configService: ConfigService;
  logger?: Logger;
}

export interface TransferAuthorizationParams {
  fromRole: BlockchainRoles;
  toRole: BlockchainRoles;
}

export interface Org {
  /** Permits holders of one role to transfer to holders of another, an entry in the transfer-authorisation matrix. */
  authorizeTransfer(params: TransferAuthorizationParams): Promise<OperationResult>;
  /** Removes a transfer permission from the authorisation matrix. */
  revokeTransfer(params: TransferAuthorizationParams): Promise<OperationResult>;
  /** Halts operations on the organisation contract. */
  pause(): Promise<OperationResult>;
  /** Lifts a pause. */
  unpause(): Promise<OperationResult>;
}

export class OrgApi implements Org {
  private readonly organizationService: OrganizationService;
  private readonly receiptService: ReceiptService;
  private readonly configService: ConfigService;

  constructor(config: OrgApiConfig) {
    this.organizationService = config.organizationService;
    this.receiptService = config.receiptService;
    this.configService = config.configService;
  }

  async authorizeTransfer(params: TransferAuthorizationParams): Promise<OperationResult> {
    const hash = await this.organizationService.authorizeTransfer({
      privateKey: this.configService.getDeployerAuthorizedSecret(),
      organization: this.configService.getOrganizationContractAddress(),
      fromRole: keccak256(toBytes(params.fromRole)),
      toRole: keccak256(toBytes(params.toRole)),
    });
    return this.waitAndValidate("authorizeTransfer", hash);
  }

  async revokeTransfer(params: TransferAuthorizationParams): Promise<OperationResult> {
    const hash = await this.organizationService.revokeTransfer({
      privateKey: this.configService.getDeployerAuthorizedSecret(),
      organization: this.configService.getOrganizationContractAddress(),
      fromRole: keccak256(toBytes(params.fromRole)),
      toRole: keccak256(toBytes(params.toRole)),
    });
    return this.waitAndValidate("revokeTransfer", hash);
  }

  async pause(): Promise<OperationResult> {
    const hash = await this.organizationService.pause({
      privateKey: this.configService.getDeployerAuthorizedSecret(),
      organization: this.configService.getOrganizationContractAddress(),
    });
    return this.waitAndValidate("pause", hash);
  }

  async unpause(): Promise<OperationResult> {
    const hash = await this.organizationService.unpause({
      privateKey: this.configService.getDeployerAuthorizedSecret(),
      organization: this.configService.getOrganizationContractAddress(),
    });
    return this.waitAndValidate("unpause", hash);
  }

  private async waitAndValidate(operation: string, hash: Hash): Promise<OperationResult> {
    const receipt = await this.receiptService.getTransactionReceipt(hash);
    if (!receipt) throw new TransactionFailedException(operation, hash, "no receipt");
    if (receipt.status !== "success") throw new TransactionFailedException(operation, hash, receipt.status);
    return { hash, receipt };
  }
}
