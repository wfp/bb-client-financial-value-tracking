import type { Address, Block, Hex } from "viem";
import { keccak256, toBytes } from "viem";

import { OrganizationService, TokenService, WalletService } from "@/contracts";
import { ConfigService} from "@/chain";
import { Logger } from "@/logger";
import { BigNumber } from "@/utils/big-number";
import { mapLimit } from "@/utils/promise-concurrency";
import {
  Balance, BalancePerTokenStatus, BlockchainRoles, CategoryBalance, ExpirationTokenType, ExpirationTokenTypes,
  TokenAccounting, TokenContract, TokenStatus, TokensPerCategoryWithBalance
} from "@/types";

export interface QueryOperationsConfig {
  configService: ConfigService;
  tokenService: TokenService;
  walletService: WalletService;
  organizationService: OrganizationService;
  logger?: Logger;
}

export interface BalanceParams {
  wallet: Address;
  categories?: string[];
  blockNumber?: bigint;
}

export interface BalanceDetailedParams {
  wallet: Address;
  categories?: string[];
  date?: Date;
  blockNumber?: bigint;
}

export interface BalanceForTokensParams {
  wallet: Address;
  tokens: Address[];
  blockNumber?: bigint;
}

export interface TokensParams {
  expirationTokenType?: ExpirationTokenType;
}

export interface TokenBalancesParams {
  wallet: Address;
  categories?: string[];
  expirationTokenType?: ExpirationTokenType;
  blockNumber?: bigint;
}

export interface TokenAccountingParams {
  category: string;
  role: BlockchainRoles;
  block: Block;
  expirationTokenType?: ExpirationTokenType;
}

export interface IsAuthorizedParams {
  wallet: Address;
  account: Address;
}

export interface UserRoleParams {
  account: Address;
}

export interface IsTransferAuthorizedParams {
  fromRole: BlockchainRoles;
  toRole: BlockchainRoles;
}

export class QueryOperations {
  private readonly configService: ConfigService;
  private readonly tokenService: TokenService;
  private readonly walletService: WalletService;
  private readonly organizationService: OrganizationService;
  private readonly logger?: Logger;

  constructor(config: QueryOperationsConfig) {
    this.configService = config.configService;
    this.tokenService = config.tokenService;
    this.walletService = config.walletService;
    this.organizationService = config.organizationService;
    this.logger = config.logger;
  }

  // ---------------------------------------------------------------------------
  // balances
  // ---------------------------------------------------------------------------

  async balance(params: BalanceParams): Promise<Balance> {
    this.logger?.debug?.("ops.query.balance::called", { wallet: params.wallet, categories: params.categories, blockNumber: params.blockNumber });
    const startTime = Date.now();

    const categories = params.categories ?? Object.keys(this.configService.getCategoryToTokenIdMapping());

    const balance = await this.walletService.getBalance({
      wallet: params.wallet,
      categories,
      status: "active",
      expirationTokenType: ExpirationTokenTypes.active,
      blockNumber: params.blockNumber,
    });

    this.logger?.debug?.("ops.query.balance::completed", { wallet: params.wallet, categoriesCount: balance.categories.length, duration: Date.now() - startTime });
    return balance;
  }

