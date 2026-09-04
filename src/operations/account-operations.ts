import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { Abi, Hex, keccak256, parseEventLogs, stringToHex, toBytes, toHex, type Address, type Hash } from "viem";

import { Crypto } from '@/utils/crypto';

import { OrganizationService, TokenService, WalletService } from "@/contracts";
import { ConfigService, ReceiptService } from "@/chain";
import { Logger } from "@/logger";
import { AccountCreationData, BlockchainRoles, OperationResult } from "@/types";
import { TransactionFailedException } from "@/exception/transaction-failed.exception";
import { organizationAbi, proxyWalletAbi } from "@/abi/generated";
import { randomUUID } from "crypto";
import { CategoryTokenMappingNotFoundException } from "@/exception/category-token-mapping-not-found.exception";
import { TokenNotFoundException } from "@/exception/token-not-found.exception";

/**
 * Both steps may be null if the operation failed before or during that step.
 * A null result means the step did not complete — the consumer should inspect
 * which steps succeeded and handle recovery accordingly.
 */
export interface AuthorizeResult {
  walletAuthorization: OperationResult | null;
  roleAssignment: OperationResult | null;
}

export interface ProvisionResult extends AuthorizeResult {
  wallet: Address;
  walletCreation: OperationResult;
}

export interface DeployTokenResult {
  address: Address;
  clusterId: string;
  tokenCreation: OperationResult;
  metadataWrite: OperationResult | null;
}

export interface ProvisionWalletParams {
  blockchainAddress: Address;
  role: BlockchainRoles;
}

export interface AuthorizeWalletParams {
  blockchainAddress: Address;
  wallet: Address;
  role: BlockchainRoles;
}

export interface RevokeWalletParams {
  wallet: Address;
  blockchainAddress: Address;
}

export interface DeployTokenParams {
  category: string;
  startDate: Date;
  expireDate: Date;
}

export interface UpdateValidityParams {
  tokenAddress: Address;
  startDate: Date;
  expireDate: Date;
}


type AuthorizationContext = {
  wallet: Address;
  role: BlockchainRoles;
}

type UserAccountOperation = "ProxyAuthorization" | "RoleAssignment";

interface ValidateReceiptParams {
  hash: Hash;
  operation: UserAccountOperation;
  context: AuthorizationContext;
  abi: Abi;
  expectedEventName: string;
}

///////////////////////////////////////////////////////////////////////////////

export interface AccountOperationsConfig {
  configService: ConfigService;
  walletService: WalletService;
  tokenService: TokenService;
  organizationService: OrganizationService;
  receiptService: ReceiptService;
  logger?: Logger;
}

export class AccountOperations {
  private readonly configService: ConfigService;
  private readonly walletService: WalletService;
  private readonly tokenService: TokenService;
  private readonly organizationService: OrganizationService;
  private readonly receiptService: ReceiptService;
  private readonly logger?: Logger;

  constructor(config: AccountOperationsConfig) {
    this.configService = config.configService;
    this.walletService = config.walletService;
    this.tokenService = config.tokenService;
    this.organizationService = config.organizationService;
    this.receiptService = config.receiptService;
    this.logger = config.logger;
  }

  createAccountData(): AccountCreationData {
    this.logger?.debug?.('ops.account.createAccountData::called');
    try {
      const privateKey = generatePrivateKey();
      const account = privateKeyToAccount(privateKey);
      const crypto = new Crypto(this.configService.getCryptoKey());
      const { ciphertext, iv } = crypto.encryptText(privateKey);
      const result: AccountCreationData = {
        blockchainAddress: account.address,
        privateKeyEncrypted: ciphertext,
        initializationVector: iv,
      };
      this.logger?.debug?.('ops.account.createAccountData::completed', { blockchainAddress: result.blockchainAddress });
      return result;
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      this.logger?.error?.('ops.account.createAccountData::failed', { error, errorMessage });
      throw error;
    }
  }

  async provisionWallet(params: ProvisionWalletParams): Promise<ProvisionResult> {
    this.logger?.debug?.("ops.account.provisionWallet::called", { role: params.role });
    const startTime = Date.now();

    const privateKey = this.configService.getDeployerAuthorizedSecret();
    const walletFactory = this.configService.getWalletFactoryAddress();

    const hash = await this.walletService.deployNewProxyWallet({ privateKey, walletFactory, role: params.role });

    const receipt = await this.receiptService.getTransactionReceipt(hash);
    if (!receipt) throw new TransactionFailedException("deployNewProxyWallet", hash, "no receipt");
    if (receipt.status !== "success") throw new TransactionFailedException("deployNewProxyWallet", hash, receipt.status);

    const wallet = this.walletService.parseWalletCreatedEventForAddress(receipt.logs);

    const authorized = await this.authorizeWallet({
      blockchainAddress: params.blockchainAddress,
      wallet,
      role: params.role,
    });

    this.logger?.debug?.("ops.account.provisionWallet::completed", { role: params.role, wallet, duration: Date.now() - startTime });
    return { wallet, walletCreation: { hash, receipt }, ...authorized };
  }

