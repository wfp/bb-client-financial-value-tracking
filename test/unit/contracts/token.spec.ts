import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { zeroAddress, type Address, type Hash, type Hex } from 'viem';

import { AbiWrapper } from '@/abi/contract-wrapper';
import { expiringTokenAbi, organizationAbi, tokenFactoryAbi } from '@/abi/generated';

import { TokenService } from '@/contracts/token';
import { BlockchainConfigService } from '@/chain/config';
import { AmountTokenTypes, ExpirationTokenTypes, PredefinedCurrency, TokenContract } from '@/types';
import { BigNumber } from '@/utils/big-number';

describe('[unit] infra/token.service', () => {
  let tokenService: TokenService;
  let mockedOrganizationAbi: jest.Mocked<AbiWrapper<typeof organizationAbi>>;
  let mockedTokenFactoryAbi: jest.Mocked<AbiWrapper<typeof tokenFactoryAbi>>;
  let mockedExpiringTokenAbi: jest.Mocked<AbiWrapper<typeof expiringTokenAbi>>;
  let mockedConfigService: jest.Mocked<BlockchainConfigService>;

  const MOCK_TOKEN = '0x1234567890123456789012345678901234567890' as Address;
  const MOCK_ACCOUNT = '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd' as Address;
  const MOCK_ORG = '0x1111111111111111111111111111111111111111' as Address;
  const MOCK_SECRET = '0xsecret' as Hex;
  const MOCK_TX_HASH = '0xhash' as Hash;
  const MOCK_CURRENCY: PredefinedCurrency = { name: 'JOD', fractionDigits: 3 };

  beforeEach(() => {
    jest.clearAllMocks();

    mockedOrganizationAbi = { write: jest.fn(), read: jest.fn(), readArchive: jest.fn() } as unknown as jest.Mocked<AbiWrapper<typeof organizationAbi>>;
    mockedTokenFactoryAbi = { write: jest.fn(), read: jest.fn(), readArchive: jest.fn() } as unknown as jest.Mocked<AbiWrapper<typeof tokenFactoryAbi>>;
    mockedExpiringTokenAbi = { write: jest.fn(), read: jest.fn(), readArchive: jest.fn() } as unknown as jest.Mocked<AbiWrapper<typeof expiringTokenAbi>>;

    mockedConfigService = {
      getCurrency: jest.fn<() => PredefinedCurrency>().mockReturnValue(MOCK_CURRENCY),
      getOrganizationContractAddress: jest.fn<() => Address>().mockReturnValue(MOCK_ORG),
      getCategoryToTokenIdMapping: jest.fn<() => Record<string, string>>().mockReturnValue({}),
    } as unknown as jest.Mocked<BlockchainConfigService>;

    tokenService = new TokenService({
      organizationAbiWrapper: mockedOrganizationAbi,
      tokenFactoryAbiWrapper: mockedTokenFactoryAbi,
      expiringTokenAbiWrapper: mockedExpiringTokenAbi,
      configService: mockedConfigService,
    });
  });

  describe('balanceOfTokens', () => {
    it('reads balances via the public client when no block number', async () => {
      const balances = [1000n, 2500n, 500n];
      const tokens = [MOCK_TOKEN, '0x2222', '0x3333'] as Address[];
      mockedOrganizationAbi.read.mockResolvedValue(balances as any);

      const result = await tokenService.balanceOfTokens({ wallet: MOCK_ACCOUNT, tokens });

      expect(result).toStrictEqual(balances);
      expect(mockedOrganizationAbi.read).toHaveBeenCalledWith({ contractAddress: MOCK_ORG, functionName: 'balanceOf', args: [MOCK_ACCOUNT, tokens] });
    });

    it('reads via the archive client when a block number is given', async () => {
      const balances = [1000n];
      mockedOrganizationAbi.readArchive.mockResolvedValue(balances as any);

      const result = await tokenService.balanceOfTokens({ wallet: MOCK_ACCOUNT, tokens: [MOCK_TOKEN], blockNumber: 5n });

      expect(result).toStrictEqual(balances);
      expect(mockedOrganizationAbi.readArchive).toHaveBeenCalledWith({ contractAddress: MOCK_ORG, functionName: 'balanceOf', args: [MOCK_ACCOUNT, [MOCK_TOKEN]], blockNumber: 5n });
      expect(mockedOrganizationAbi.read).not.toHaveBeenCalled();
    });

    it('returns zeroes when the contract reverts with "unknown token"', async () => {
      const tokens = [MOCK_TOKEN, '0x2222', '0x3333'] as Address[];
      const revertData = 'Reverted 0x08c379a0'
        + '0000000000000000000000000000000000000000000000000000000000000020'
        + '000000000000000000000000000000000000000000000000000000000000001b'
        + Buffer.from('Organization: unknown token').toString('hex').padEnd(64, '0');
      const err = new Error('Execution reverted');
      (err as any).cause = { cause: { data: revertData } };
      mockedOrganizationAbi.read.mockRejectedValue(err);

      const result = await tokenService.balanceOfTokens({ wallet: MOCK_ACCOUNT, tokens });
      expect(result).toStrictEqual([0n, 0n, 0n]);
    });

    it('rethrows generic contract errors', async () => {
      mockedOrganizationAbi.read.mockRejectedValue(new Error('PANIC'));
      await expect(tokenService.balanceOfTokens({ wallet: MOCK_ACCOUNT, tokens: [MOCK_TOKEN] })).rejects.toThrow();
    });
  });

  describe('balanceOfTokensNormalized', () => {
    it('scales raw balances by the currency fraction digits', async () => {
      mockedOrganizationAbi.read.mockResolvedValue([1000n, 2500n, 500n] as any);
      const result = await tokenService.balanceOfTokensNormalized({ wallet: MOCK_ACCOUNT, tokens: [MOCK_TOKEN] });
      expect(result.map(b => b.toNumber())).toStrictEqual([1, 2.5, 0.5]);
    });
  });

  describe('load', () => {
    it('fans the single token across wallets and mints', async () => {
      const wallets = [MOCK_ACCOUNT, '0x5555'] as Address[];
      const amounts = [1000n, 2000n];
      mockedOrganizationAbi.write.mockResolvedValue(MOCK_TX_HASH);

      const result = await tokenService.load({ privateKey: MOCK_SECRET, organization: MOCK_ORG, token: MOCK_TOKEN, wallets, amounts });

      expect(result).toBe(MOCK_TX_HASH);
      expect(mockedOrganizationAbi.write).toHaveBeenCalledWith({
        privateKey: MOCK_SECRET,
        contractAddress: MOCK_ORG,
        functionName: 'mint',
        args: [[MOCK_TOKEN, MOCK_TOKEN], wallets, amounts], // token fanned to match wallet count
      });
    });
  });

  describe('unload', () => {
    it('fans the wallet across tokens and burns', async () => {
      const tokens = [MOCK_TOKEN, '0x6666'] as Address[];
      const amounts = [500n, 300n];
      mockedOrganizationAbi.write.mockResolvedValue(MOCK_TX_HASH);

      const result = await tokenService.unload({ privateKey: MOCK_SECRET, organization: MOCK_ORG, wallet: MOCK_ACCOUNT, tokens, amounts });

      expect(result).toBe(MOCK_TX_HASH);
      expect(mockedOrganizationAbi.write).toHaveBeenCalledWith({
        privateKey: MOCK_SECRET,
        contractAddress: MOCK_ORG,
        functionName: 'burn',
        args: [tokens, [MOCK_ACCOUNT, MOCK_ACCOUNT], amounts], // wallet fanned to match token count
      });
    });
  });

  describe('getById', () => {
    it('returns the token address', async () => {
      mockedOrganizationAbi.read.mockResolvedValue(MOCK_TOKEN as any);
      const result = await tokenService.getById('0xcluster' as Hex);
      expect(result).toBe(MOCK_TOKEN);
    });

    it('returns null when the contract returns the zero address', async () => {
      mockedOrganizationAbi.read.mockResolvedValue(zeroAddress as any);
      const result = await tokenService.getById('0xcluster' as Hex);
      expect(result).toBeNull();
    });
  });

  describe('getValid (category + expiration filtering)', () => {
    beforeEach(() => {
      const now = new Date();
      const past = new Date(now.getFullYear() - 1, now.getMonth(), now.getDate());
      const future = new Date(now.getFullYear() + 1, now.getMonth(), now.getDate());
      const longAgo = new Date(now.getFullYear() - 2, now.getMonth(), now.getDate());

      const tokens: TokenContract[] = [
        { address: MOCK_TOKEN, validFrom: past, validUntil: future, metadata: { symbol: 'WFP-JOR-JOD-FOD' } }, // active
        { address: '0x2222' as Address, validFrom: longAgo, validUntil: past, metadata: { symbol: 'WFP-JOR-JOD-FOD' } }, // expired
      ];
      mockedConfigService.getCategoryToTokenIdMapping.mockReturnValue({ FOOD: 'WFP-JOR-JOD-FOD' });
      jest.spyOn(tokenService, 'fetchAllTokens').mockResolvedValue(tokens);
    });

    it('returns only active tokens for the category', async () => {
      const result = await tokenService.getValid({ category: 'FOOD', expirationTokenType: ExpirationTokenTypes.active });
      expect(result).toHaveLength(1);
      expect(result[0].address).toBe(MOCK_TOKEN);
    });

    it('returns all tokens for the category when type is all', async () => {
      const result = await tokenService.getValid({ category: 'FOOD', expirationTokenType: ExpirationTokenTypes.all });
      expect(result).toHaveLength(2);
    });

    it('returns empty for an unmapped category', async () => {
      const result = await tokenService.getValid({ category: 'UNKNOWN' });
      expect(result).toHaveLength(0);
    });
  });

  describe('getTokensBalance', () => {
    const tokens = [
      { address: MOCK_TOKEN, validFrom: new Date(), validUntil: new Date(), metadata: { symbol: 'X' } },
      { address: '0x2222' as Address, validFrom: new Date(), validUntil: new Date(), metadata: { symbol: 'X' } },
    ] as TokenContract[];

    it('attaches normalized balances to each token', async () => {
      jest.spyOn(tokenService, 'balanceOfTokensNormalized').mockResolvedValue([new BigNumber(10), new BigNumber(0)]);
      const result = await tokenService.getTokensBalance({ tokens, address: MOCK_ACCOUNT });
      expect(result).toHaveLength(2);
      expect(result[0].balance.toNumber()).toBe(10);
      expect(result[1].balance.toNumber()).toBe(0);
    });

    it('filters out zero balances when amountType is positive', async () => {
      jest.spyOn(tokenService, 'balanceOfTokensNormalized').mockResolvedValue([new BigNumber(10), new BigNumber(0)]);
      const result = await tokenService.getTokensBalance({ tokens, address: MOCK_ACCOUNT, amountType: AmountTokenTypes.positive });
      expect(result).toHaveLength(1);
      expect(result[0].balance.toNumber()).toBe(10);
    });
  });

  describe('expiration status statics', () => {
    const now = new Date('2024-06-01T00:00:00Z');
    const tok = (from: string, until: string): TokenContract =>
      ({ address: MOCK_TOKEN, validFrom: new Date(from), validUntil: new Date(until), metadata: { symbol: 'X' } });

    it('isExpired is true only when validUntil is before now', () => {
      expect(TokenService.isExpired(now, tok('2024-01-01', '2024-05-01'))).toBe(true);
      expect(TokenService.isExpired(now, tok('2024-01-01', '2024-12-01'))).toBe(false);
    });

    it('isFuture is true only when validFrom is after now', () => {
      expect(TokenService.isFuture(now, tok('2024-09-01', '2024-12-01'))).toBe(true);
      expect(TokenService.isFuture(now, tok('2024-01-01', '2024-12-01'))).toBe(false);
    });

    it('isActive is true only within the window', () => {
      expect(TokenService.isActive(now, tok('2024-01-01', '2024-12-01'))).toBe(true);
      expect(TokenService.isActive(now, tok('2024-01-01', '2024-05-01'))).toBe(false); // expired
      expect(TokenService.isActive(now, tok('2024-09-01', '2024-12-01'))).toBe(false); // future
    });
  });

  describe('fetchAllTokens', () => {
    it('paginates, decodes metadata, and caches the result', async () => {
      const symbolHex = '0x' + Buffer.from(JSON.stringify({ symbol: 'WFP-FOOD' })).toString('hex');
      mockedOrganizationAbi.read
        .mockResolvedValueOnce(2n as any) // getTokensCount
        .mockResolvedValueOnce([
          [1700000000n, 1700000000n],           // validFrom[]
          [1800000000n, 1800000000n],           // validUntil[]
          [symbolHex, symbolHex],               // metadata[]
          [MOCK_TOKEN, '0x2222'],               // addresses[]
        ] as any); // getValidities

      const result = await tokenService.fetchAllTokens();
      expect(result).toHaveLength(2);
      expect(result[0].metadata.symbol).toBe('WFP-FOOD');

      // second call served from cache - no further reads
      mockedOrganizationAbi.read.mockClear();
      const cached = await tokenService.fetchAllTokens();
      expect(cached).toHaveLength(2);
      expect(mockedOrganizationAbi.read).not.toHaveBeenCalled();
    });

    it('returns empty when the token count is zero', async () => {
      mockedOrganizationAbi.read.mockResolvedValueOnce(0n as any);
      const result = await tokenService.fetchAllTokens();
      expect(result).toStrictEqual([]);
    });
  });
});