  async balanceDetailed(params: BalanceDetailedParams): Promise<BalancePerTokenStatus> {
    this.logger?.debug?.("ops.query.balanceDetailed::called", { wallet: params.wallet, categories: params.categories, blockNumber: params.blockNumber });
    const startTime = Date.now();

    const categories = params.categories ?? Object.keys(this.configService.getCategoryToTokenIdMapping());
    const date = params.date ?? new Date();

    const tokensPerCategory = await this.walletService.getBalanceForCategories({
      wallet: params.wallet,
      categories,
      expirationTokenType: ExpirationTokenTypes.all,
      blockNumber: params.blockNumber,
    });

    const statuses: TokenStatus[] = ["active", "inactive", "expired", "future", "all"];
    const sums = new Map<TokenStatus, Map<string, BigNumber>>();
    for (const status of statuses) {
      const perCategory = new Map<string, BigNumber>();
      for (const category of categories) perCategory.set(category, new BigNumber(0));
      sums.set(status, perCategory);
    }

    const add = (status: TokenStatus, category: string, value: BigNumber) => {
      const perCategory = sums.get(status)!;
      perCategory.set(category, perCategory.get(category)!.plus(value));
    };

    for (const { category, tokens } of tokensPerCategory) {
      for (const token of tokens) {
        const expired = TokenService.isExpired(date, token);
        const future = TokenService.isFuture(date, token);

        add("all", category, token.balance);
        if (expired) add("expired", category, token.balance);
        if (future) add("future", category, token.balance);
        if (expired || future) add("inactive", category, token.balance);
        else add("active", category, token.balance);
      }
    }

    const toBalance = (status: TokenStatus): Balance => ({
      wallet: params.wallet,
      status,
      blockNumber: params.blockNumber,
      categories: categories.map((category): CategoryBalance => ({ category, value: sums.get(status)!.get(category)! })),
    });

    const result: BalancePerTokenStatus = {
      active: toBalance("active"),
      inactive: toBalance("inactive"),
      expired: toBalance("expired"),
      future: toBalance("future"),
      all: toBalance("all"),
    };

    this.logger?.debug?.("ops.query.balanceDetailed::completed", { wallet: params.wallet, categoriesCount: categories.length, duration: Date.now() - startTime });
    return result;
  }

  async balanceForTokens(params: BalanceForTokensParams): Promise<BigNumber[]> {
    this.logger?.debug?.("ops.query.balanceForTokens::called", { wallet: params.wallet, tokensCount: params.tokens.length, blockNumber: params.blockNumber });
    const startTime = Date.now();

    const balances = await this.tokenService.balanceOfTokensNormalized({
      wallet: params.wallet,
      tokens: params.tokens,
      blockNumber: params.blockNumber,
    });

    this.logger?.debug?.("ops.query.balanceForTokens::completed", { wallet: params.wallet, balancesCount: balances.length, duration: Date.now() - startTime });
    return balances;
  }

  // ---------------------------------------------------------------------------
  // tokens
  // ---------------------------------------------------------------------------

  async tokens(params: TokensParams): Promise<TokenContract[]> {
    this.logger?.debug?.("ops.query.tokens::called", { expirationTokenType: params.expirationTokenType });
    const startTime = Date.now();

    const all = await this.tokenService.fetchAllTokens();

    const filtered = this.filterTokensByStatus(all, params.expirationTokenType);

    this.logger?.debug?.("ops.query.tokens::completed", { total: all.length, returned: filtered.length, duration: Date.now() - startTime });
    return filtered;
  }

  async tokenBalances(params: TokenBalancesParams): Promise<TokensPerCategoryWithBalance[]> {
    this.logger?.debug?.("ops.query.tokenBalances::called", { wallet: params.wallet, categories: params.categories, blockNumber: params.blockNumber });
    const startTime = Date.now();

    const categories = params.categories ?? Object.keys(this.configService.getCategoryToTokenIdMapping());

    const result = await this.walletService.getBalanceForCategories({
      wallet: params.wallet,
      categories,
      expirationTokenType: params.expirationTokenType,
      blockNumber: params.blockNumber,
    });

    this.logger?.debug?.("ops.query.tokenBalances::completed", { wallet: params.wallet, categoriesCount: result.length, duration: Date.now() - startTime });
    return result;
  }

  // ---------------------------------------------------------------------------
  // accounting
  // ---------------------------------------------------------------------------

