import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import type { Address, Hash, PublicClient } from 'viem';

import { NonceService, type NonceStrategy } from '@/chain/nonce';
import { ClientService } from '@/chain/client';

describe('[unit] infra/nonce.service', () => {
  let nonceService: NonceService;
  let mockedClientService: jest.Mocked<ClientService>;
  let mockedNonceStrategy: jest.Mocked<NonceStrategy>;
  let mockedPublicClient: jest.Mocked<PublicClient>;

  const MOCK_ADDRESS = '0x1234567890123456789012345678901234567890' as Address;

  beforeEach(() => {
    jest.clearAllMocks();
    mockedPublicClient = {
      getTransactionCount: jest.fn<() => Promise<number>>().mockResolvedValue(42),
      getTransaction: jest.fn()
    } as unknown as jest.Mocked<PublicClient>;
    mockedClientService = { getPublicClient: jest.fn().mockReturnValue(mockedPublicClient) } as unknown as jest.Mocked<ClientService>;
    mockedNonceStrategy = {
      getNextNonce: jest.fn<() => Promise<number>>().mockResolvedValue(100),
      isAddressBlocked: jest.fn<() => Promise<boolean>>().mockResolvedValue(true),
      onTransactionFailed: jest.fn(),
      deleteNonceRecord: jest.fn(),
    } as unknown as jest.Mocked<NonceStrategy>;
  });

  describe('[builtin] getUsedNonce', () => {
    const MOCK_HASH = "0xabcdef1234567890" as Hash;

    beforeEach(() => { nonceService = new NonceService({ clientService: mockedClientService}) });

    it("should return nonce when transaction contains a nonce", async () => {
      mockedPublicClient.getTransaction.mockResolvedValue({ nonce: 42 } as any);
      const result = await nonceService.getUsedNonce(MOCK_HASH);

      expect(result).toBe(42);
      expect(mockedClientService.getPublicClient).toHaveBeenCalledTimes(1);
      expect(mockedPublicClient.getTransaction).toHaveBeenCalledWith({ hash: MOCK_HASH });
    });

    it("should return null when transaction nonce is undefined", async () => {
      mockedPublicClient.getTransaction.mockResolvedValue({ nonce: undefined } as any);
      const result = await nonceService.getUsedNonce(MOCK_HASH);

      expect(result).toBeNull();
      expect(mockedClientService.getPublicClient).toHaveBeenCalledTimes(1);
      expect(mockedPublicClient.getTransaction).toHaveBeenCalledWith({ hash: MOCK_HASH });
    });

    it("should return null on error", async () => {
      mockedPublicClient.getTransaction.mockRejectedValue(new Error("PANIC"))
      const result = await nonceService.getUsedNonce(MOCK_HASH, { interval: 100, retries: 3 });
      expect(result).toBeNull();
      expect(mockedPublicClient.getTransaction).toHaveBeenCalledTimes(4);
    });

    it("should retry and return result on retry", async () => {
      mockedPublicClient.getTransaction
        .mockRejectedValueOnce(new Error("PANIC"))
        .mockResolvedValueOnce({ nonce: 21 } as any);

      const result = await nonceService.getUsedNonce(MOCK_HASH, { interval: 100, retries: 3 });

      expect(result).toBe(21);
      expect(mockedPublicClient.getTransaction).toHaveBeenCalledTimes(2);
    });

    it("should handle bigints", async () => {
      mockedPublicClient.getTransaction.mockResolvedValue({ nonce: BigInt(999) } as any);
      const result = await nonceService.getUsedNonce(MOCK_HASH);

      expect(result).toBe(999);
      expect(mockedClientService.getPublicClient).toHaveBeenCalledTimes(1);
      expect(mockedPublicClient.getTransaction).toHaveBeenCalledWith({ hash: MOCK_HASH });
    });
  });

  describe('[builtin] getNonce', () => {
    beforeEach(() => { nonceService = new NonceService({ clientService: mockedClientService}) });

    it("should get nonce directly from the blockchain", async () => {
      const nonce = await nonceService.getNextNonce(MOCK_ADDRESS);
      expect(nonce).toBe(42);
      expect(mockedClientService.getPublicClient).toHaveBeenCalledTimes(1);
      expect(mockedPublicClient.getTransactionCount).toHaveBeenCalledWith({ address: MOCK_ADDRESS });
    });

    it('should get fresh nonce from blockchain on each call', async () => {
      mockedPublicClient.getTransactionCount.mockResolvedValueOnce(10)
        .mockResolvedValueOnce(11)
        .mockResolvedValueOnce(12);

      const privateMutexes = (nonceService as any).mutexes;
      const nonce1 = await nonceService.getNextNonce(MOCK_ADDRESS);
      const nonce2 = await nonceService.getNextNonce(MOCK_ADDRESS);
      const nonce3 = await nonceService.getNextNonce(MOCK_ADDRESS);

      expect(nonce1).toBe(10);
      expect(nonce2).toBe(11);
      expect(nonce3).toBe(12);
      expect(privateMutexes.size).toBe(0);
    });

    it('should handle blockchain errors gracefully', async () => {
      mockedPublicClient.getTransactionCount.mockRejectedValue(new Error('Blockchain connection failed'));
      const privateMutexes = (nonceService as any).mutexes;
      await expect(nonceService.getNextNonce(MOCK_ADDRESS)).rejects.toThrow("Blockchain connection failed");
      expect(privateMutexes.size).toBe(0);
    });
  });
  describe('[custom] getNonce', () => {
    beforeEach(() => { nonceService = new NonceService({ clientService: mockedClientService, strategy: mockedNonceStrategy }) });

    it("should immediately return nonce from strategy without querying blockchain", async () => {
      const nonce = await nonceService.getNextNonce(MOCK_ADDRESS);
      expect(nonce).toBe(100);
      expect(mockedNonceStrategy.getNextNonce).toHaveBeenCalledWith(MOCK_ADDRESS);
      expect(mockedClientService.getPublicClient).not.toHaveBeenCalled();
    });
  });

  describe('[builtin] isAddressBlocked', () => {
    beforeEach(() => { nonceService = new NonceService({ clientService: mockedClientService}) });
    it("noop - strategy should not be called", async () => {
      const blocked = await nonceService.isAddressBlocked(MOCK_ADDRESS);
      expect(blocked).toBe(false);
      expect(mockedNonceStrategy.isAddressBlocked).not.toHaveBeenCalled();
    });
  });
  describe('[custom] isAddressBlocked', () => {
    beforeEach(() => { nonceService = new NonceService({ clientService: mockedClientService, strategy: mockedNonceStrategy }) });

    it("should hand off to the nonce strategy", async () => {
      const blocked = await nonceService.isAddressBlocked(MOCK_ADDRESS);
      expect(blocked).toBe(true);
      expect(mockedNonceStrategy.isAddressBlocked).toHaveBeenCalledWith(MOCK_ADDRESS);
    });
  });

  describe('[builtin] onTransactionFailed', () => {
    beforeEach(() => { nonceService = new NonceService({ clientService: mockedClientService}) });
    it("noop - strategy should not be called", async () => {
      await nonceService.onTransactionFailed(MOCK_ADDRESS, "Failure reason");
      expect(mockedNonceStrategy.onTransactionFailed).not.toHaveBeenCalled();
    });
  });
  describe('[custom] onTransactionFailed', () => {
    beforeEach(() => { nonceService = new NonceService({ clientService: mockedClientService, strategy: mockedNonceStrategy }) });

    it("should hand off to the nonce strategy", async () => {
      await nonceService.onTransactionFailed(MOCK_ADDRESS, "Failure reason");
      expect(mockedNonceStrategy.onTransactionFailed).toHaveBeenCalledWith(MOCK_ADDRESS, "Failure reason");
    });
  });

  describe('[builtin] deleteNonceRecord', () => {
    beforeEach(() => { nonceService = new NonceService({ clientService: mockedClientService}) });
    it("noop - strategy should not be called", async () => {
      await nonceService.deleteNonceRecord(MOCK_ADDRESS);
      expect(mockedNonceStrategy.deleteNonceRecord).not.toHaveBeenCalled();
    });
  });
  describe('[custom] deleteNonceRecord', () => {
    beforeEach(() => { nonceService = new NonceService({ clientService: mockedClientService, strategy: mockedNonceStrategy }) });

    it("should hand off to the nonce strategy", async () => {
      await nonceService.deleteNonceRecord(MOCK_ADDRESS);
      expect(mockedNonceStrategy.deleteNonceRecord).toHaveBeenCalledWith(MOCK_ADDRESS);
    });
  });
});
