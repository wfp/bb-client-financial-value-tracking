import type { Address, Hash, Hex, TransactionReceipt } from 'viem';
import { encodeFunctionData, isAddressEqual, keccak256, parseEventLogs, toBytes, zeroAddress } from 'viem';
import { AmountTokenType, AmountTokenTypes, BlockchainRoles, ExpirationTokenType, ExpirationTokenTypes, TokenContract, TokenContractWithBalance } from '../types';

import { AbiWrapper } from '@/abi/contract-wrapper';
import { expiringTokenAbi, organizationAbi, tokenFactoryAbi } from "../abi/generated";
import { BlockchainConfigService } from '@/chain/config';
import { BigNumber } from '../utils/big-number';

import { ArrayLengthMismatchException } from '../exception/array-length-mismatch.exception';

import { Logger } from '@/logger';
import { BlockchainUnitConverter } from '@/utils/unit-converter';
import type { TokenAccounting } from '@/types';
import { TransactionFailedException } from '@/exception/transaction-failed.exception';

export interface TokenServiceConfig {
  organizationAbiWrapper: AbiWrapper<typeof organizationAbi>;
  tokenFactoryAbiWrapper: AbiWrapper<typeof tokenFactoryAbi>;
  expiringTokenAbiWrapper: AbiWrapper<typeof expiringTokenAbi>;
  configService: BlockchainConfigService;
  cacheTtlMs?: number;
  logger?: Logger;
}

export interface BalanceOfParams {
  wallet: Address;
  tokens: Address[];
  blockNumber?: bigint
}

export interface LoadParams {
  privateKey: Hex;
  organization: Address;
  token: Address;
  wallets: Address[];
  amounts: bigint[];
}

export interface UnloadParams {
  privateKey: Hex;
  organization: Address;
  wallet: Address;
  tokens: Address[];
  amounts: bigint[];
}

export interface AdjustParams {
  privateKey: Hex;
  organization: Address;
  transactionId: bigint;
  from: Address;
  to: Address;
  tokens: Address[];
  amounts: bigint[];
}

export interface UpdateValidityParams {
  token: Address;
  validFrom: bigint;
  validUntil: bigint;
  privateKey: Hex;
}

export interface SwapParams {
  privateKey: Hex;
  organization: Address;
  wallet: Address;
  tokenFrom: Address;
  tokenTo: Address;
  amountFrom: bigint;
  amountTo: bigint;
}

export interface GetValidParams {
  category: string;
  expirationTokenType?: ExpirationTokenType;
}

export interface GetPerCategoryParams {
  categories: string[];
  expirationTokenType?: ExpirationTokenType;
  timestampMs?: number;
}

export interface FilterByExpirationParams {
  expirationTokenType: ExpirationTokenType;
  tokens: TokenContract[];
  timestampMs?: number;
}

export interface GetValidWithBalanceParams {
  category: string,
  address: Address,
  expirationTokenType?: ExpirationTokenType;
  amountType?: AmountTokenType;
  blockNumber?: bigint;
}

export interface GetBalancesParams {
  tokens: TokenContract[];
  address: Address;
  amountType?: AmountTokenType;
  blockNumber?: bigint;
}

export interface GetRoleAccountingParams {
  address: Address;
  role: BlockchainRoles;
  blockNumber: bigint;
}

export interface DeployExpiringTokenParams {
  privateKey: Hex;
  tokenFactory: Address;
  organization: Address;
  clusterId: Hex;
  category: string;
  name: string;
  symbol: string;
  decimals: number;
  startTimestamp: bigint;
  expireTimestamp: bigint;
}

export interface SetMetadataParams {
  privateKey: Hex;
  token: Address;
  metadata: Hex;
}

const DEFAULT_TOKEN_CACHE_TTL_MS = 30_000;

export class TokenService {
  private readonly organizationAbiWrapper: AbiWrapper<typeof organizationAbi>;
  private readonly tokenFactoryAbiWrapper: AbiWrapper<typeof tokenFactoryAbi>;
  private readonly expiringTokenAbiWrapper: AbiWrapper<typeof expiringTokenAbi>;
  private readonly configService: BlockchainConfigService;
  private readonly logger?: Logger;

  private tokenCache?: { tokens: TokenContract[]; expiry: number };
  private readonly cacheTtlMs: number;
  private readonly converter: BlockchainUnitConverter;

