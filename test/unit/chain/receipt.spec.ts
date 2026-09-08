import { describe, it, expect, beforeEach, jest } from '@jest/globals';

import { ReceiptService } from '@/chain/receipt';
import { ClientService } from '@/chain/client';
import { BlockchainConfigService } from '@/chain/config';
import type { Hash, PublicClient } from 'viem';

describe('[unit] infra/receipt.service', () => {
  let receiptService: ReceiptService;
  let mockedClientService: jest.Mocked<ClientService>;
  let mockedConfigService: jest.Mocked<BlockchainConfigService>;
  let mockedPublicClient: jest.Mocked<PublicClient>;

  const MOCK_HASH = "0xabcdef1234567890" as Hash;

  beforeEach(() => {
    jest.clearAllMocks();
    mockedPublicClient = {
      getTransaction: jest.fn(),
      getTransactionReceipt: jest.fn()
    } as unknown as jest.Mocked<PublicClient>;

    mockedClientService = {
      getPublicClient: jest.fn().mockReturnValue(mockedPublicClient)
    } as unknown as jest.Mocked<ClientService>;

    mockedConfigService = {
      getReceiptFetchInterval: jest.fn<() => number>().mockReturnValue(10)
    } as unknown as jest.Mocked<BlockchainConfigService>;
  });

  describe("[builtin] getTransactionReceipt", () => {
    beforeEach(() => { receiptService = new ReceiptService({ clientService: mockedClientService, configService: mockedConfigService }) });
    it("should get the transaction receipt successfully", async () => {
      const mockReceipt = {
        transactionHash: MOCK_HASH,
        status: 'success',
        blockNumber: BigInt(12345),
        gasUsed: BigInt(21000),
      };
      mockedPublicClient.getTransactionReceipt.mockResolvedValue(mockReceipt as any);
      const result = await receiptService.getTransactionReceipt(MOCK_HASH);

      expect(result).toBe(mockReceipt);
      expect(mockedPublicClient.getTransactionReceipt).toHaveBeenCalledWith({ hash: MOCK_HASH });
    });

    it("should handle failed transactions", async () => {
      const mockReceipt = {
        transactionHash: MOCK_HASH,
        status: 'reverted',
        blockNumber: BigInt(12345),
        gasUsed: BigInt(21000),
      };
      mockedPublicClient.getTransactionReceipt.mockResolvedValue(mockReceipt as any);
      const result = await receiptService.getTransactionReceipt(MOCK_HASH);

      expect(result?.status).toBe("reverted");
    });

    it("returns null when the receipt never resolves after retries", async () => {
      mockedPublicClient.getTransactionReceipt.mockResolvedValue(null as any);
      const result = await receiptService.getTransactionReceipt(MOCK_HASH, { retries: 1, interval: 1 });

      expect(result).toBeNull();
    });
  });

  describe("[strategy] getTransactionReceipt", () => {
    it("delegates to a supplied strategy and does not poll the chain", async () => {
      const strategyReceipt = { transactionHash: MOCK_HASH, status: 'success' };
      const strategy = { getTransactionReceipt: jest.fn<any>().mockResolvedValue(strategyReceipt) };
      receiptService = new ReceiptService({
        clientService: mockedClientService,
        configService: mockedConfigService,
        strategy,
      });

      const result = await receiptService.getTransactionReceipt(MOCK_HASH);

      expect(result).toBe(strategyReceipt);
      expect(strategy.getTransactionReceipt).toHaveBeenCalledWith(MOCK_HASH);
      expect(mockedPublicClient.getTransactionReceipt).not.toHaveBeenCalled();
    });
  });
});
