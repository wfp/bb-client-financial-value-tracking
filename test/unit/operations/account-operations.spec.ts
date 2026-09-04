import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { encodeEventTopics, type Address, type Hash, type Hex, type Log, type TransactionReceipt } from 'viem';

import { AccountOperations } from '@/operations/account-operations';
import { OrganizationService, TokenService, WalletService } from "@/contracts";
import { ConfigService, ReceiptService } from '@/chain';
import { organizationAbi, proxyWalletAbi, walletFactoryAbi } from '@/abi/generated';
import { BlockchainRoles, PredefinedCurrency } from '@/types';
import { TransactionFailedException } from '@/exception/transaction-failed.exception';
import { TokenNotFoundException } from '@/exception/token-not-found.exception';
import { CategoryTokenMappingNotFoundException } from '@/exception/category-token-mapping-not-found.exception';

const MOCK_ORG = '0x1111111111111111111111111111111111111111' as Address;
const MOCK_WALLET_FACTORY = '0x2222222222222222222222222222222222222222' as Address;
const MOCK_TOKEN_FACTORY = '0x3333333333333333333333333333333333333333' as Address;
const MOCK_WALLET = '0x4444444444444444444444444444444444444444' as Address;
const MOCK_ACCOUNT = '0x5555555555555555555555555555555555555555' as Address;
const MOCK_TOKEN = '0x6666666666666666666666666666666666666666' as Address;
const MOCK_SECRET = '0xdeadbeef' as Hex;
const MOCK_HASH = '0xabc' as Hash;
const MOCK_CURRENCY: PredefinedCurrency = { name: 'JOD', fractionDigits: 3 };

// Build a real log for an event so parseEventLogs decodes it genuinely.
function eventLog(abi: any, eventName: string, args: Record<string, unknown>): Log {
  const topics = encodeEventTopics({ abi, eventName, args } as any);
  return {
    address: MOCK_ORG,
    topics,
    data: '0x',
    blockNumber: 1n,
    blockHash: '0x0',
    logIndex: 0,
    transactionHash: MOCK_HASH,
    transactionIndex: 0,
    removed: false,
  } as unknown as Log;
}

function receiptWith(logs: Log[], status: 'success' | 'reverted' = 'success'): TransactionReceipt {
  return { status, logs } as unknown as TransactionReceipt;
}

