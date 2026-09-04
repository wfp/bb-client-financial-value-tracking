import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { encodeEventTopics, type Address, type Hash, type Hex } from 'viem';

import { AbiWrapper } from '@/abi/contract-wrapper';
import { proxyWalletAbi, walletFactoryAbi } from '@/abi/generated';

import { TokenService } from '@/contracts/token';
import { WalletService } from '@/contracts/wallet';
import { BlockchainRoles } from '@/types';
import { ProxyWalletEventNotFoundException } from '@/exception/proxy-wallet-event-not-found.exception';
import { BigNumber } from '@/utils/big-number';

describe('[unit] infra/wallet.service', () => {
  let walletService: WalletService;
  let mockedWalletFactoryAbi: jest.Mocked<AbiWrapper<typeof walletFactoryAbi>>;
  let mockedProxyWalletAbi: jest.Mocked<AbiWrapper<typeof proxyWalletAbi>>;
  let mockedTokenService: jest.Mocked<TokenService>;

  const MOCK_WALLET_FACTORY = '0xabcdefabcdefabcdefabcd1234567890123456ab' as Address;
  const MOCK_PROXY = '0x1234567890123456789012345678901234567890' as Address;
  const MOCK_ROLE = ('0x' + '00'.repeat(32)) as Hex;
  const MOCK_SECRET = '0xsecret' as Hex;
  const MOCK_TX_HASH = '0xhash' as Hash;

  beforeEach(() => {
    jest.clearAllMocks();

    mockedWalletFactoryAbi = { write: jest.fn(), read: jest.fn(), readArchive: jest.fn() } as unknown as jest.Mocked<AbiWrapper<typeof walletFactoryAbi>>;
    mockedProxyWalletAbi = { write: jest.fn(), read: jest.fn(), readArchive: jest.fn() } as unknown as jest.Mocked<AbiWrapper<typeof proxyWalletAbi>>;
    mockedTokenService = {
      getTokensPerCategory: jest.fn<any>(),
      getTokensBalance: jest.fn<any>(),
      getWithBalance: jest.fn<any>(),
    } as unknown as jest.Mocked<TokenService>;

    walletService = new WalletService({
      walletFactoryAbiWrapper: mockedWalletFactoryAbi,
      proxyWalletAbiWrapper: mockedProxyWalletAbi,
      tokenService: mockedTokenService,
    });
  });

  describe('deployNewProxyWallet', () => {
    it('hashes the BENEFICIARY role and submits newWallet, returning the tx hash', async () => {
      mockedWalletFactoryAbi.write.mockResolvedValue(MOCK_TX_HASH);

      const result = await walletService.deployNewProxyWallet({ privateKey: MOCK_SECRET, walletFactory: MOCK_WALLET_FACTORY, role: BlockchainRoles.beneficiary });

      expect(result).toBe(MOCK_TX_HASH);
      const call = mockedWalletFactoryAbi.write.mock.calls[0][0] as any;
      expect(call.contractAddress).toBe(MOCK_WALLET_FACTORY);
      expect(call.privateKey).toBe(MOCK_SECRET);
      expect(call.functionName).toBe('newWallet');
      expect(call.args[0]).toMatch(/^0x[a-fA-F0-9]{64}$/); // role passed as keccak hash
    });

    it('hashes the VENDOR role distinctly from BENEFICIARY', async () => {
      mockedWalletFactoryAbi.write.mockResolvedValue(MOCK_TX_HASH);

      await walletService.deployNewProxyWallet({ privateKey: MOCK_SECRET, walletFactory: MOCK_WALLET_FACTORY, role: BlockchainRoles.beneficiary });
      await walletService.deployNewProxyWallet({ privateKey: MOCK_SECRET, walletFactory: MOCK_WALLET_FACTORY, role: BlockchainRoles.vendor });

      const beneficiaryHash = (mockedWalletFactoryAbi.write.mock.calls[0][0] as any).args[0];
      const vendorHash = (mockedWalletFactoryAbi.write.mock.calls[1][0] as any).args[0];
      expect(beneficiaryHash).not.toBe(vendorHash);
    });

    it('rethrows wallet factory errors', async () => {
      const err = new Error('WalletFactory call failed');
      mockedWalletFactoryAbi.write.mockRejectedValue(err);
      await expect(walletService.deployNewProxyWallet({ privateKey: MOCK_SECRET, walletFactory: MOCK_WALLET_FACTORY, role: BlockchainRoles.beneficiary }))
        .rejects.toThrow(err);
    });
  });

  describe('parseWalletCreatedEventForAddress', () => {
    it('returns the wallet address from a ProxyWalletCreated log', () => {
      const topics = encodeEventTopics({ abi: walletFactoryAbi, eventName: 'ProxyWalletCreated', args: { wallet: MOCK_PROXY, role: MOCK_ROLE } } as any);
      const log = { address: MOCK_WALLET_FACTORY, topics, data: '0x', blockNumber: 1n, blockHash: '0x0', logIndex: 0, transactionHash: MOCK_TX_HASH, transactionIndex: 0, removed: false };

      const result = walletService.parseWalletCreatedEventForAddress([log] as any);
      expect(result).toBe(MOCK_PROXY);
    });

    it('throws ProxyWalletEventNotFoundException when no matching event is present', () => {
      expect(() => walletService.parseWalletCreatedEventForAddress([])).toThrow(ProxyWalletEventNotFoundException);
    });
  });

  describe('getBalance', () => {
    it('sums token balances per category into the Balance shape', async () => {
      const perCategory = [
        { category: 'FOOD', tokens: [{ address: '0x111' }, { address: '0x222' }] },
        { category: 'CASH', tokens: [{ address: '0x333' }] },
        { category: 'WASH', tokens: [] },
      ];
      mockedTokenService.getTokensPerCategory.mockResolvedValue(perCategory as any);
      mockedTokenService.getTokensBalance
        .mockResolvedValueOnce([{ balance: new BigNumber('10.5') }, { balance: new BigNumber('5.2') }] as any)
        .mockResolvedValueOnce([{ balance: new BigNumber('100') }] as any)
        .mockResolvedValueOnce([] as any);

      const result = await walletService.getBalance({ wallet: MOCK_PROXY, categories: ['FOOD', 'CASH', 'WASH'], status: 'active' });

      expect(result.wallet).toBe(MOCK_PROXY);
      expect(result.status).toBe('active');
      expect(result.categories).toHaveLength(3);
      expect(result.categories[0]).toMatchObject({ category: 'FOOD' });
      expect(result.categories[0].value.toNumber()).toBe(15.7);
      expect(result.categories[1].value.toNumber()).toBe(100);
      expect(result.categories[2].value.toNumber()).toBe(0);
    });

    it('produces zero-value categories when there are no tokens', async () => {
      mockedTokenService.getTokensPerCategory.mockResolvedValue([{ category: 'FOOD', tokens: [] }, { category: 'CASH', tokens: [] }] as any);
      mockedTokenService.getTokensBalance.mockResolvedValue([] as any);

      const result = await walletService.getBalance({ wallet: MOCK_PROXY, categories: ['FOOD', 'CASH'], status: 'active' });

      expect(result.categories).toHaveLength(2);
      expect(result.categories.every(c => c.value.toNumber() === 0)).toBe(true);
    });

    it('rethrows token service errors', async () => {
      const err = new Error('Token service call failed');
      mockedTokenService.getTokensPerCategory.mockRejectedValue(err);
      await expect(walletService.getBalance({ wallet: MOCK_PROXY, categories: ['FOOD'], status: 'active' }))
        .rejects.toThrow(err);
    });
  });

  describe('getBalanceForCategories', () => {
    it('dedupes categories and returns per-category tokens with balances', async () => {
      mockedTokenService.getWithBalance
        .mockResolvedValueOnce([{ address: '0x111', balance: new BigNumber('1') }] as any)
        .mockResolvedValueOnce([{ address: '0x333', balance: new BigNumber('2') }] as any);

      const result = await walletService.getBalanceForCategories({ wallet: MOCK_PROXY, categories: ['FOOD', 'FOOD', 'CASH'] });

      // FOOD deduped -> two unique categories, two getWithBalance calls
      expect(mockedTokenService.getWithBalance).toHaveBeenCalledTimes(2);
      expect(result).toHaveLength(2);
      expect(result[0].category).toBe('FOOD');
      expect(result[1].category).toBe('CASH');
    });
  });
});