  constructor(config: TokenServiceConfig) {
    this.organizationAbiWrapper = config.organizationAbiWrapper;
    this.tokenFactoryAbiWrapper = config.tokenFactoryAbiWrapper;
    this.expiringTokenAbiWrapper = config.expiringTokenAbiWrapper;
    this.configService = config.configService;
    this.logger = config.logger;
    this.converter = new BlockchainUnitConverter(this.configService.getCurrency());
    this.cacheTtlMs = config.cacheTtlMs ?? DEFAULT_TOKEN_CACHE_TTL_MS;
  }

  invalidateTokenCache() {
    this.tokenCache = undefined;
  }

  async load(params: LoadParams): Promise<Hash> {
    this.logger?.debug?.('service.token.load::called', { token: params.token, walletsCount: params.wallets.length, amounts: params.amounts.slice(0, 5) });

    const hash = await this.organizationAbiWrapper.write({
      privateKey: params.privateKey,
      contractAddress: params.organization,
      functionName: "mint",
      args: [
        Array(params.wallets.length).fill(params.token),
        params.wallets,
        params.amounts
      ]
    })
    this.logger?.debug?.('service.token.load::completed', { hash });
    return hash;
  }

  async unload(params: UnloadParams): Promise<Hash> {
    this.logger?.debug?.('service.token.unload::called', { wallet: params.wallet, tokensCount: params.tokens.length, amounts: params.amounts.slice(0, 5) });

    const hash = await this.organizationAbiWrapper.write({
      privateKey: params.privateKey,
      contractAddress: params.organization,
      functionName: "burn",
      args: [
        params.tokens,
        Array(params.tokens.length).fill(params.wallet),
        params.amounts
      ]
    })
    this.logger?.debug?.('service.token.unload::completed', { hash });
    return hash;
  }

  async swap(params: SwapParams): Promise<Hash> {
    this.logger?.debug?.('service.token.swap::called', { wallet: params.wallet, tokenFrom: params.tokenFrom, tokenTo: params.tokenTo, amountFrom: params.amountFrom, amountTo: params.amountTo });

    const hash = await this.organizationAbiWrapper.write({
      privateKey: params.privateKey,
      contractAddress: params.organization,
      functionName: "swap",
      args: [
        params.wallet,
        params.tokenFrom,
        params.tokenTo,
        params.amountFrom,
        params.amountTo,
      ]
    })
    this.logger?.debug?.('service.token.swap::completed', { hash });
    return hash;
  }

  async adjust(params: AdjustParams): Promise<Hash> {
    this.logger?.debug?.('service.token.adjust::called', { txId: params.transactionId, from: params.from, to: params.to, tokensCount: params.tokens.length });
    const hash = await this.organizationAbiWrapper.write({
      privateKey: params.privateKey,
      contractAddress: params.organization,
      functionName: "adjust",
      args: [
        params.transactionId,
        params.from,
        params.to,
        params.tokens,
        params.amounts
      ]
    });
    this.logger?.debug?.('service.token.adjust::completed', { hash });
    return hash;
  }

  buildTransferCalldata(params: { receiver: Address; tokens: Address[]; amounts: bigint[] }): Hex {
    this.logger?.debug?.('service.token.buildTransferCalldata::called', { receiver: params.receiver, tokensCount: params.tokens.length, amounts: params.amounts.slice(0, 5) });
    if (params.tokens.length !== params.amounts.length) throw new ArrayLengthMismatchException('tokens', 'amounts');

    const calldata = encodeFunctionData({
      abi: organizationAbi,
      functionName: "transfer",
      args: [params.receiver, params.tokens, params.amounts]
    })
    this.logger?.debug?.('service.token.buildTransferCalldata::completed', { calldataLength: calldata.length });
    return calldata;
  }


  async updateValidity(params: UpdateValidityParams): Promise<Hash> {
    this.logger?.debug?.('service.token.updateValidity::called', { token: params.token, validFrom: params.validFrom, validUntil: params.validUntil });

    const hash = await this.expiringTokenAbiWrapper.write({
      privateKey: params.privateKey,
      contractAddress: params.token,
      functionName: "updateValidity",
      args: [params.validFrom, params.validUntil]
    })
    this.logger?.debug?.('service.token.updateValidity::completed', { hash });
    return hash;
  };