  async authorizeWallet(params: AuthorizeWalletParams): Promise<AuthorizeResult> {
    this.logger?.debug?.('ops.account.authorizeWallet::called', { role: params.role, wallet: params.wallet, blockchainAddress: params.blockchainAddress });
    const startTime = Date.now();

    const organization = this.configService.getOrganizationContractAddress();
    const privateKey = this.configService.getDeployerAuthorizedSecret();
    const context: AuthorizationContext = { wallet: params.wallet, role: params.role };

    const walletAuthHash = await this.walletService.authorize({
      privateKey,
      organization,
      account: params.blockchainAddress,
      wallet: params.wallet,
    });

    const walletAuthorization = await this.validateReceipt({
      hash: walletAuthHash,
      operation: 'ProxyAuthorization',
      context,
      abi: proxyWalletAbi,
      expectedEventName: 'Authorized',
    });

    if (!walletAuthorization) {
      this.logger?.error?.('ops.account.authorizeWallet::proxyAuthorization::failed', { role: params.role, wallet: params.wallet });
      return { walletAuthorization: null, roleAssignment: null };
    }

    this.logger?.debug?.('ops.account.authorizeWallet::proxyAuthorization::completed', { role: params.role, hash: walletAuthHash });

    const roleHash = keccak256(toBytes(params.role));
    const roleAssignmentHash = await this.organizationService.adjustUserRole({
      privateKey,
      organization,
      account: params.wallet,
      role: roleHash,
    });

    const roleAssignment = await this.validateReceipt({
      hash: roleAssignmentHash,
      operation: 'RoleAssignment',
      context,
      abi: organizationAbi,
      expectedEventName: 'RoleAdjusted',
    });

    if (!roleAssignment) {
      this.logger?.error?.('ops.account.authorizeWallet::roleAssignment::failed', { role: params.role, wallet: params.wallet });
      return { walletAuthorization, roleAssignment: null };
    }

    this.logger?.debug?.('ops.account.authorizeWallet::completed', { role: params.role, wallet: params.wallet, duration: Date.now() - startTime });
    return { walletAuthorization, roleAssignment };
  }

  async revokeWallet(params: RevokeWalletParams): Promise<OperationResult> {
    this.logger?.debug?.("ops.account.revokeWallet::called", { wallet: params.wallet, blockchainAddress: params.blockchainAddress });
    const startTime = Date.now();

    const privateKey = this.configService.getDeployerAuthorizedSecret();
    const organization = this.configService.getOrganizationContractAddress();

    const hash = await this.walletService.deauthorize({
      privateKey,
      organization,
      account: params.blockchainAddress,
      wallet: params.wallet
    });

    const receipt = await this.receiptService.getTransactionReceipt(hash);
    if (!receipt) throw new TransactionFailedException("revokeWallet", hash, "no receipt");
    if (receipt.status !== "success") throw new TransactionFailedException("revokeWallet", hash, receipt.status);

    this.logger?.debug?.("ops.account.revokeWallet::completed", { wallet: params.wallet, blockchainAddress: params.blockchainAddress, hash, duration: Date.now() - startTime })
    return { hash, receipt };
  }

