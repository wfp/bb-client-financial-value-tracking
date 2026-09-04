import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import type { Address, Block } from 'viem';

import { QueryOperations } from '@/operations/query-operations';
import { OrganizationService, TokenService, WalletService } from "@/contracts";
import { ConfigService } from '@/chain';
import { BlockchainRoles, TokenAccounting, TokenContract, TokenContractWithBalance } from '@/types';
import { BigNumber } from '@/utils/big-number';

const MOCK_ORG = '0x1111111111111111111111111111111111111111' as Address;
const MOCK_WALLET = '0x2222222222222222222222222222222222222222' as Address;
const MOCK_ACCOUNT = '0x3333333333333333333333333333333333333333' as Address;
const TOKEN_A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as Address;
const TOKEN_B = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as Address;

// Fixed reference date for deterministic status bucketing
const NOW = new Date('2024-06-01T00:00:00Z');
const PAST = new Date('2024-01-01T00:00:00Z');
const FUTURE = new Date('2024-12-01T00:00:00Z');

function token(address: Address, validFrom: Date, validUntil: Date, balance: string): TokenContractWithBalance {
  return { address, validFrom, validUntil, metadata: { symbol: 'WFP-FOOD' }, balance: new BigNumber(balance) };
}

function accounting(minted: string): TokenAccounting {
  return {
    minted: new BigNumber(minted),
    burned: new BigNumber(0),
    spendIn: new BigNumber(0),
    spendOut: new BigNumber(0),
    adjustIn: new BigNumber(0),
    adjustOut: new BigNumber(0),
  };
}