  async fetchAllTokens(): Promise<TokenContract[]> {
    this.logger?.debug?.('service.token.fetchAllTokens::called');

    // check cache first to prevent expensive contract calls
    if (this.tokenCache && Date.now() < this.tokenCache.expiry) {
      return this.tokenCache.tokens;
    }

    const orgAddress = this.configService.getOrganizationContractAddress()

    const total = Number(await this.organizationAbiWrapper.read({
      contractAddress: orgAddress,
      functionName: "getTokensCount",
      args: []
    }));

    if (!total) {
      this.logger?.debug?.('service.token.fetchAllTokens::completed', { tokensCount: 0 });
      return [];
    }

    const pageSize = 25;
    const tokens: TokenContract[] = [];

    for (let from = 0; from < total; from += pageSize) {
      const toIndex = Math.min(total - 1, from + pageSize - 1);
      const [validFrom, validUntil, metadata, tokenAddresses] = await this.organizationAbiWrapper.read({
        contractAddress: orgAddress,
        functionName: "getValidities",
        args: [BigInt(from), BigInt(toIndex)]
      });

      for (let i = 0; i < tokenAddresses.length; i++) {
        try {
          const parsed = this.decodeMetadata(metadata[i] as unknown as string);
          const validFromMs = Number(validFrom[i]) * 1000;
          const validUntilMs = Number(validUntil[i]) * 1000;
          if (parsed?.symbol) {
            tokens.push({
              address: tokenAddresses[i] as Address,
              validFrom: new Date(validFromMs),
              validUntil: new Date(validUntilMs),
              metadata: parsed,
            });
          }
        } catch (error) {
          this.logger?.error?.("service.token.fetchAllTokens::failed", { error, message: 'Failed to parse token metadata', pageFrom: from, pageTo: toIndex, indexInPage: i });
        }
      }
    }
    this.tokenCache = { tokens, expiry: Date.now() + this.cacheTtlMs };
    this.logger?.debug?.('service.token.fetchAllTokens::completed', { tokensCount: tokens.length });
    return tokens;
  }

  async getById(id: Hex): Promise<Address | null> {
    this.logger?.debug?.("service.token.getById::called", { id });
    const organizationAddress = this.configService.getOrganizationContractAddress();
    const token = await this.organizationAbiWrapper.read({
      contractAddress: organizationAddress,
      functionName: "getTokenById",
      args: [id]
    })
    if (isAddressEqual(token, zeroAddress)) {
      this.logger?.warn?.("service.token.getById::failed", { message: "Token not found", id });
      return null;
    }
    this.logger?.debug?.("service.token.getById::completed", { id, token });
    return token
  }

  async getByAddress(address: Address): Promise<Address | null> {
    this.logger?.debug?.("service.token.getByAddress::called", { address });
    const organizationAddress = this.configService.getOrganizationContractAddress();
    const token = await this.organizationAbiWrapper.read({
      contractAddress: organizationAddress,
      functionName: "getTokenByAddress",
      args: [address]
    });
    if (isAddressEqual(token, zeroAddress)) {
      this.logger?.warn?.("service.token.getByAddress::failed", { message: "Token not found", address });
      return null;
    }
    this.logger?.debug?.("service.token.getByAddress::completed", { address, token });
    return token
  }

  async getValid(params: GetValidParams): Promise<TokenContract[]> {
    const expirationTokenType = params.expirationTokenType ?? ExpirationTokenTypes.all;

    this.logger?.debug?.('service.token.getValid::called', { category: params.category, expirationTokenType });
    const allTokens = await this.fetchAllTokens();

    const mapping = this.configService.getCategoryToTokenIdMapping();

    const tokenId = mapping[params.category];
    if (!tokenId) return [];

    const tokens = allTokens.filter((t) => ((t.metadata?.symbol as string) || '').includes(tokenId));

    const filtered = this.filterByExpiration({ expirationTokenType, tokens });
    this.logger?.debug?.('service.token.getValid::completed', { tokensCount: filtered.length });
    return filtered;
  }

  async getTokensPerCategory(params: GetPerCategoryParams): Promise<{ category: string; tokens: TokenContract[] }[]> {
    const expirationTokenType = params.expirationTokenType ?? ExpirationTokenTypes.all;
    this.logger?.debug?.('service.token.getTokensPerCategory::called', { categories: params.categories, expirationTokenType, timestampMs: params.timestampMs });

    const allTokens = await this.fetchAllTokens();
    const mapping = this.configService.getCategoryToTokenIdMapping();

    const result = params.categories.map((category) => {
      const tokenId = mapping[category];
      if (!tokenId) return { category, tokens: [] };
      const tokens = allTokens.filter((token) => ((token.metadata?.symbol as string) || '').includes(tokenId));
      return { category, tokens: this.filterByExpiration({ expirationTokenType, tokens, timestampMs: params.timestampMs }) };
    });
    this.logger?.debug?.('service.token.getTokensPerCategory::completed', { categoriesWithTokens: result.map((r) => ({ category: r.category, tokensCount: r.tokens.length })) });
    return result;
  }