  async deployToken(params: DeployTokenParams): Promise<DeployTokenResult> {
    this.logger?.debug?.("ops.account.deployToken::called", { category: params.category, start: params.startDate.toISOString(), expire: params.expireDate.toISOString() });
    const startTime = Date.now();

    const privateKey = this.configService.getDeployerAuthorizedSecret();
    const organization = this.configService.getOrganizationContractAddress();
    const tokenFactory = this.configService.getTokenFactoryAddress();
    const decimals = this.configService.getCurrency().fractionDigits;

    const symbol = this.categoryToTokenId(params.category);
    const clusterId = this.generateClusterId();

    const deployHash = await this.tokenService.deployNewExpiringToken({
      privateKey,
      tokenFactory, organization, clusterId,
      category: params.category, decimals,
      name: symbol, symbol: symbol,
      startTimestamp: BigInt(Math.floor(params.startDate.getTime() / 1000)),
      expireTimestamp: BigInt(Math.floor(params.expireDate.getTime() / 1000))
    });

    const deployReceipt = await this.receiptService.getTransactionReceipt(deployHash);
    if (!deployReceipt) throw new TransactionFailedException("deployToken", deployHash, "no receipt");
    if (deployReceipt.status !== "success") throw new TransactionFailedException("deployToken", deployHash, deployReceipt.status);

    const token = await this.tokenService.getById(clusterId);
    if (token == null) throw new TokenNotFoundException({ id: clusterId });

    this.tokenService.invalidateTokenCache();
    const tokenCreation = { hash: deployHash, receipt: deployReceipt };

    const metadata = stringToHex(JSON.stringify({ symbol }));
    const metadataWriteHash = await this.tokenService.setMetadata({ privateKey, token, metadata });
    const metadataWriteReceipt = await this.receiptService.getTransactionReceipt(metadataWriteHash);

    if (!metadataWriteReceipt || metadataWriteReceipt.status !== "success") {
      this.logger?.error?.("ops.account.deployToken::failed", { category: params.category, address: token, clusterId, metadataWriteHash });
      return { address: token, clusterId, tokenCreation, metadataWrite: null }
    }

    const metadataWrite = { hash: metadataWriteHash, receipt: metadataWriteReceipt };

    this.logger?.debug?.("ops.account.deployToken::completed", { category: params.category, deployHash, setMetadataHash: metadataWriteHash, duration: Date.now() - startTime })
    return { address: token, clusterId, tokenCreation, metadataWrite }
  };

  async updateTokenValidity(params: UpdateValidityParams): Promise<OperationResult> {
    this.logger?.debug?.("ops.account.updateTokenValidity::called", { token: params.tokenAddress, start: params.startDate.toISOString(), expire: params.expireDate.toISOString() });
    const startTime = Date.now();

    const privateKey = this.configService.getDeployerAuthorizedSecret();
    const validFrom = BigInt(Math.floor(params.startDate.getTime() / 1000));
    const validUntil = BigInt(Math.floor(params.expireDate.getTime() / 1000));

    const hash = await this.tokenService.updateValidity({
      privateKey,
      token: params.tokenAddress,
      validFrom,
      validUntil,
    });

    const receipt = await this.receiptService.getTransactionReceipt(hash);
    if (!receipt) throw new TransactionFailedException("updateTokenValidity", hash, "no receipt");
    if (receipt.status !== "success") throw new TransactionFailedException("updateTokenValidity", hash, receipt.status);

    // token validity window changed — cached token list is stale
    this.tokenService.invalidateTokenCache();

    this.logger?.debug?.("ops.account.updateTokenValidity::completed", { token: params.tokenAddress, hash, duration: Date.now() - startTime });
    return { hash, receipt };
  }

  /**
   * Waits for a transaction receipt, validates status, and checks for an expected
   * event in the logs. Returns the OperationResult on success, null on failure.
   * Throws only on unexpected errors (e.g. event decoding crash).
   */
  private async validateReceipt(params: ValidateReceiptParams): Promise<OperationResult | null> {
    const { hash, operation, context, abi, expectedEventName } = params;

    const receipt = await this.receiptService.getTransactionReceipt(hash);

    if (!receipt) {
      this.logger?.error?.(`ops.account.validateReceipt::failed`, { message: "No receipt", operation, hash, ...context });
      return null;
    }

    if (receipt.status !== 'success') {
      this.logger?.error?.(`ops.account.validateReceipt::failed`, { message: "Transaction failed", operation, hash, status: receipt.status, ...context });
      return null;
    }

    try {
      const decodedEvents = parseEventLogs({ abi, logs: receipt.logs });
      const hasExpectedEvent = decodedEvents.some((e) => e.eventName === expectedEventName);

      if (!hasExpectedEvent) {
        this.logger?.error?.(`ops.account.validateReceipt::failed`, {
          message: `Expected event ${expectedEventName} missing`,
          operation, hash, expectedEventName, actualEvents: decodedEvents.map((e) => e.eventName), wallet: context.wallet, role: context.role,
        });
        return null;
      }
      this.logger?.debug?.(`ops.account.validateReceipt::completed`, {
        operation, hash, eventsCount: decodedEvents.length, events: decodedEvents.map((e) => ({ eventName: e.eventName })),
        wallet: context.wallet, role: context.role,
      });
      return { hash, receipt };
    } catch (error: unknown) {
      if (error instanceof TransactionFailedException) throw error;
      const errorMessage = error instanceof Error ? error.message : String(error);
      this.logger?.error?.("ops.account.validateReceipt::failed", { operation, hash, error: errorMessage });
      return null;
    }


  }

  private categoryToTokenId(category: string): string {
    const mapping = this.configService.getCategoryToTokenIdMapping();
    if (!mapping[category]) throw new CategoryTokenMappingNotFoundException(category);
    return mapping[category]
  }

  private generateClusterId(): Hex {
    const uuid = randomUUID();
    return keccak256(toHex(uuid));
  }
}
