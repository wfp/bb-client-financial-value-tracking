import type { Address, Hash, Hex } from "viem";

import { AbiWrapper } from "@/abi/contract-wrapper";
import { organizationAbi } from "@/abi/generated";
import { Logger } from "@/logger";

export interface OrganizationServiceConfig {
  organizationAbiWrapper: AbiWrapper<typeof organizationAbi>;
  logger?: Logger;
}

export interface PauseParams {
  privateKey: Hex;
  organization: Address;
}

export interface UnpauseParams {
  privateKey: Hex;
  organization: Address;
}

export interface AuthorizeTransferParams {
  privateKey: Hex;
  organization: Address;
  fromRole: Hex;
  toRole: Hex;
}

export interface RevokeTransferParams {
  privateKey: Hex;
  organization: Address;
  fromRole: Hex;
  toRole: Hex;
}

export interface AdjustUserRoleParams {
  privateKey: Hex;
  organization: Address;
  account: Address;
  role: Hex;
}

export interface IsPausedParams {
  organization: Address;
}

export interface UserRoleParams {
  organization: Address;
  account: Address;
}

export interface IsTransferAuthorizedParams {
  organization: Address;
  fromRole: Hex;
  toRole: Hex;
}

export interface IsAdminParams {
  organization: Address;
  account: Address;
}

export interface IsAdminManagerParams {
  organization: Address;
  account: Address;
}

export class OrganizationService {
  private readonly scOrganizationAbi: AbiWrapper<typeof organizationAbi>;
  private readonly logger?: Logger;

  constructor(config: OrganizationServiceConfig) {
    this.scOrganizationAbi = config.organizationAbiWrapper;
    this.logger = config.logger;
  }

  async pause(params: PauseParams): Promise<Hash> {
    this.logger?.debug?.("service.organization.pause::called", { organization: params.organization });
    const hash = await this.scOrganizationAbi.write({
      privateKey: params.privateKey,
      contractAddress: params.organization,
      functionName: "pause",
      args: []
    });
    this.logger?.debug?.("service.organization.pause::completed", { hash });
    return hash;
  }

  async unpause(params: UnpauseParams): Promise<Hash> {
    this.logger?.debug?.("service.organization.unpause::called", { organization: params.organization });
    const hash = await this.scOrganizationAbi.write({
      privateKey: params.privateKey,
      contractAddress: params.organization,
      functionName: "unpause",
      args: []
    });
    this.logger?.debug?.("service.organization.unpause::completed", { hash });
    return hash;
  }

  async authorizeTransfer(params: AuthorizeTransferParams): Promise<Hash> {
    this.logger?.debug?.("service.organization.authorizeTransfer::called", { organization: params.organization, fromRole: params.fromRole, toRole: params.toRole });
    const hash = await this.scOrganizationAbi.write({
      privateKey: params.privateKey,
      contractAddress: params.organization,
      functionName: "authorizeTransfer",
      args: [params.fromRole, params.toRole]
    });
    this.logger?.debug?.("service.organization.authorizeTransfer::completed", { hash });
    return hash;
  }

  async revokeTransfer(params: RevokeTransferParams): Promise<Hash> {
    this.logger?.debug?.("service.organization.revokeTransfer::called", { organization: params.organization, fromRole: params.fromRole, toRole: params.toRole });
    const hash = await this.scOrganizationAbi.write({
      privateKey: params.privateKey,
      contractAddress: params.organization,
      functionName: "revokeTransfer",
      args: [params.fromRole, params.toRole]
    });
    this.logger?.debug?.("service.organization.revokeTransfer::completed", { hash });
    return hash;
  }

  async adjustUserRole(params: AdjustUserRoleParams): Promise<Hash> {
    this.logger?.debug?.("service.organization.adjustUserRole::called", { organization: params.organization, account: params.account, role: params.role });
    const hash = await this.scOrganizationAbi.write({
      privateKey: params.privateKey,
      contractAddress: params.organization,
      functionName: "adjustUserRole",
      args: [params.account, params.role]
    });
    this.logger?.debug?.("service.organization.adjustUserRole::completed", { hash });
    return hash;
  }

  async isPaused(params: IsPausedParams): Promise<boolean> {
    this.logger?.debug?.("service.organization.isPaused::called", { organization: params.organization });
    const paused = await this.scOrganizationAbi.read({
      contractAddress: params.organization,
      functionName: "paused",
      args: []
    });
    this.logger?.debug?.("service.organization.isPaused::completed", { organization: params.organization, paused });
    return paused;
  }

  async userRole(params: UserRoleParams): Promise<Hex> {
    this.logger?.debug?.("service.organization.userRole::called", { organization: params.organization, account: params.account });
    const role = await this.scOrganizationAbi.read({
      contractAddress: params.organization,
      functionName: "userRole",
      args: [params.account]
    });
    this.logger?.debug?.("service.organization.userRole::completed", { organization: params.organization, account: params.account, role });
    return role;
  }

  async isTransferAuthorized(params: IsTransferAuthorizedParams): Promise<boolean> {
    this.logger?.debug?.("service.organization.isTransferAuthorized::called", { organization: params.organization, fromRole: params.fromRole, toRole: params.toRole });
    const authorized = await this.scOrganizationAbi.read({
      contractAddress: params.organization,
      functionName: "isTransferAuthorized",
      args: [params.fromRole, params.toRole]
    });
    this.logger?.debug?.("service.organization.isTransferAuthorized::completed", { authorized });
    return authorized;
  }

  async isAdmin(params: IsAdminParams): Promise<boolean> {
    this.logger?.debug?.("service.organization.isAdmin::called", { organization: params.organization, account: params.account });
    const admin = await this.scOrganizationAbi.read({
      contractAddress: params.organization,
      functionName: "isAdmin",
      args: [params.account]
    });
    this.logger?.debug?.("service.organization.isAdmin::completed", { account: params.account, admin });
    return admin;
  }

  async isAdminManager(params: IsAdminManagerParams): Promise<boolean> {
    this.logger?.debug?.("service.organization.isAdminManager::called", { organization: params.organization, account: params.account });
    const adminManager = await this.scOrganizationAbi.read({
      contractAddress: params.organization,
      functionName: "isAdminManager",
      args: [params.account]
    });
    this.logger?.debug?.("service.organization.isAdminManager::completed", { account: params.account, adminManager });
    return adminManager;
  }
}