  private filterByExpiration(params: FilterByExpirationParams): TokenContract[] {
    const nowMs = params.timestampMs ?? Date.now();
    return params.tokens.filter((token) => {
      const validFromTime = token.validFrom.getTime();
      const validUntilTime = token.validUntil.getTime();
      switch (params.expirationTokenType) {
        case ExpirationTokenTypes.active: return validFromTime <= nowMs && validUntilTime > nowMs;
        case ExpirationTokenTypes.expired: return validUntilTime < nowMs;
        case ExpirationTokenTypes.future: return validFromTime > nowMs;
        case ExpirationTokenTypes.inactive: return validFromTime > nowMs || validUntilTime < nowMs;
        case ExpirationTokenTypes.all:
        default: return true;
      }
    });
  }

  static isExpired(date: Date, token: TokenContract): boolean {
    return token.validUntil.getTime() < date.getTime();
  }

  static isFuture(date: Date, token: TokenContract): boolean {
    return token.validFrom.getTime() > date.getTime();
  }

  static isActive(date: Date, token: TokenContract): boolean {
    return !TokenService.isFuture(date, token) && !TokenService.isExpired(date, token);
  }

  async getWithBalance(params: GetValidWithBalanceParams): Promise<TokenContractWithBalance[]> {
    const expirationTokenType = params.expirationTokenType ?? ExpirationTokenTypes.all;
    const amountType = params.amountType ?? AmountTokenTypes.all;
    this.logger?.debug?.('service.token.getWithBalance::called', { ...params });

    const tokens = await this.getValid({ category: params.category, expirationTokenType });
    // expired-first sort (by validUntil ascending)
    tokens.sort((left, right) => left.validUntil.getTime() - right.validUntil.getTime());
    const result = await this.getTokensBalance({ tokens, address: params.address, amountType, blockNumber: params.blockNumber });

    this.logger?.debug?.('service.token.getWithBalance::completed', { tokensWithBalanceCount: result.length });
    return result;
  }

  async getTokensBalance(params: GetBalancesParams): Promise<TokenContractWithBalance[]> {
    const amountType = params.amountType ?? AmountTokenTypes.all;
    this.logger?.debug?.('service.token.getTokensBalance::called', { tokensCount: params.tokens.length, address: params.address, amountType, blockNumber: params.blockNumber});
    if (params.tokens.length === 0) return [];

    const balances = await this.balanceOfTokensNormalized({ wallet: params.address, tokens: params.tokens.map((token) => token.address), blockNumber: params.blockNumber });

    const withBalances: TokenContractWithBalance[] = params.tokens.map((token, index) => ({ ...token, balance: balances[index] || new BigNumber(0) }));

    const result = amountType === AmountTokenTypes.positive
      ? withBalances.filter((tb) => tb.balance.isGreaterThan(0))
      : withBalances;
    this.logger?.debug?.('service.token.getTokensBalance::completed', { tokensWithBalanceCount: result.length, balances: result.slice(0, 5).map((t) => ({ address: t.address, balance: t.balance })) });
    return result;
  }

  async balanceOfTokens(params: BalanceOfParams): Promise<readonly bigint[]> {
    this.logger?.debug?.('service.token.balanceOfTokens::called', { wallet: params.wallet, tokensCount: params.tokens.length, blockNumber: params.blockNumber });
    try {
      const contractAddress = this.configService.getOrganizationContractAddress();
      let balances: readonly bigint[] = [];
      if (params.blockNumber) {
        balances = await this.organizationAbiWrapper.readArchive({ contractAddress, functionName: "balanceOf", args: [params.wallet, params.tokens], blockNumber: params.blockNumber });
      } else {
        balances = await this.organizationAbiWrapper.read({ contractAddress, functionName: "balanceOf", args: [params.wallet, params.tokens] });
      }
      this.logger?.debug?.('service.token.balanceOfTokens::completed', { balances: balances.slice(0, 10) });
      return balances;
    }
    catch (error: any) {
      if (this.isUnknownTokenError(error)) {
        this.logger?.warn?.("service.token.balanceOfTokens::failed", {
          message: "Unknown token, returning zeroes", wallet: params.wallet, tokensCount: params.tokens.length,
          blockNumber: params.blockNumber?.toString(), isHistorical: !!params.blockNumber
        });
        return params.tokens.map(() => BigInt(0));
      }
      throw error;
    }
  }

