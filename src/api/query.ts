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
 * client.query — application-level reads.
 *
 * Balances, token enumeration, accounting rollups, and org-state reads.
 * No signing, no gas, no side effects. Returns natural on-chain types
 * (BigNumber for amounts, Address, TokenContract) — no WFP-shaped wrappers.
 */
export interface QueryApiConfig {
  queryOperations: QueryOperations;
  logger?: Logger;
}

export interface Query {
  balance(params: BalanceParams): Promise<Balance>;
  balanceDetailed(params: BalanceDetailedParams): Promise<BalancePerTokenStatus>;
  balanceForTokens(params: BalanceForTokensParams): Promise<BigNumber[]>;
  tokens(params: TokensParams): Promise<TokenContract[]>;
  tokenBalances(params: TokenBalancesParams): Promise<TokensPerCategoryWithBalance[]>;
  tokenAccounting(params: TokenAccountingParams): Promise<TokenAccounting>;
  isAuthorized(params: IsAuthorizedParams): Promise<boolean>;
  isPaused(): Promise<boolean>;
  userRole(params: UserRoleParams): Promise<Hex>;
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