  async tokenAccounting(params: TokenAccountingParams): Promise<TokenAccounting> {
    const expirationTokenType = params.expirationTokenType ?? ExpirationTokenTypes.all;
    this.logger?.debug?.("ops.query.tokenAccounting::called", { category: params.category, role: params.role, blockNumber: params.block.number?.toString(), expirationTokenType });
    const startTime = Date.now();

    if (params.block.number === null) {
      this.logger?.warn?.("ops.query.tokenAccounting::pending block, returning zeroed accounting", { category: params.category });
      return this.zeroAccounting(expirationTokenType);
    }
    const blockNumber = params.block.number;
    const timestampMs = Number(params.block.timestamp) * 1000;

    const perCategory = await this.tokenService.getTokensPerCategory({
      categories: [params.category],
      expirationTokenType,
      timestampMs,
    });
    const tokens = perCategory[0]?.tokens ?? [];

    if (tokens.length === 0) {
      this.logger?.debug?.("ops.query.tokenAccounting::no tokens", { category: params.category, expirationTokenType });
      return this.zeroAccounting(expirationTokenType);
    }

    const perToken = await mapLimit(
      tokens,
      (token) => this.tokenService.getRoleAccounting({ address: token.address, role: params.role, blockNumber }),
      25,
    );

    const aggregated = perToken.reduce((acc, curr) => ({
      minted: acc.minted.plus(curr.minted),
      burned: acc.burned.plus(curr.burned),
      spendIn: acc.spendIn.plus(curr.spendIn),
      spendOut: acc.spendOut.plus(curr.spendOut),
      adjustIn: acc.adjustIn.plus(curr.adjustIn),
      adjustOut: acc.adjustOut.plus(curr.adjustOut),
    }), this.zeroAccounting(expirationTokenType));

    this.logger?.debug?.("ops.query.tokenAccounting::completed", { category: params.category, role: params.role, tokensCount: tokens.length, duration: Date.now() - startTime });
    return { ...aggregated, tokenType: expirationTokenType };
  }

  // ---------------------------------------------------------------------------
  // org / wallet state
  // ---------------------------------------------------------------------------

  async isAuthorized(params: IsAuthorizedParams): Promise<boolean> {
    this.logger?.debug?.("ops.query.isAuthorized::called", { wallet: params.wallet, account: params.account });
    const organization = this.configService.getOrganizationContractAddress();
    const authorized = await this.walletService.isAuthorized({
      wallet: params.wallet,
      organization,
      account: params.account,
    });
    this.logger?.debug?.("ops.query.isAuthorized::completed", { wallet: params.wallet, account: params.account, authorized });
    return authorized;
  }

  async isPaused(): Promise<boolean> {
    this.logger?.debug?.("ops.query.isPaused::called");
    const organization = this.configService.getOrganizationContractAddress();
    const paused = await this.organizationService.isPaused({ organization });
    this.logger?.debug?.("ops.query.isPaused::completed", { paused });
    return paused;
  }

  async userRole(params: UserRoleParams): Promise<Hex> {
    this.logger?.debug?.("ops.query.userRole::called", { account: params.account });
    const organization = this.configService.getOrganizationContractAddress();
    const role = await this.organizationService.userRole({ organization, account: params.account });
    this.logger?.debug?.("ops.query.userRole::completed", { account: params.account, role });
    return role;
  }

  async isTransferAuthorized(params: IsTransferAuthorizedParams): Promise<boolean> {
    this.logger?.debug?.("ops.query.isTransferAuthorized::called", { fromRole: params.fromRole, toRole: params.toRole });
    const organization = this.configService.getOrganizationContractAddress();
    const authorized = await this.organizationService.isTransferAuthorized({
      organization,
      fromRole: keccak256(toBytes(params.fromRole)),
      toRole: keccak256(toBytes(params.toRole)),
    });
    this.logger?.debug?.("ops.query.isTransferAuthorized::completed", { fromRole: params.fromRole, toRole: params.toRole, authorized });
    return authorized;
  }

  private zeroAccounting(tokenType: ExpirationTokenType): TokenAccounting {
    return {
      tokenType,
      minted: new BigNumber(0),
      burned: new BigNumber(0),
      spendIn: new BigNumber(0),
      spendOut: new BigNumber(0),
      adjustIn: new BigNumber(0),
      adjustOut: new BigNumber(0),
    };
  }

  private filterTokensByStatus(tokens: TokenContract[], status?: ExpirationTokenType): TokenContract[] {
    if (!status || status === ExpirationTokenTypes.all) return tokens;
    const now = new Date();
    switch (status) {
      case ExpirationTokenTypes.active: return tokens.filter((t) => TokenService.isActive(now, t));
      case ExpirationTokenTypes.expired: return tokens.filter((t) => TokenService.isExpired(now, t));
      case ExpirationTokenTypes.future: return tokens.filter((t) => TokenService.isFuture(now, t));
      case ExpirationTokenTypes.inactive: return tokens.filter((t) => TokenService.isExpired(now, t) || TokenService.isFuture(now, t));
      default: return tokens;
    }
  }
}