  private isUnknownTokenError(error: any) {
    const revertData = error.cause?.cause?.data || error.cause?.data || error.data;
    // https://docs.besu-eth.org/private-networks/how-to/send-transactions/revert-reason#revert-reason-format
    if (typeof revertData === "string" && revertData.startsWith("Reverted 0x08c379a0")) {
      try {
        const hexString = revertData.replace("Reverted ", "");
        const messageHex = hexString.slice(10); // Remove 0x08c379a0

        let decodedMessage = "";
        for (let i = 0; i < messageHex.length; i += 2) {
          const byte = parseInt(messageHex.substr(i, 2), 16);
          // Skip null bytes (padding)
          if (byte !== 0) decodedMessage += String.fromCharCode(byte);
        }

        if (decodedMessage.includes("Organization: unknown token")) return true;
      } catch (e) {
        return false;
      }
    }
    // Fallback: check error messages as text
    const errorTexts = [error.message, error.details, error.cause?.message, error.cause?.details, JSON.stringify(error)].filter(Boolean);
    return errorTexts.some((text) => text.includes("unknown token") || text.includes("Organization: unknown token"));
  }

  async balanceOfTokensNormalized(params: BalanceOfParams): Promise<BigNumber[]> {
    this.logger?.debug?.('service.token.balanceOfTokensNormalized::called', {
      wallet: params.wallet, tokensCount: params.tokens.length, blockNumber: params.blockNumber
    });
    const raw = await this.balanceOfTokens(params);
    const normalized = raw.map(t => this.converter.toBigNumber(new BigNumber(t.toString())));
    this.logger?.debug?.('service.token.balanceOfTokensNormalized::completed', { balances: normalized.slice(0, 10) });
    return normalized;
  }

  async setMetadata(params: SetMetadataParams): Promise<Hash> {
    this.logger?.debug?.("service.token.setMetadata::called", { token: params.token, metadata: params.metadata });
    const hash = await this.expiringTokenAbiWrapper.write({
      privateKey: params.privateKey,
      contractAddress: params.token,
      functionName: "setMetadata",
      args: [params.metadata]
    });
    this.logger?.debug?.("service.token.setMetadata::completed", { token: params.token, hash });
    return hash
  }

  async deployNewExpiringToken(params: DeployExpiringTokenParams): Promise<Hash> {
    this.logger?.debug?.('service.token.deployNewExpiringToken::called', { clusterId: params.clusterId, symbol: params.symbol });

    const hash = await this.tokenFactoryAbiWrapper.write({
      contractAddress: params.tokenFactory,
      privateKey: params.privateKey,
      functionName: "newExpiringToken",
      args: [
        params.clusterId,
        params.name,
        params.symbol,
        params.decimals,
        params.organization,
        params.startTimestamp,
        params.expireTimestamp,
      ]
    });

    this.logger?.debug?.('service.token.deployNewExpiringToken::completed', { hash });
    return hash
  }

  private decodeMetadata(encoded: string): any {
    if (!encoded) return {};
    const jsonString = Buffer.from(encoded.slice(2), 'hex')
      .toString('utf8')
      .replace(/\u0000/g, '');
    return JSON.parse(jsonString);
  }

  async getRoleAccounting(params: GetRoleAccountingParams): Promise<TokenAccounting> {
    this.logger?.debug?.('service.token.getRoleAccounting::called', { tokenAddress: params.address, role: params.role, blockNumber: params.blockNumber });
    const roleHash = keccak256(toBytes(params.role));

    const result = await this.expiringTokenAbiWrapper.readArchive({
      contractAddress: params.address,
      functionName: "roleAccounting",
      args: [roleHash],
      blockNumber: params.blockNumber
    })

    const accounting: TokenAccounting = {
      minted: new BigNumber(result[0].toString()),
      burned: new BigNumber(result[1].toString()),
      spendIn: new BigNumber(result[2].toString()),
      spendOut: new BigNumber(result[3].toString()),
      adjustIn: new BigNumber(result[4].toString()),
      adjustOut: new BigNumber(result[5].toString()),
    };
    this.logger?.debug?.('service.token.getRoleAccounting::completed', accounting);
    return accounting;
  }

  parseTransferEventForTxId(logs: TransactionReceipt["logs"]): bigint {
    const parsed = parseEventLogs({ abi: organizationAbi, logs, eventName: "Transfer" });
    if (parsed.length === 0) throw new TransactionFailedException("spend", "0x", "Transfer event not found");
    return parsed[0].args.txid;
  }
}
