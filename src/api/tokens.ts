import type { LoadParams, UnloadParams, SwapParams } from "@/operations/value-operations";
import type { DeployTokenParams, UpdateValidityParams, DeployTokenResult } from "@/operations/account-operations";
import type { OperationResult } from "@/types";
import { ValueOperations } from "@/operations/value-operations";
import { AccountOperations } from "@/operations/account-operations";
import type { Logger } from "@/logger";

/**
 * client.tokens - token supply operations and token lifecycle.
 *
 * Supply-side value operations (mint/burn/swap change how much exists or what
 * type) plus token deployment and validity management. All ORG_ADMIN, signed
 * by the deployer key resolved from config.
 *
 * Value movement between wallets (spend / adjust) lives on client.transfers -
 * those generate on-chain transaction records; these do not.
 */
export interface TokensApiConfig {
  valueOperations: ValueOperations;
  accountOperations: AccountOperations;
  logger?: Logger;
}

export interface Tokens {
  /** Mints value of a token into one or more wallets. This is how assistance is issued to wallets. */
  load(params: LoadParams): Promise<OperationResult>;
  /** Burns value back out of a wallet, the inverse of {@link Tokens.load}. */
  reclaim(params: UnloadParams): Promise<OperationResult>;
  /** Exchanges one token for another within a wallet, converting both sides at their configured precision. */
  swap(params: SwapParams): Promise<OperationResult>;
  /**
   * Creates a new token with a validity window, then writes its metadata.
   * The metadata step is nullable on partial success; see the [error handling documentation](docs/errors.md).
   */
  deploy(params: DeployTokenParams): Promise<DeployTokenResult>;
  /** Changes an existing token's validity window. */
  updateValidity(params: UpdateValidityParams): Promise<OperationResult>;
}

export class TokensApi implements Tokens {
  private readonly valueOperations: ValueOperations;
  private readonly accountOperations: AccountOperations;

  constructor(config: TokensApiConfig) {
    this.valueOperations = config.valueOperations;
    this.accountOperations = config.accountOperations;
  }

  load(params: LoadParams): Promise<OperationResult> {
    return this.valueOperations.load(params);
  }

  reclaim(params: UnloadParams): Promise<OperationResult> {
    return this.valueOperations.unload(params);
  }

  swap(params: SwapParams): Promise<OperationResult> {
    return this.valueOperations.swap(params);
  }

  deploy(params: DeployTokenParams): Promise<DeployTokenResult> {
    return this.accountOperations.deployToken(params);
  }

  updateValidity(params: UpdateValidityParams): Promise<OperationResult> {
    return this.accountOperations.updateTokenValidity(params);
  }
}