describe('[unit] operations/account-operations', () => {
  let accountOps: AccountOperations;
  let mockedTokenService: jest.Mocked<TokenService>;
  let mockedWalletService: jest.Mocked<WalletService>;
  let mockedOrganizationService: jest.Mocked<OrganizationService>;
  let mockedReceiptService: jest.Mocked<ReceiptService>;
  let mockedConfigService: jest.Mocked<ConfigService>;

  const authorizedLog = () => eventLog(proxyWalletAbi, 'Authorized', { organization: MOCK_ORG, account: MOCK_WALLET });
  const roleAdjustedLog = () => eventLog(organizationAbi, 'RoleAdjusted', { account: MOCK_WALLET, organization: MOCK_ORG, role: '0x' + '00'.repeat(32) as Hex });
  const walletCreatedLog = () => eventLog(walletFactoryAbi, 'ProxyWalletCreated', { wallet: MOCK_WALLET, role: '0x' + '00'.repeat(32) as Hex });

  beforeEach(() => {
    jest.clearAllMocks();

    mockedTokenService = {
      deployNewExpiringToken: jest.fn<any>().mockResolvedValue(MOCK_HASH),
      getById: jest.fn<any>().mockResolvedValue(MOCK_TOKEN),
      setMetadata: jest.fn<any>().mockResolvedValue(MOCK_HASH),
      updateValidity: jest.fn<any>().mockResolvedValue(MOCK_HASH),
      invalidateTokenCache: jest.fn<any>(),
    } as unknown as jest.Mocked<TokenService>;

    mockedWalletService = {
      deployNewProxyWallet: jest.fn<any>().mockResolvedValue(MOCK_HASH),
      parseWalletCreatedEventForAddress: jest.fn<any>().mockReturnValue(MOCK_WALLET),
      authorize: jest.fn<any>().mockResolvedValue(MOCK_HASH),
      deauthorize: jest.fn<any>().mockResolvedValue(MOCK_HASH),
    } as unknown as jest.Mocked<WalletService>;

    mockedOrganizationService = {
      adjustUserRole: jest.fn<any>().mockResolvedValue(MOCK_HASH),
    } as unknown as jest.Mocked<OrganizationService>;

    mockedReceiptService = {
      getTransactionReceipt: jest.fn<any>(),
    } as unknown as jest.Mocked<ReceiptService>;

    mockedConfigService = {
      getCryptoKey: jest.fn<() => string>().mockReturnValue('0'.repeat(64)),
      getDeployerAuthorizedSecret: jest.fn<() => Hex>().mockReturnValue(MOCK_SECRET),
      getOrganizationContractAddress: jest.fn<() => Address>().mockReturnValue(MOCK_ORG),
      getWalletFactoryAddress: jest.fn<() => Address>().mockReturnValue(MOCK_WALLET_FACTORY),
      getTokenFactoryAddress: jest.fn<() => Address>().mockReturnValue(MOCK_TOKEN_FACTORY),
      getCurrency: jest.fn<() => PredefinedCurrency>().mockReturnValue(MOCK_CURRENCY),
      getCategoryToTokenIdMapping: jest.fn<() => Record<string, string>>().mockReturnValue({ FOOD: 'WFP-FOOD' }),
    } as unknown as jest.Mocked<ConfigService>;

    accountOps = new AccountOperations({
      configService: mockedConfigService,
      walletService: mockedWalletService,
      tokenService: mockedTokenService,
      organizationService: mockedOrganizationService,
      receiptService: mockedReceiptService,
    });
  });

  describe('createAccountData', () => {
    it('generates a keypair and returns encrypted key + iv + address', () => {
      const result = accountOps.createAccountData();
      expect(result.blockchainAddress).toMatch(/^0x[a-fA-F0-9]{40}$/);
      expect(typeof result.privateKeyEncrypted).toBe('string');
      expect(typeof result.initializationVector).toBe('string');
    });

    it('produces different credentials on each call', () => {
      const a = accountOps.createAccountData();
      const b = accountOps.createAccountData();
      expect(a.blockchainAddress).not.toBe(b.blockchainAddress);
    });
  });

  describe('authorizeWallet', () => {
    it('returns both results when both steps succeed', async () => {
      mockedReceiptService.getTransactionReceipt
        .mockResolvedValueOnce(receiptWith([authorizedLog()]))   // proxy auth
        .mockResolvedValueOnce(receiptWith([roleAdjustedLog()])); // role assignment

      const result = await accountOps.authorizeWallet({ blockchainAddress: MOCK_ACCOUNT, wallet: MOCK_WALLET, role: BlockchainRoles.beneficiary });

      expect(mockedWalletService.authorize).toHaveBeenCalledWith({
        privateKey: MOCK_SECRET, organization: MOCK_ORG, account: MOCK_ACCOUNT, wallet: MOCK_WALLET,
      });
      expect(mockedOrganizationService.adjustUserRole).toHaveBeenCalled();
      expect(result.walletAuthorization).not.toBeNull();
      expect(result.roleAssignment).not.toBeNull();
    });

    it('returns both null and skips role assignment when proxy auth fails', async () => {
      mockedReceiptService.getTransactionReceipt.mockResolvedValueOnce(receiptWith([], 'reverted'));

      const result = await accountOps.authorizeWallet({ blockchainAddress: MOCK_ACCOUNT, wallet: MOCK_WALLET, role: BlockchainRoles.beneficiary });

      expect(result).toEqual({ walletAuthorization: null, roleAssignment: null });
      expect(mockedOrganizationService.adjustUserRole).not.toHaveBeenCalled();
    });

    it('returns partial success when proxy auth succeeds but role assignment fails', async () => {
      mockedReceiptService.getTransactionReceipt
        .mockResolvedValueOnce(receiptWith([authorizedLog()]))    // proxy auth ok
        .mockResolvedValueOnce(receiptWith([], 'reverted'));      // role assignment fails

      const result = await accountOps.authorizeWallet({ blockchainAddress: MOCK_ACCOUNT, wallet: MOCK_WALLET, role: BlockchainRoles.beneficiary });

      expect(result.walletAuthorization).not.toBeNull();
      expect(result.roleAssignment).toBeNull();
    });

    it('returns partial success when the expected role event is missing from an otherwise-successful receipt', async () => {
      mockedReceiptService.getTransactionReceipt
        .mockResolvedValueOnce(receiptWith([authorizedLog()]))    // proxy auth ok
        .mockResolvedValueOnce(receiptWith([], 'success'));       // success but no RoleAdjusted event

      const result = await accountOps.authorizeWallet({ blockchainAddress: MOCK_ACCOUNT, wallet: MOCK_WALLET, role: BlockchainRoles.beneficiary });

      expect(result.walletAuthorization).not.toBeNull();
      expect(result.roleAssignment).toBeNull();
    });
  });

  describe('provisionWallet', () => {
    it('deploys wallet, parses address, authorizes, and aggregates all results', async () => {
      mockedReceiptService.getTransactionReceipt
        .mockResolvedValueOnce(receiptWith([walletCreatedLog()]))  // wallet deploy
        .mockResolvedValueOnce(receiptWith([authorizedLog()]))     // proxy auth
        .mockResolvedValueOnce(receiptWith([roleAdjustedLog()]));  // role assignment

      const result = await accountOps.provisionWallet({ blockchainAddress: MOCK_ACCOUNT, role: BlockchainRoles.beneficiary });

      expect(mockedWalletService.deployNewProxyWallet).toHaveBeenCalledWith({ privateKey: MOCK_SECRET, walletFactory: MOCK_WALLET_FACTORY, role: BlockchainRoles.beneficiary });
      expect(result.wallet).toBe(MOCK_WALLET);
      expect(result.walletCreation).not.toBeNull();
      expect(result.walletAuthorization).not.toBeNull();
      expect(result.roleAssignment).not.toBeNull();
    });

    it('throws when the wallet deploy receipt is reverted', async () => {
      mockedReceiptService.getTransactionReceipt.mockResolvedValueOnce(receiptWith([], 'reverted'));
      await expect(accountOps.provisionWallet({ blockchainAddress: MOCK_ACCOUNT, role: BlockchainRoles.beneficiary }))
        .rejects.toThrow(TransactionFailedException);
    });

    it('throws when the wallet deploy receipt is missing', async () => {
      mockedReceiptService.getTransactionReceipt.mockResolvedValueOnce(null as any);
      await expect(accountOps.provisionWallet({ blockchainAddress: MOCK_ACCOUNT, role: BlockchainRoles.beneficiary }))
        .rejects.toThrow(TransactionFailedException);
    });
  });

  describe('revokeWallet', () => {
    it('deauthorizes and returns receipt', async () => {
      mockedReceiptService.getTransactionReceipt.mockResolvedValue(receiptWith([], 'success'));
      const result = await accountOps.revokeWallet({ wallet: MOCK_WALLET, blockchainAddress: MOCK_ACCOUNT });

      expect(mockedWalletService.deauthorize).toHaveBeenCalledWith({
        privateKey: MOCK_SECRET, organization: MOCK_ORG, account: MOCK_ACCOUNT, wallet: MOCK_WALLET,
      });
      expect(result.hash).toBe(MOCK_HASH);
    });

    it('throws on reverted receipt', async () => {
      mockedReceiptService.getTransactionReceipt.mockResolvedValue(receiptWith([], 'reverted'));
      await expect(accountOps.revokeWallet({ wallet: MOCK_WALLET, blockchainAddress: MOCK_ACCOUNT }))
        .rejects.toThrow(TransactionFailedException);
    });
  });

  describe('deployToken', () => {
    it('deploys, resolves address, sets metadata, invalidates cache, returns full result', async () => {
      mockedReceiptService.getTransactionReceipt
        .mockResolvedValueOnce(receiptWith([], 'success'))  // deploy
        .mockResolvedValueOnce(receiptWith([], 'success')); // setMetadata

      const result = await accountOps.deployToken({ category: 'FOOD', startDate: new Date('2024-01-01'), expireDate: new Date('2024-12-31') });

      expect(mockedTokenService.deployNewExpiringToken).toHaveBeenCalled();
      expect(mockedTokenService.getById).toHaveBeenCalled();
      expect(mockedTokenService.setMetadata).toHaveBeenCalled();
      expect(mockedTokenService.invalidateTokenCache).toHaveBeenCalled();
      expect(result.address).toBe(MOCK_TOKEN);
      expect(result.tokenCreation).not.toBeNull();
      expect(result.metadataWrite).not.toBeNull();
    });

    it('returns metadataWrite: null when the metadata tx fails (partial success)', async () => {
      mockedReceiptService.getTransactionReceipt
        .mockResolvedValueOnce(receiptWith([], 'success'))   // deploy ok
        .mockResolvedValueOnce(receiptWith([], 'reverted')); // setMetadata fails

      const result = await accountOps.deployToken({ category: 'FOOD', startDate: new Date('2024-01-01'), expireDate: new Date('2024-12-31') });

      expect(result.address).toBe(MOCK_TOKEN);
      expect(result.tokenCreation).not.toBeNull();
      expect(result.metadataWrite).toBeNull();
      expect(mockedTokenService.invalidateTokenCache).toHaveBeenCalled(); // cache still invalidated
    });

    it('throws when the deploy receipt is reverted', async () => {
      mockedReceiptService.getTransactionReceipt.mockResolvedValueOnce(receiptWith([], 'reverted'));
      await expect(accountOps.deployToken({ category: 'FOOD', startDate: new Date(), expireDate: new Date() }))
        .rejects.toThrow(TransactionFailedException);
    });

    it('throws TokenNotFound when the deployed token cannot be resolved by cluster id', async () => {
      mockedReceiptService.getTransactionReceipt.mockResolvedValueOnce(receiptWith([], 'success'));
      mockedTokenService.getById.mockResolvedValue(null as any);
      await expect(accountOps.deployToken({ category: 'FOOD', startDate: new Date(), expireDate: new Date() }))
        .rejects.toThrow(TokenNotFoundException);
    });

    it('throws CategoryTokenMappingNotFound for an unmapped category', async () => {
      await expect(accountOps.deployToken({ category: 'UNKNOWN', startDate: new Date(), expireDate: new Date() }))
        .rejects.toThrow(CategoryTokenMappingNotFoundException);
    });
  });

  describe('updateTokenValidity', () => {
    it('converts dates to timestamps, updates validity, invalidates cache', async () => {
      mockedReceiptService.getTransactionReceipt.mockResolvedValue(receiptWith([], 'success'));
      const start = new Date('2024-01-01T00:00:00Z');
      const expire = new Date('2024-12-31T00:00:00Z');

      const result = await accountOps.updateTokenValidity({ tokenAddress: MOCK_TOKEN, startDate: start, expireDate: expire });

      expect(mockedTokenService.updateValidity).toHaveBeenCalledWith({
        privateKey: MOCK_SECRET,
        token: MOCK_TOKEN,
        validFrom: BigInt(Math.floor(start.getTime() / 1000)),
        validUntil: BigInt(Math.floor(expire.getTime() / 1000)),
      });
      expect(mockedTokenService.invalidateTokenCache).toHaveBeenCalled();
      expect(result.hash).toBe(MOCK_HASH);
    });

    it('throws on reverted receipt', async () => {
      mockedReceiptService.getTransactionReceipt.mockResolvedValue(receiptWith([], 'reverted'));
      await expect(accountOps.updateTokenValidity({ tokenAddress: MOCK_TOKEN, startDate: new Date(), expireDate: new Date() }))
        .rejects.toThrow(TransactionFailedException);
    });
  });
});
