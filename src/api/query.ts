import type { Hex } from "viem";

import type {
  BalanceParams, BalanceDetailedParams, BalanceForTokensParams,
  TokensParams, TokenBalancesParams, TokenAccountingParams,
  IsAuthorizedParams, UserRoleParams, IsTransferAuthorizedParams,
} from "@/operations/query-operations";
import { QueryOperations } from "@/operations/query-operations";
import type {
  Balance, BalancePerTokenStatus, TokenContract, TokensPerCategoryWithBalance, TokenAccounting,
} from "@/types";
import type { BigNumber } from "@/utils/big-number";
import type { Logger } from "@/logger";

/**
 * client.query - application-level reads.
 *
 * Balances, token enumeration, accounting rollups, and org-state reads.
 * Returns natural on-chain types (BigNumber for amounts, Address, TokenContract).
 */
export interface QueryApiConfig {
  queryOperations: QueryOperations;
  logger?: Logger;
}

export interface Query {
  /** Returns the summed value per category for a wallet, at a given token status. */
  balance(params: BalanceParams): Promise<Balance>;
  /** Returns the wallet split into one balance per status (active, expired, future, and so on). */
  balanceDetailed(params: BalanceDetailedParams): Promise<BalancePerTokenStatus>;
  /** Returns the wallet's balance in each of a specific list of tokens. */
  balanceForTokens(params: BalanceForTokensParams): Promise<BigNumber[]>;
  /** Returns the organisation's token catalogue, optionally filtered by expiration status. */
  tokens(params: TokensParams): Promise<TokenContract[]>;
  /** Returns the individual tokens a wallet holds, with balances, grouped by category. */
  tokenBalances(params: TokenBalancesParams): Promise<TokensPerCategoryWithBalance[]>;
  /**
   * Returns the signed value flows for a token (minted, burned, spend and adjust in/out) for reconciliation.
   * Reads at a specific block, so it takes a Block obtained from the network namespace.
   */
  tokenAccounting(params: TokenAccountingParams): Promise<TokenAccounting>;
  /** Reports whether an account is authorised on a wallet. */
  isAuthorized(params: IsAuthorizedParams): Promise<boolean>;
  /** Reports whether the organisation contract is paused. */
  isPaused(): Promise<boolean>;
  /** Returns the role assigned to an account. */
  userRole(params: UserRoleParams): Promise<Hex>;
  /** Reports whether one role may transfer to another. */
  isTransferAuthorized(params: IsTransferAuthorizedParams): Promise<boolean>;
}

export class QueryApi implements Query {
  private readonly queryOperations: QueryOperations;

  constructor(config: QueryApiConfig) {
    this.queryOperations = config.queryOperations;
  }

  balance(params: BalanceParams): Promise<Balance> {
    return this.queryOperations.balance(params);
  }

  balanceDetailed(params: BalanceDetailedParams): Promise<BalancePerTokenStatus> {
    return this.queryOperations.balanceDetailed(params);
  }

  balanceForTokens(params: BalanceForTokensParams): Promise<BigNumber[]> {
    return this.queryOperations.balanceForTokens(params);
  }

  tokens(params: TokensParams): Promise<TokenContract[]> {
    return this.queryOperations.tokens(params);
  }

  tokenBalances(params: TokenBalancesParams): Promise<TokensPerCategoryWithBalance[]> {
    return this.queryOperations.tokenBalances(params);
  }

  tokenAccounting(params: TokenAccountingParams): Promise<TokenAccounting> {
    return this.queryOperations.tokenAccounting(params);
  }

  isAuthorized(params: IsAuthorizedParams): Promise<boolean> {
    return this.queryOperations.isAuthorized(params);
  }

  isPaused(): Promise<boolean> {
    return this.queryOperations.isPaused();
  }

  userRole(params: UserRoleParams): Promise<Hex> {
    return this.queryOperations.userRole(params);
  }

  isTransferAuthorized(params: IsTransferAuthorizedParams): Promise<boolean> {
    return this.queryOperations.isTransferAuthorized(params);
  }
}