describe('[unit] operations/query-operations', () => {
  let queryOps: QueryOperations;
  let mockedTokenService: jest.Mocked<TokenService>;
  let mockedWalletService: jest.Mocked<WalletService>;
  let mockedOrganizationService: jest.Mocked<OrganizationService>;
  let mockedConfigService: jest.Mocked<ConfigService>;

  beforeEach(() => {
    jest.clearAllMocks();

    mockedTokenService = {
      fetchAllTokens: jest.fn<any>(),
      getTokensPerCategory: jest.fn<any>(),
      getRoleAccounting: jest.fn<any>(),
      balanceOfTokensNormalized: jest.fn<any>(),
    } as unknown as jest.Mocked<TokenService>;

    mockedWalletService = {
      getBalance: jest.fn<any>(),
      getBalanceForCategories: jest.fn<any>(),
      isAuthorized: jest.fn<any>(),
    } as unknown as jest.Mocked<WalletService>;

    mockedOrganizationService = {
      isPaused: jest.fn<any>(),
      userRole: jest.fn<any>(),
      isTransferAuthorized: jest.fn<any>(),
    } as unknown as jest.Mocked<OrganizationService>;

    mockedConfigService = {
      getCategoryToTokenIdMapping: jest.fn<() => Record<string, string>>().mockReturnValue({ FOOD: 'WFP-FOOD' }),
      getOrganizationContractAddress: jest.fn<() => Address>().mockReturnValue(MOCK_ORG),
    } as unknown as jest.Mocked<ConfigService>;

    queryOps = new QueryOperations({
      configService: mockedConfigService,
      tokenService: mockedTokenService,
      walletService: mockedWalletService,
      organizationService: mockedOrganizationService,
    });
  });

  describe('balance', () => {
    it('defaults categories from config and delegates with active status', async () => {
      const balance = { wallet: MOCK_WALLET, categories: [{ category: 'FOOD', value: new BigNumber(5) }], status: 'active' as const };
      mockedWalletService.getBalance.mockResolvedValue(balance as any);

      const result = await queryOps.balance({ wallet: MOCK_WALLET });

      expect(mockedWalletService.getBalance).toHaveBeenCalledWith(expect.objectContaining({
        wallet: MOCK_WALLET,
        categories: ['FOOD'],
        status: 'active',
      }));
      expect(result).toBe(balance);
    });

    it('passes explicit categories through', async () => {
      mockedWalletService.getBalance.mockResolvedValue({ wallet: MOCK_WALLET, categories: [], status: 'active' } as any);
      await queryOps.balance({ wallet: MOCK_WALLET, categories: ['CASH'] });
      expect(mockedWalletService.getBalance).toHaveBeenCalledWith(expect.objectContaining({ categories: ['CASH'] }));
    });
  });

  describe('balanceDetailed', () => {
    it('buckets token balances into active / expired / future / inactive / all against the given date', async () => {
      // active: now within window; expired: ended in past; future: starts later
      const tokens = [
        token(TOKEN_A, PAST, FUTURE, '100'),  // active (Jan→Dec, now Jun)
        token(TOKEN_B, PAST, PAST, '40'),     // expired (validUntil in past)
      ];
      mockedWalletService.getBalanceForCategories.mockResolvedValue([{ category: 'FOOD', tokens }] as any);

      const result = await queryOps.balanceDetailed({ wallet: MOCK_WALLET, categories: ['FOOD'], date: NOW });

      const val = (b: any) => b.categories.find((c: any) => c.category === 'FOOD').value.toNumber();
      expect(val(result.active)).toBe(100);
      expect(val(result.expired)).toBe(40);
      expect(val(result.future)).toBe(0);
      expect(val(result.inactive)).toBe(40);   // expired ∪ future
      expect(val(result.all)).toBe(140);       // everything
    });

    it('buckets a future token correctly', async () => {
      const tokens = [token(TOKEN_A, FUTURE, new Date('2025-01-01T00:00:00Z'), '25')];
      mockedWalletService.getBalanceForCategories.mockResolvedValue([{ category: 'FOOD', tokens }] as any);

      const result = await queryOps.balanceDetailed({ wallet: MOCK_WALLET, categories: ['FOOD'], date: NOW });
      const val = (b: any) => b.categories.find((c: any) => c.category === 'FOOD').value.toNumber();

      expect(val(result.future)).toBe(25);
      expect(val(result.inactive)).toBe(25);
      expect(val(result.active)).toBe(0);
      expect(val(result.all)).toBe(25);
    });

    it('each returned balance is self-describing with its status', async () => {
      mockedWalletService.getBalanceForCategories.mockResolvedValue([{ category: 'FOOD', tokens: [] }] as any);
      const result = await queryOps.balanceDetailed({ wallet: MOCK_WALLET, categories: ['FOOD'], date: NOW });
      expect(result.active.status).toBe('active');
      expect(result.expired.status).toBe('expired');
      expect(result.future.status).toBe('future');
      expect(result.inactive.status).toBe('inactive');
      expect(result.all.status).toBe('all');
    });
  });

  describe('tokens', () => {
    it('returns all tokens unfiltered when no status given', async () => {
      const all: TokenContract[] = [
        { address: TOKEN_A, validFrom: PAST, validUntil: FUTURE, metadata: { symbol: 'WFP-FOOD' } },
        { address: TOKEN_B, validFrom: PAST, validUntil: PAST, metadata: { symbol: 'WFP-FOOD' } },
      ];
      mockedTokenService.fetchAllTokens.mockResolvedValue(all);
      const result = await queryOps.tokens({});
      expect(result).toHaveLength(2);
    });

    it('filters to expired only', async () => {
      const longAgo = new Date('2020-01-01T00:00:00Z');
      const longGone = new Date('2020-12-31T00:00:00Z');
      const farFuture = new Date('2099-12-31T00:00:00Z');
      const all: TokenContract[] = [
        { address: TOKEN_A, validFrom: longAgo, validUntil: farFuture, metadata: { symbol: 'WFP-FOOD' } }, // active now
        { address: TOKEN_B, validFrom: longAgo, validUntil: longGone, metadata: { symbol: 'WFP-FOOD' } },   // expired now
      ];
      mockedTokenService.fetchAllTokens.mockResolvedValue(all);
      const result = await queryOps.tokens({ expirationTokenType: 'expired' });
      expect(result).toHaveLength(1);
      expect(result[0].address).toBe(TOKEN_B);
    });
  });

  describe('tokenAccounting', () => {
    const block = { number: 100n, timestamp: BigInt(Math.floor(NOW.getTime() / 1000)) } as Block;

    it('fans out role accounting across category tokens and folds the totals', async () => {
      mockedTokenService.getTokensPerCategory.mockResolvedValue([
        { category: 'FOOD', tokens: [{ address: TOKEN_A }, { address: TOKEN_B }] },
      ] as any);
      mockedTokenService.getRoleAccounting
        .mockResolvedValueOnce(accounting('30'))
        .mockResolvedValueOnce(accounting('70'));

      const result = await queryOps.tokenAccounting({ category: 'FOOD', role: BlockchainRoles.beneficiary, block });

      expect(mockedTokenService.getRoleAccounting).toHaveBeenCalledTimes(2);
      expect(result.minted.toNumber()).toBe(100); // 30 + 70 folded
    });

    it('returns zeroed accounting for a pending block (number null)', async () => {
      const pending = { number: null, timestamp: 0n } as unknown as Block;
      const result = await queryOps.tokenAccounting({ category: 'FOOD', role: BlockchainRoles.beneficiary, block: pending });

      expect(result.minted.toNumber()).toBe(0);
      expect(mockedTokenService.getTokensPerCategory).not.toHaveBeenCalled();
    });

    it('returns zeroed accounting when the category has no tokens', async () => {
      mockedTokenService.getTokensPerCategory.mockResolvedValue([{ category: 'FOOD', tokens: [] }] as any);
      const result = await queryOps.tokenAccounting({ category: 'FOOD', role: BlockchainRoles.beneficiary, block });

      expect(result.minted.toNumber()).toBe(0);
      expect(mockedTokenService.getRoleAccounting).not.toHaveBeenCalled();
    });
  });

  describe('state read passthroughs', () => {
    it('isPaused delegates to the organization service with the config org', async () => {
      mockedOrganizationService.isPaused.mockResolvedValue(true);
      const result = await queryOps.isPaused();
      expect(mockedOrganizationService.isPaused).toHaveBeenCalledWith({ organization: MOCK_ORG });
      expect(result).toBe(true);
    });

    it('isAuthorized delegates to the wallet service', async () => {
      mockedWalletService.isAuthorized.mockResolvedValue(true);
      const result = await queryOps.isAuthorized({ wallet: MOCK_WALLET, account: MOCK_ACCOUNT });
      expect(mockedWalletService.isAuthorized).toHaveBeenCalledWith({ wallet: MOCK_WALLET, organization: MOCK_ORG, account: MOCK_ACCOUNT });
      expect(result).toBe(true);
    });

    it('isTransferAuthorized hashes both roles before delegating', async () => {
      mockedOrganizationService.isTransferAuthorized.mockResolvedValue(false);
      await queryOps.isTransferAuthorized({ fromRole: BlockchainRoles.beneficiary, toRole: BlockchainRoles.vendor });
      const callArg = mockedOrganizationService.isTransferAuthorized.mock.calls[0][0] as any;
      expect(callArg.organization).toBe(MOCK_ORG);
      expect(callArg.fromRole).toMatch(/^0x[a-fA-F0-9]{64}$/); // hashed
      expect(callArg.toRole).toMatch(/^0x[a-fA-F0-9]{64}$/);
    });
  });
});
