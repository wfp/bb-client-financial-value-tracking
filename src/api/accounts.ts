import type {
  ProvisionWalletParams, AuthorizeWalletParams, RevokeWalletParams,
  ProvisionResult, AuthorizeResult,
} from "@/operations/account-operations";
import type { AccountCreationData, OperationResult } from "@/types";
import { AccountOperations } from "@/operations/account-operations";
import type { Logger } from "@/logger";

/**
 * client.accounts — wallet and account provisioning / authorization.
 *
 * Covers the full user-setup lifecycle: generating credentials, deploying a
 * proxy wallet, authorizing a key against it, assigning a role, and revoking.
 * All on-chain operations are ORG_ADMIN, signed by the deployer key from config.
 */
export interface AccountsApiConfig {
  accountOperations: AccountOperations;
  logger?: Logger;
}

export interface Accounts {
  createCredentials(): AccountCreationData;
  provision(params: ProvisionWalletParams): Promise<ProvisionResult>;
  authorize(params: AuthorizeWalletParams): Promise<AuthorizeResult>;
  revoke(params: RevokeWalletParams): Promise<OperationResult>;
}

export class AccountsApi implements Accounts {
  private readonly accountOperations: AccountOperations;

  constructor(config: AccountsApiConfig) {
    this.accountOperations = config.accountOperations;
  }

  // Synchronous, off-chain — generates a keypair and encrypts the private key.
  createCredentials(): AccountCreationData {
    return this.accountOperations.createAccountData();
  }

  // Deploy wallet + authorize + assign role. Result fields are nullable on
  // partial success — inspect them to handle recovery.
  provision(params: ProvisionWalletParams): Promise<ProvisionResult> {
    return this.accountOperations.provisionWallet(params);
  }

  // Re-authorize an existing wallet (e.g. key rotation). Same partial-success semantics.
  authorize(params: AuthorizeWalletParams): Promise<AuthorizeResult> {
    return this.accountOperations.authorizeWallet(params);
  }

  revoke(params: RevokeWalletParams): Promise<OperationResult> {
    return this.accountOperations.revokeWallet(params);
  }
}
