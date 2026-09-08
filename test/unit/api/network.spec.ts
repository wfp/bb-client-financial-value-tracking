import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import type { Address, PublicClient } from 'viem';

import { NetworkApi, type Network } from '@/api/network';
import { ClientService } from '@/chain/client';
import { BlockchainConfigService } from '@/chain/config';
import { ReceiptService } from '@/chain/receipt';

// NOTE: relocated from operations.service.spec.ts when the chain-query methods
// moved out of OperationService into the Network api class. Minimal adaptation
// only - the api layer is due a fuller test pass later.

describe('[unit] api/network', () => {
  let network: Network;
  let mockedPublicClient: jest.Mocked<PublicClient>;
  let mockedClientService: jest.Mocked<ClientService>;
  let mockedConfigService: jest.Mocked<BlockchainConfigService>;
  let mockedReceiptService: jest.Mocked<ReceiptService>;

  const MOCK_CONTRACT_ADDRESS: Address = '0x1111111122222222222' as Address;

  beforeEach(() => {
    jest.clearAllMocks();

    mockedPublicClient = {
      getBlock: jest.fn(),
      getTransaction: jest.fn(),
      getTransactionCount: jest.fn(),
      getLogs: jest.fn(),
      getBlockReceipts: jest.fn(),
      request: jest.fn(),
    } as unknown as jest.Mocked<PublicClient>;

    mockedClientService = {
      getPublicClient: jest.fn().mockReturnValue(mockedPublicClient),
    } as unknown as jest.Mocked<ClientService>;

    mockedConfigService = {
      getBlockReceiptsMethod: jest.fn<() => 'eth' | 'parity'>().mockReturnValue('parity'),
    } as unknown as jest.Mocked<BlockchainConfigService>;

    mockedReceiptService = {
      getReceiptFromChain: jest.fn<any>(),
    } as unknown as jest.Mocked<ReceiptService>;

    network = new NetworkApi({ clientService: mockedClientService, configService: mockedConfigService, receiptService: mockedReceiptService });
  });

  describe('getLatestBlock', () => {
    const mockBlock = { number: 12345n, hash: '0xabc', timestamp: 1700000000n } as any;

    it('gets the latest block', async () => {
      mockedPublicClient.getBlock.mockResolvedValue(mockBlock);
      const result = await network.getLatestBlock();
      expect(result).toStrictEqual(mockBlock);
      expect(mockedPublicClient.getBlock).toHaveBeenCalledWith({ blockTag: 'latest' });
    });

    it('retries on error', async () => {
      mockedPublicClient.getBlock.mockRejectedValueOnce(new Error('PANIC')).mockResolvedValue(mockBlock);
      const result = await network.getLatestBlock({ interval: 10, retries: 5 });
      expect(result).toStrictEqual(mockBlock);
      expect(mockedPublicClient.getBlock).toHaveBeenCalledTimes(2);
    });

    it('rethrows when max retries reached', async () => {
      mockedPublicClient.getBlock.mockRejectedValue(new Error('PANIC'));
      await expect(network.getLatestBlock({ interval: 10, retries: 3 })).rejects.toThrow();
      expect(mockedPublicClient.getBlock).toHaveBeenCalledTimes(4);
    });
  });

  describe('getEventLogs', () => {
    const mockParams = { address: MOCK_CONTRACT_ADDRESS, event: { name: 'Transfer' }, fromBlock: 100n, toBlock: 200n } as any;
    const mockLogs = [{ logIndex: 0, transactionHash: '0x123' }, { logIndex: 1, transactionHash: '0x456' }];

    it('gets event logs', async () => {
      mockedPublicClient.getLogs.mockResolvedValue(mockLogs as any);
      const result = await network.getEventLogs(mockParams);
      expect(result).toStrictEqual(mockLogs);
      expect(mockedPublicClient.getLogs).toHaveBeenCalledWith(mockParams);
    });

    it('retries on error', async () => {
      mockedPublicClient.getLogs.mockRejectedValueOnce(new Error('PANIC')).mockResolvedValue(mockLogs as any);
      const result = await network.getEventLogs(mockParams, { interval: 10, retries: 5 });
      expect(result).toStrictEqual(mockLogs);
      expect(mockedPublicClient.getLogs).toHaveBeenCalledTimes(2);
    });

    it('rethrows when max retries reached', async () => {
      mockedPublicClient.getLogs.mockRejectedValue(new Error('PANIC'));
      await expect(network.getEventLogs(mockParams, { interval: 10, retries: 3 })).rejects.toThrow();
      expect(mockedPublicClient.getLogs).toHaveBeenCalledTimes(4);
    });
  });

  describe('getTransaction', () => {
    const MOCK_HASH = '0xabcdef1234567890' as any;
    const mockTx = { hash: MOCK_HASH, nonce: 42, from: '0xabc', blockNumber: 12345n };

    it('gets the transaction', async () => {
      mockedPublicClient.getTransaction.mockResolvedValue(mockTx as any);
      const result = await network.getTransaction(MOCK_HASH);
      expect(result).toStrictEqual(mockTx);
      expect(mockedPublicClient.getTransaction).toHaveBeenCalledWith({ hash: MOCK_HASH });
    });

    it('retries on error', async () => {
      mockedPublicClient.getTransaction.mockRejectedValueOnce(new Error('PANIC')).mockResolvedValue(mockTx as any);
      const result = await network.getTransaction(MOCK_HASH, { interval: 10, retries: 5 });
      expect(result).toStrictEqual(mockTx);
      expect(mockedPublicClient.getTransaction).toHaveBeenCalledTimes(2);
    });

    it('rethrows when max retries reached', async () => {
      mockedPublicClient.getTransaction.mockRejectedValue(new Error('PANIC'));
      await expect(network.getTransaction(MOCK_HASH, { interval: 10, retries: 3 })).rejects.toThrow();
      expect(mockedPublicClient.getTransaction).toHaveBeenCalledTimes(4);
    });
  });

  describe('getTransactionCount', () => {
    it('gets the transaction count for an address', async () => {
      mockedPublicClient.getTransactionCount.mockResolvedValue(7 as any);
      const result = await network.getTransactionCount(MOCK_CONTRACT_ADDRESS);
      expect(result).toBe(7);
      expect(mockedPublicClient.getTransactionCount).toHaveBeenCalledWith({ address: MOCK_CONTRACT_ADDRESS });
    });

    it('retries on error', async () => {
      mockedPublicClient.getTransactionCount.mockRejectedValueOnce(new Error('PANIC')).mockResolvedValue(7 as any);
      const result = await network.getTransactionCount(MOCK_CONTRACT_ADDRESS, { interval: 10, retries: 5 });
      expect(result).toBe(7);
      expect(mockedPublicClient.getTransactionCount).toHaveBeenCalledTimes(2);
    });

    it('rethrows when max retries reached', async () => {
      mockedPublicClient.getTransactionCount.mockRejectedValue(new Error('PANIC'));
      await expect(network.getTransactionCount(MOCK_CONTRACT_ADDRESS, { interval: 10, retries: 3 })).rejects.toThrow();
      expect(mockedPublicClient.getTransactionCount).toHaveBeenCalledTimes(4);
    });
  });

  describe('getTransactionReceipt', () => {
    const MOCK_HASH = '0xabcdef1234567890' as any;
    const mockReceipt = { transactionHash: MOCK_HASH, status: 'success', blockNumber: 12345n };

    it('resolves the receipt from the chain, bypassing any strategy', async () => {
      mockedReceiptService.getReceiptFromChain.mockResolvedValue(mockReceipt as any);
      const result = await network.getTransactionReceipt(MOCK_HASH);
      expect(result).toStrictEqual(mockReceipt);
      expect(mockedReceiptService.getReceiptFromChain).toHaveBeenCalledWith(MOCK_HASH, undefined);
    });

    it('passes retry options through', async () => {
      mockedReceiptService.getReceiptFromChain.mockResolvedValue(mockReceipt as any);
      await network.getTransactionReceipt(MOCK_HASH, { interval: 10, retries: 5 });
      expect(mockedReceiptService.getReceiptFromChain).toHaveBeenCalledWith(MOCK_HASH, { interval: 10, retries: 5 });
    });

    it('returns null when the receipt is not resolved', async () => {
      mockedReceiptService.getReceiptFromChain.mockResolvedValue(null);
      const result = await network.getTransactionReceipt(MOCK_HASH);
      expect(result).toBeNull();
    });
  });

  describe('getBlockReceipts', () => {
    const mockReceipts = [
      { transactionHash: '0xtx1', status: 'success' },
      { transactionHash: '0xtx2', status: 'success' },
    ];

    it('[parity] gets block receipts via the parity client', async () => {
      const stub = jest.spyOn((network as any)['receiptClient'], 'getBlockReceipts').mockResolvedValue(mockReceipts as any);
      const result = await network.getBlockReceipts(12345n);
      expect(result).toStrictEqual(mockReceipts);
      expect(stub).toHaveBeenCalledTimes(1);
    });

    it('[parity] retries on error', async () => {
      const stub = jest.spyOn((network as any)['receiptClient'], 'getBlockReceipts')
        .mockRejectedValueOnce(new Error('PANIC'))
        .mockResolvedValue(mockReceipts as any);
      const result = await network.getBlockReceipts(12345n, { interval: 10, retries: 5 });
      expect(result).toStrictEqual(mockReceipts);
      expect(stub).toHaveBeenCalledTimes(2);
    });

    it('[parity] rethrows when max retries reached', async () => {
      const err = new Error('PANIC');
      const stub = jest.spyOn((network as any)['receiptClient'], 'getBlockReceipts').mockRejectedValue(err);
      await expect(network.getBlockReceipts(12345n, { interval: 10, retries: 3 })).rejects.toThrow(err);
      expect(stub).toHaveBeenCalledTimes(4);
    });

    it('[eth] selects the default receipt client when configured', () => {
      const ethConfig = { getBlockReceiptsMethod: jest.fn<() => 'eth' | 'parity'>().mockReturnValue('eth') } as unknown as jest.Mocked<BlockchainConfigService>;
      const ethNetwork = new NetworkApi({ clientService: mockedClientService, configService: ethConfig, receiptService: mockedReceiptService });
      expect((ethNetwork as any)['receiptClient'].constructor.name).toBe('DefaultReceiptClient');
    });
  });

  describe('getPeerCount', () => {
    it('requests net_peerCount and returns a number', async () => {
      mockedPublicClient.request.mockResolvedValue('0x5' as any);
      const result = await network.getPeerCount();
      expect(result).toBe(5);
      expect(mockedPublicClient.request).toHaveBeenCalledWith({ method: 'net_peerCount' });
    });
  });
});
