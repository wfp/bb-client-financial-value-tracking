import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';

import { ClientService } from '@/chain/client';
import { BlockchainConfigService } from "@/chain/config";

describe('[unit] infra/client.service', () => {
  let clientService: ClientService;
  let mockedConfigService: jest.Mocked<BlockchainConfigService>;

  const MOCK_RPC_URL = 'http://localhost:8545';
  const MOCK_ARCHIVE_URL = 'http://localhost:8546';

  const VALID_CONFIG = {
    nodeUrl: MOCK_RPC_URL,
    chainId: 1,
    deployerAuthorizedSecret: '0x1234567890123456789012345678901234567890123456789012345678901234',
    organizationContractAddress: '0x0000000000000000000000000000000000000001',
    walletFactoryContractAddress: '0x0000000000000000000000000000000000000002',
    tokenFactoryContractAddress: '0x0000000000000000000000000000000000000003',
    categoryToTokenId: { FOOD: 'FOOD-TOKEN-ID' },
    cryptoKey: '0x1234567890123456789012345678901234567890123456789012345678901234',
    currency: { name: 'USD', fractionDigits: 2 },
  };

  beforeEach(() => {
    mockedConfigService = new BlockchainConfigService(VALID_CONFIG as any) as jest.Mocked<BlockchainConfigService>;
    jest.spyOn(mockedConfigService, "getChainId").mockReturnValue(1);
    jest.spyOn(mockedConfigService, "getNodeUrl").mockReturnValue(MOCK_RPC_URL);
    jest.spyOn(mockedConfigService, "getArchiveNodeUrl").mockReturnValue(MOCK_ARCHIVE_URL);

    clientService = new ClientService({ configService: mockedConfigService });

  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('makeRuntimeChain', () => {
    const callPrivateMakeRuntimeChain = (rpcUrl: string) => (clientService as any).makeRuntimeChain(rpcUrl);

    it('should create runtime chain with proper configuration', () => {
      const result = callPrivateMakeRuntimeChain(MOCK_RPC_URL);

      expect(result).toHaveProperty('chain');
      expect(result).toHaveProperty('rpcUrl');
      expect(result).toHaveProperty('chainId');
      expect(result.chain).toHaveProperty('id');
      expect(result.chain).toHaveProperty('name');
      expect(result.chain.nativeCurrency.symbol).toBe('ETH');
      expect(result.rpcUrl).toBe(MOCK_RPC_URL);
      expect(typeof result.chainId).toBe('number');
    });

    it('should use chainId from config service', () => {
      const mockChainId = 1337;
      const getChainIdStub = jest.spyOn(mockedConfigService, 'getChainId').mockReturnValue(mockChainId);

      const result = callPrivateMakeRuntimeChain(MOCK_RPC_URL);

      expect(result.chainId).toBe(mockChainId);
      expect(result.chain.id).toBe(mockChainId);
      expect(getChainIdStub).toHaveBeenCalledTimes(1);
    });

    it('should pass chainId through as-is (no mainnet fallback)', () => {
        const getChainIdStub = jest.spyOn(mockedConfigService, 'getChainId').mockReturnValue(5);

        const result = callPrivateMakeRuntimeChain(MOCK_RPC_URL);

        expect(result.chainId).toBe(5);
        expect(result.chain.id).toBe(5);
        expect(getChainIdStub).toHaveBeenCalledTimes(1);
    });
  });

  describe('getPublicClient', () => {
    it('should return same instance when called multiple times (caching)', () => {
      const client1 = clientService.getPublicClient();
      const client2 = clientService.getPublicClient();

      expect(client1).toBe(client2);
    });

    it('should return valid public client', () => {
      const client = clientService.getPublicClient();

      expect(client).toBeDefined();
      expect(client).toHaveProperty('account');
      expect(client).toHaveProperty('chain');
      expect(client).toHaveProperty('transport');
      expect(mockedConfigService.getNodeUrl).toHaveBeenCalledTimes(1);
    });
  });

  describe('getArchiveClient', () => {
    it('should return same instance when called multiple times (caching)', () => {
      const client1 = clientService.getArchiveClient();
      const client2 = clientService.getArchiveClient();

      expect(client1).toBe(client2);
    });

    it('should return valid archive client', () => {
      const client = clientService.getArchiveClient();

      expect(client).toBeDefined();
      expect(client).toHaveProperty('account');
      expect(client).toHaveProperty('chain');
      expect(client).toHaveProperty('transport');
      expect(mockedConfigService.getArchiveNodeUrl).toHaveBeenCalledTimes(1);
    });
  });

  describe('getWalletClient', () => {
    const validPrivateKey = '0x1234567890123456789012345678901234567890123456789012345678901234';

    it('should create wallet client with valid private key', () => {
      const client = clientService.getWalletClient(validPrivateKey);

      expect(client ?? null).not.toBeNull();
      expect(client).toHaveProperty('account');
      expect(client).toHaveProperty('chain');
      expect(client).toHaveProperty('transport');
      expect(typeof client.account.address).toBe('string');
    });

    it('should create different instances for each call (no caching)', () => {
      const client1 = clientService.getWalletClient(validPrivateKey);
      const client2 = clientService.getWalletClient(validPrivateKey);

      expect(client1).not.toBe(client2);
      expect(client1.account.address).toBe(client2.account.address);
    });

    it('should throw for invalid private key format - missing 0x prefix', () => {
      const invalidPrivateKey = '1234567890123456789012345678901234567890123456789012345678901234' as any;
      expect(() => clientService.getWalletClient(invalidPrivateKey)).toThrow();
    });

    it('should throw for invalid private key format - wrong length', () => {
      const shortPrivateKey = '0x123456789012345678901234567890123456789012345678901234567890' as any;
      expect(() => clientService.getWalletClient(shortPrivateKey)).toThrow();
    });
  });
});
