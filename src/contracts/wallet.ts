import type { Address, Hash, Hex, TransactionReceipt } from "viem";
import { keccak256, parseEventLogs, toBytes } from "viem";

import { AbiWrapper } from "@/abi/contract-wrapper";
import { proxyWalletAbi, walletFactoryAbi } from "@/abi/generated";

import { TokenService } from "./token";

import { ProxyWalletEventNotFoundException } from "@/exception/proxy-wallet-event-not-found.exception";

import { BigNumber } from "@/utils/big-number";
import { Logger } from "@/logger";

import { AmountTokenTypes, Balance, BlockchainRoles, CategoryBalance, ExpirationTokenType, ExpirationTokenTypes, TokenStatus, TokensPerCategoryWithBalance } from "@/types";

export interface WalletServiceConfig {
  walletFactoryAbiWrapper: AbiWrapper<typeof walletFactoryAbi>;
  proxyWalletAbiWrapper: AbiWrapper<typeof proxyWalletAbi>;
  tokenService: TokenService;
  logger?: Logger;
}

export interface DeployNewProxyWalletParams {
  privateKey: Hex;
  walletFactory: Address;
  role: BlockchainRoles;
}

export interface IsAuthorizedParams {
  wallet: Address;
  organization: Address;
  account: Address;
}

export interface AuthorizeParams {
  wallet: Address;
  organization: Address;
  account: Address;
  privateKey: Hex;
}

export interface ExecuteTransactionParams {
  wallet: Address;
  organization: Address;
  data: Hex;
  privateKey: Hex;
}

export interface GetBalanceParams {
  wallet: Address;
  categories: string[];
  status: TokenStatus;
  expirationTokenType?: ExpirationTokenType;
  blockNumber?: bigint;
}

export interface GetTokenBalanceParams {
  wallet: Address;
  categories: string[];
  expirationTokenType?: ExpirationTokenType;
  blockNumber?: bigint;
}

export class WalletService {
  private readonly walletFactoryAbiWrapper: AbiWrapper<typeof walletFactoryAbi>;
  private readonly proxyWalletAbiWrapper: AbiWrapper<typeof proxyWalletAbi>;
  private readonly tokenService: TokenService;
  private readonly logger?: Logger;

  constructor(config: WalletServiceConfig) {
    this.walletFactoryAbiWrapper = config.walletFactoryAbiWrapper;
    this.proxyWalletAbiWrapper = config.proxyWalletAbiWrapper;
    this.tokenService = config.tokenService;
    this.logger = config.logger;
  }

  async deployNewProxyWallet(params: DeployNewProxyWalletParams): Promise<Address> {
    this.logger?.debug?.('service.wallet.deployNewProxyWallet::called', { role: params.role });

    const roleHash = keccak256(toBytes(params.role));

    const hash = await this.walletFactoryAbiWrapper.write({
      privateKey: params.privateKey,
      contractAddress: params.walletFactory,
      functionName: "newWallet",
      args: [roleHash]
    });

    this.logger?.debug?.('service.wallet.deployNewProxyWallet::completed', { hash });
    return hash;
  }

  async isAuthorized(params: IsAuthorizedParams): Promise<boolean> {
    this.logger?.debug?.("service.wallet.isAuthorized::called", { ...params });
    const hash = await this.proxyWalletAbiWrapper.read({
      contractAddress: params.wallet,
      functionName: "isAuthorized",
      args: [params.organization, params.account]
    });
    this.logger?.debug?.("service.wallet.isAuthorized::completed", { hash });
    return hash;
  }

  async authorize(params: AuthorizeParams): Promise<Hash> {
    this.logger?.debug?.("service.wallet.authorize::called", { proxy: params.wallet, organization: params.organization, account: params.account });
    const hash = await this.proxyWalletAbiWrapper.write({
      contractAddress: params.wallet,
      privateKey: params.privateKey,
      functionName: "authorize",
      args: [params.organization, params.account]
    });
    this.logger?.debug?.("service.wallet.authorize::completed", { hash });
    return hash;
  }

  async deauthorize(params: AuthorizeParams): Promise<Hash> {
    this.logger?.debug?.("service.wallet.deauthorize::called", { proxy: params.wallet, organization: params.organization, account: params.account });

    const hash = await this.proxyWalletAbiWrapper.write({
      contractAddress: params.wallet,
      privateKey: params.privateKey,
      functionName: "revoke",
      args: [params.organization, params.account]
    });
    this.logger?.debug?.("service.wallet.deauthorize::completed", { hash });
    return hash;
  }

  async executeTransaction(params: ExecuteTransactionParams): Promise<Hash> {
    this.logger?.debug?.("service.wallet.execute::called", { proxy: params.wallet, organization: params.organization, dataLength: params.data.length });
    const hash = await this.proxyWalletAbiWrapper.write({
      contractAddress: params.wallet,
      privateKey: params.privateKey,
      functionName: "execute",
      args: [params.organization, params.data]
    });
    this.logger?.debug?.("service.wallet.execute::completed", { hash });
    return hash;
  }

  async getBalance(params: GetBalanceParams): Promise<Balance> {
    const expirationTokenType = params.expirationTokenType ?? ExpirationTokenTypes.active;
    this.logger?.debug?.("service.wallet.getBalance::called", { wallet: params.wallet, categories: params.categories, blockNumber: params.blockNumber });

    const tokensPerCategory = await this.tokenService.getTokensPerCategory({
      categories: params.categories,
      expirationTokenType: expirationTokenType
    });
    const categories: CategoryBalance[] = [];

    for (const categoryTokens of tokensPerCategory) {
      const withBalances = await this.tokenService.getTokensBalance({
        tokens: categoryTokens.tokens,
        address: params.wallet,
        amountType: AmountTokenTypes.all,
        blockNumber: params.blockNumber,
      });
      const categorySum = withBalances.reduce((acc, token) => acc.plus(token.balance), new BigNumber(0));
      categories.push({ category: categoryTokens.category, value: categorySum });
    }
    const balance: Balance = { wallet: params.wallet, categories, status: params.status, blockNumber: params.blockNumber };
    this.logger?.debug?.("service.wallet.getBalance::completed", { wallet: params.wallet, categories: categories.map((c) => ({ category: c.category, value: c.value })) });
    return balance;
  }

  async getBalanceForCategories(params: GetTokenBalanceParams): Promise<TokensPerCategoryWithBalance[]> {
    const expirationTokenType = params.expirationTokenType ?? ExpirationTokenTypes.all;
    const categories = Array.from(new Set(params.categories));

    this.logger?.debug?.('service.wallet.getTokenBalanceForCategories::called', { wallet: params.wallet, categories, expirationTokenType });

    const categoryTokens = await Promise.all(
      categories.map(async (category) => {
        const tokensInCategory = await this.tokenService.getWithBalance({
          category,
          address: params.wallet,
          expirationTokenType,
          amountType: AmountTokenTypes.positive,
          blockNumber: params.blockNumber
        });

        return { category, tokens: tokensInCategory };
      })
    );
    this.logger?.debug?.('service.wallet.getTokenBalanceForCategories::completed', {
      wallet: params.wallet,
      results: categoryTokens.map((t) => ({ category: t.category, tokenCount: t.tokens.length }))
    });
    return categoryTokens;
  }

  parseWalletCreatedEventForAddress(logs: TransactionReceipt["logs"]): Address {
    const parsed = parseEventLogs({ abi: walletFactoryAbi, logs: logs, eventName: "ProxyWalletCreated" });
    if (parsed.length === 0) throw new ProxyWalletEventNotFoundException();
    return parsed[0].args.wallet;
  }
}
