import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { WalletClient, type Address, type PublicClient } from 'viem';

import { BlockchainConfigService } from '@/chain/config';

import { OperationService } from '@/chain/operation';
import { ClientService } from '@/chain/client';
import { NonceService } from '@/chain/nonce';

import { GasEstimationException } from '@/exception/gas-estimation.exception';
import { NotEnoughFundsException } from '@/exception/not-enough-funds.exception';
import { AddressBlockedException } from '@/exception/address-blocked.exception';
import { MaxRetryAttemptsReachedException } from '@/exception/max-retry-attempts-reached.exception';

describe('[unit] infra/operation.service', () => {
  let operationService: OperationService

  let mockedPublicClient: jest.Mocked<PublicClient>;
  let mockedClientService: jest.Mocked<ClientService>;
  let mockedNonceService: jest.Mocked<NonceService>;
  let mockedConfigService: jest.Mocked<BlockchainConfigService>;

  const MOCK_GAS_MULTIPLIER = 1.1 as const;

  beforeEach(() => {
    jest.clearAllMocks();

    mockedPublicClient = {
      getBlock: jest.fn(),
      getLogs: jest.fn(),
      getBlockReceipts: jest.fn(),
      readContract: jest.fn(),
    } as unknown as jest.Mocked<PublicClient>;

    mockedConfigService = {
      getBlockReceiptsMethod: jest.fn(),
      getGasEstimationMultiplier: jest.fn<() => number>().mockReturnValue(MOCK_GAS_MULTIPLIER),
      retryOnSpecificErrors: jest.fn(),
    } as unknown as jest.Mocked<BlockchainConfigService>;

    mockedClientService = {
      getWalletClient: jest.fn(),
      getPublicClient: jest.fn().mockReturnValue(mockedPublicClient),
      getArchiveClient: jest.fn(),
    } as unknown as jest.Mocked<ClientService>

    mockedNonceService = {
      isAddressBlocked: jest.fn<() => Promise<boolean>>(),
      getNextNonce: jest.fn(),
      onTransactionFailed: jest.fn(),
      deleteNonceRecord: jest.fn(),
    } as unknown as jest.Mocked<NonceService>

    operationService = new OperationService({
      clientService: mockedClientService,
      nonceService: mockedNonceService,
      configService: mockedConfigService,
    });
  });

  describe("publicClientReadContract", () => {
    let classifier: any;

    const mockResult = 'contract-result';
    const mockParams = { address: '0x1234' as any, abi: [] as any, functionName: 'balanceOf', args: ['0xabc'] } as any;
    const mockError = new Error("PANIC");

    beforeEach(() => {
      classifier = jest.spyOn((operationService as any)["errorClassifierService"], "isRetriableReadError")
    });

    it('should read contract with provided parameters', async () => {
      mockedPublicClient.readContract.mockResolvedValue(mockResult);

      const result = await operationService.publicClientReadContract(mockParams);

      expect(result).toBe(mockResult);
      expect(mockedPublicClient.readContract).toHaveBeenCalledTimes(1);
      expect(mockedPublicClient.readContract).toHaveBeenCalledWith(mockParams);
    });

    it("should retry in the case of a retriable error", async () => {
      classifier.mockReturnValue(true);

      mockedPublicClient.readContract
        .mockRejectedValueOnce(mockError)
        .mockResolvedValue(mockResult);

      const result = await operationService.publicClientReadContract(mockParams, { interval: 10, retries: 5 });
      expect(result).toStrictEqual(mockResult);
      expect(mockedPublicClient.readContract).toHaveBeenCalledTimes(2);
      expect(mockedPublicClient.readContract).toHaveBeenCalledWith(mockParams);
    });

    it("should retry until max retries in the case of a retriable error", async () => {
      classifier.mockReturnValue(true);

      mockedPublicClient.readContract.mockRejectedValue(mockError);

      const result = operationService.publicClientReadContract(mockParams, { interval: 10, retries: 3 });
      await expect(result).rejects.toThrow(mockError);
      expect(mockedPublicClient.readContract).toHaveBeenCalledTimes(4);
      expect(mockedPublicClient.readContract).toHaveBeenCalledWith(mockParams);
    });

    it("should not retry in the case of a unretriable error", async () => {
      jest.useFakeTimers();

      classifier.mockReturnValue(false);

      mockedPublicClient.readContract.mockImplementation(async () => {
        jest.clearAllTimers();
        throw mockError;
      });

      const result = operationService.publicClientReadContract(mockParams, { interval: 100, retries: 1 });
      await expect(result).rejects.toThrow(mockError);
      expect(mockedPublicClient.readContract).toHaveBeenCalledTimes(1); // no retries
      expect(mockedPublicClient.readContract).toHaveBeenCalledWith(mockParams);

      jest.useRealTimers();
    });
  });

  describe("archiveClientReadContract", () => {
    let mockedArchiveClient: jest.Mocked<PublicClient>;
    let classifier: any;

    const mockResult = 'contract-result';
    const mockParams = { address: '0x1234' as any, abi: [] as any, functionName: 'balanceOf', args: ['0xabc'] } as any;
    const mockError = new Error("PANIC");

    beforeEach(() => {
      classifier = jest.spyOn((operationService as any)["errorClassifierService"], "isRetriableReadError");
      mockedArchiveClient = {
        readContract: jest.fn(),
      } as unknown as jest.Mocked<PublicClient>;
      mockedClientService.getArchiveClient.mockReturnValue(mockedArchiveClient);
    });

    it('should read contract with provided parameters', async () => {
      mockedArchiveClient.readContract.mockResolvedValue(mockResult);

      const result = await operationService.archiveClientReadContract(mockParams);

      expect(result).toBe(mockResult);
      expect(mockedArchiveClient.readContract).toHaveBeenCalledTimes(1);
      expect(mockedArchiveClient.readContract).toHaveBeenCalledWith(mockParams);
    });

    it("should retry in the case of a retriable error", async () => {
      classifier.mockReturnValue(true);

      mockedArchiveClient.readContract
        .mockRejectedValueOnce(mockError)
        .mockResolvedValue(mockResult);

      const result = await operationService.archiveClientReadContract(mockParams, { interval: 10, retries: 5 });
      expect(result).toStrictEqual(mockResult);
      expect(mockedArchiveClient.readContract).toHaveBeenCalledTimes(2);
      expect(mockedArchiveClient.readContract).toHaveBeenCalledWith(mockParams);
    });

    it("should retry until max retries in the case of a retriable error", async () => {
      classifier.mockReturnValue(true);

      mockedArchiveClient.readContract.mockRejectedValue(mockError);

      const result = operationService.archiveClientReadContract(mockParams, { interval: 10, retries: 3 });
      await expect(result).rejects.toThrow(mockError);
      expect(mockedArchiveClient.readContract).toHaveBeenCalledTimes(4);
      expect(mockedArchiveClient.readContract).toHaveBeenCalledWith(mockParams);
    });

    it("should not retry in the case of a unretriable error", async () => {
      jest.useFakeTimers();

      classifier.mockReturnValue(false);

      mockedArchiveClient.readContract.mockImplementation(async () => {
        jest.clearAllTimers();
        throw mockError;
      });

      const result = operationService.archiveClientReadContract(mockParams, { interval: 100, retries: 1 });
      await expect(result).rejects.toThrow(mockError);
      expect(mockedArchiveClient.readContract).toHaveBeenCalledTimes(1); // no retries
      expect(mockedArchiveClient.readContract).toHaveBeenCalledWith(mockParams);

      jest.useRealTimers();
    });
  });

  describe("estimateGasForContractCall", () => {
    const mockAddress: Address = '0x1234567890123456789012345678901234567890';
    const mockContractAddress: Address = '0x0000000000000000000000000000000000000001';
    const testAbi = [{ type: 'function', name: 'transfer', inputs: [], outputs: [] }] as const;

    it("should return gas esimate with 10% buffer on success", async () => {
      const estimateStub = jest.spyOn(operationService, 'estimateContractGasWithBuffer' as any)
        .mockResolvedValue(BigInt(110000));

      const contractParams = {
        address: mockContractAddress,
        abi: testAbi,
        functionName: 'transfer' as const,
        args: [],
      } as any;

      const result = await operationService.estimateGasForContractCall(contractParams, mockAddress);

      expect(result).toBe(BigInt(110000));
      expect(estimateStub).toHaveBeenCalledTimes(1);
    });

    it('should throw GasEstimationException when estimation fails and trace_call fails', async () => {
      jest.spyOn(operationService, 'estimateContractGasWithBuffer' as any).mockRejectedValue(
        new Error('Estimation failed')
      );
      jest.spyOn(operationService, 'fetchReasonFromTraceCall' as any).mockRejectedValue(
        new Error('trace_call failed')
      );

      const contractParams = {
        address: mockContractAddress, abi: testAbi,
        functionName: 'transfer' as const, args: [],
      } as any;

      const result = operationService.estimateGasForContractCall(contractParams, mockAddress);
      await expect(result).rejects.toThrow(GasEstimationException);
    });

    it('should throw NotEnoughFundsException when trace_call returns ERROR_NOT_ENOUGH_FUNDS', async () => {
      jest.spyOn(operationService, 'estimateContractGasWithBuffer' as any).mockRejectedValue(
        new Error('Estimation failed')
      );
      jest.spyOn(operationService, 'fetchReasonFromTraceCall' as any).mockResolvedValue(
        'ERROR_NOT_ENOUGH_FUNDS: insufficient balance'
      );

      const contractParams = {
        address: mockContractAddress, abi: testAbi,
        functionName: 'transfer' as const, args: [],
      } as any;

      const result = operationService.estimateGasForContractCall(contractParams, mockAddress);
      await expect(result).rejects.toThrow(NotEnoughFundsException);
    });

    it('should throw GasEstimationException with reason when trace_call returns non-funds error', async () => {
      jest.spyOn(operationService, 'estimateContractGasWithBuffer' as any).mockRejectedValue(
        new Error('Estimation failed')
      );
      jest.spyOn(operationService, 'fetchReasonFromTraceCall' as any).mockResolvedValue(
        'Some other error'
      );

      const contractParams = {
        address: mockContractAddress, abi: testAbi,
        functionName: 'transfer' as const, args: [],
      } as any;

      try {
        await operationService.estimateGasForContractCall(contractParams, mockAddress);
        fail("Expected function to throw");
      } catch (error: any) {
        expect(error).toBeInstanceOf(GasEstimationException);
        expect(error).not.toBeInstanceOf(NotEnoughFundsException);
        expect(error.message).toContain('Some other error');
      }
    });

    it('should throw GasEstimationException with empty reason when trace_call returns null', async () => {
      jest.spyOn(operationService, 'estimateContractGasWithBuffer' as any).mockRejectedValue(
        new Error('Estimation failed')
      );
      jest.spyOn(operationService, 'fetchReasonFromTraceCall' as any).mockResolvedValue(null);

      const contractParams = {
        address: mockContractAddress,
        abi: testAbi,
        functionName: 'transfer' as const,
        args: [],
      } as any;

      const result = operationService.estimateGasForContractCall(contractParams, mockAddress);
      await expect(result).rejects.toThrow(GasEstimationException);
    });
  });

  describe("walletClientWriteContract", () => {
    const mockContractParams = {
      address: '0xcontract' as any,
      abi: [] as any,
      functionName: 'transfer',
      args: ['0xrecipient', 100] as any,
    };
    const mockAddress = '0x1234567890123456789012345678901234567890' as Address;
    const testPrivateKey = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80';

    let mockedWalletClient: jest.Mocked<WalletClient>;
    let classifier: any;

    const mockError = new Error("PANIC");

    beforeEach(() => {
      classifier = jest.spyOn((operationService as any)["errorClassifierService"], "isRetriableWriteError");
      mockedWalletClient = {
        account: { address: mockAddress },
        writeContract: jest.fn(),
      } as unknown as jest.Mocked<WalletClient>;
      mockedClientService.getWalletClient.mockReturnValue(mockedWalletClient as any);
      jest.spyOn(operationService, "estimateGasForContractCall").mockResolvedValue(1000n);
    });

    it('should write contract with provided parameters', async () => {
      mockedNonceService.isAddressBlocked.mockResolvedValue(false);
      mockedWalletClient.writeContract.mockResolvedValue(mockAddress);

      const result = await operationService.walletClientWriteContract(testPrivateKey, mockContractParams);

      expect(result).toBe(mockAddress);
      expect(mockedWalletClient.writeContract).toHaveBeenCalledTimes(1);
    });

    it("should retry in the case of a retriable error without incrementing nonce", async () => {
      classifier.mockReturnValue({ isRetriable: true, shouldIncrementNonce: false });

      mockedNonceService.isAddressBlocked.mockResolvedValue(false);
      mockedNonceService.getNextNonce
        .mockResolvedValueOnce(12345)
        .mockResolvedValueOnce(12346);
      mockedWalletClient.writeContract
        .mockRejectedValueOnce(mockError)
        .mockResolvedValue(mockAddress);

      const result = await operationService.walletClientWriteContract(testPrivateKey, mockContractParams, { interval: 10, retries: 5 });

      expect(result).toBe(mockAddress);
      expect(mockedWalletClient.writeContract).toHaveBeenCalledTimes(2);
      const first = mockedWalletClient.writeContract.mock.calls[0][0];
      const second = mockedWalletClient.writeContract.mock.calls[1][0];
      expect(first.nonce).toBe(12345)
      expect(second.nonce).toBe(12345)
    });

    it("should retry until max retries in the case of a retriable error", async () => {
      classifier.mockReturnValue({ isRetriable: true, shouldIncrementNonce: false });
      mockedNonceService.isAddressBlocked.mockResolvedValue(false);
      mockedWalletClient.writeContract.mockRejectedValue(mockError);

      const result = operationService.walletClientWriteContract(testPrivateKey, mockContractParams, { interval: 10, retries: 3 });
      await expect(result).rejects.toThrow(mockError);
      expect(mockedWalletClient.writeContract).toHaveBeenCalledTimes(4);
    });

    it("should not retry in the case of a unretriable error", async () => {
      jest.useFakeTimers();

      classifier.mockReturnValue({ isRetriable: false, shouldIncrementNonce: false });

      mockedWalletClient.writeContract.mockImplementation(async () => {
        jest.clearAllTimers();
        throw mockError;
      });

      const result = operationService.walletClientWriteContract(testPrivateKey, mockContractParams, { interval: 10, retries: 1 });
      await expect(result).rejects.toThrow(mockError);
      expect(mockedWalletClient.writeContract).toHaveBeenCalledTimes(1); // no retries

      jest.useRealTimers();
    });

    it('should throw error immediately if address is blocked', async () => {
      mockedNonceService.isAddressBlocked.mockResolvedValue(true);
      mockedWalletClient.writeContract.mockResolvedValue(mockAddress);

      const result = operationService.walletClientWriteContract(testPrivateKey, mockContractParams);

      await expect(result).rejects.toThrow(AddressBlockedException);
      expect(mockedWalletClient.writeContract).not.toHaveBeenCalled();
    });

    it('should retry and increment the nonce as determined by error classifier', async () => {
      classifier.mockReturnValue({ isRetriable: true, shouldIncrementNonce: true });

      mockedNonceService.isAddressBlocked.mockResolvedValue(false);
      mockedNonceService.getNextNonce
        .mockResolvedValueOnce(12345)
        .mockResolvedValueOnce(12346);
      mockedWalletClient.writeContract
        .mockRejectedValueOnce(mockError)
        .mockResolvedValue(mockAddress);

      const result = await operationService.walletClientWriteContract(testPrivateKey, mockContractParams, { interval: 10, retries: 1 });

      expect(result).toBe(mockAddress);
      const first = mockedWalletClient.writeContract.mock.calls[0][0];
      const second = mockedWalletClient.writeContract.mock.calls[1][0];
      expect(first.nonce).toBe(12345)
      expect(second.nonce).toBe(12346)
    });

    it('should not retry but should still increment nonce as determined by error classifier', async () => {
      jest.useFakeTimers();
      classifier.mockReturnValue({ isRetriable: false, shouldIncrementNonce: true });

      mockedNonceService.isAddressBlocked.mockResolvedValue(false);
      const nonceStub = mockedNonceService.getNextNonce
        .mockResolvedValueOnce(12345)
        .mockResolvedValueOnce(12346);

      mockedWalletClient.writeContract.mockImplementation(async () => {
        jest.clearAllTimers();
        throw mockError;
      });

      const result = operationService.walletClientWriteContract(testPrivateKey, mockContractParams, { interval: 10, retries: 1 });
      await expect(result).rejects.toThrow(mockError);
      expect(mockedWalletClient.writeContract).toHaveBeenCalledTimes(1); // no retries
      expect(nonceStub).toHaveBeenCalledTimes(2);

      jest.useRealTimers();
    });

    it('should not retry and not increment nonce', async () => {
      jest.useFakeTimers();
      classifier.mockReturnValue({ isRetriable: false, shouldIncrementNonce: false });

      mockedNonceService.isAddressBlocked.mockResolvedValue(false);
      const nonceStub = mockedNonceService.getNextNonce
        .mockResolvedValueOnce(12345)
        .mockResolvedValueOnce(12346);

      mockedWalletClient.writeContract.mockImplementation(async () => {
        jest.clearAllTimers();
        throw mockError;
      });

      const result = operationService.walletClientWriteContract(testPrivateKey, mockContractParams, { interval: 10, retries: 1 });
      await expect(result).rejects.toThrow(mockError);
      expect(mockedWalletClient.writeContract).toHaveBeenCalledTimes(1); // no retries
      expect(nonceStub).toHaveBeenCalledTimes(1);

      jest.useRealTimers();
    });

    it('should re-throw error after calling deleteDBNonceRecord', async () => {
      jest.useFakeTimers();
      classifier.mockReturnValue({ isRetriable: false, shouldIncrementNonce: false });
      const maxRetryError = new MaxRetryAttemptsReachedException('nonce generation', 100);

      mockedNonceService.isAddressBlocked.mockResolvedValue(false);
      mockedConfigService.retryOnSpecificErrors.mockReturnValue(true)
      mockedNonceService.getNextNonce.mockResolvedValue(1315806);
      mockedNonceService.deleteNonceRecord.mockResolvedValue(undefined);
      mockedWalletClient.writeContract.mockImplementation(async () => {
        jest.clearAllTimers();
        throw maxRetryError;
      });

      let errorThrown = false;
      try {
        await operationService.walletClientWriteContract(testPrivateKey, mockContractParams, { interval: 10, retries: 1 });
      } catch (error: any) {
        errorThrown = true;
        expect(error).toBeInstanceOf(MaxRetryAttemptsReachedException);
        expect(error.message).toContain('Max retry attempts (100) reached');
      }

      expect(errorThrown).toBe(true);
      jest.useRealTimers();
    });

    it('should re-throw error after calling onTransactionFailed', async () => {
      jest.useFakeTimers();
      classifier.mockReturnValue({ isRetriable: false, shouldIncrementNonce: false });
      const blockchainError = new Error('Transaction underpriced');

      mockedNonceService.isAddressBlocked.mockResolvedValue(false);
      mockedConfigService.retryOnSpecificErrors.mockReturnValue(true)
      mockedNonceService.getNextNonce.mockResolvedValue(1315806)
      mockedNonceService.onTransactionFailed.mockResolvedValue(undefined);
      mockedWalletClient.writeContract.mockImplementation(async () => {
        jest.clearAllTimers();
        throw blockchainError;
      });

      let errorThrown = false;
      try {
        await operationService.walletClientWriteContract(testPrivateKey, mockContractParams, { interval: 10, retries: 1 });
      } catch (error: any) {
        errorThrown = true;
        expect(error.message).toContain("Transaction underpriced");
      }

      expect(errorThrown).toBe(true);
      jest.useRealTimers();
    });

    it('should not trigger nonce cleanup when gas estimation fails before retry loop', async () => {
      classifier.mockReturnValue({ isRetriable: true, shouldIncrementNonce: false });
      const gasError = new GasEstimationException('Gas estimation failed: out of gas');

      jest.spyOn(operationService, "estimateGasForContractCall").mockRejectedValue(gasError);

      mockedNonceService.isAddressBlocked.mockResolvedValue(false);

      const deleteStub = mockedNonceService.deleteNonceRecord.mockResolvedValue(undefined);
      const onFailedStub = mockedNonceService.onTransactionFailed.mockResolvedValue(undefined);


      const result = operationService.walletClientWriteContract(testPrivateKey, mockContractParams, { interval: 10, retries: 1 });
      await expect(result).rejects.toThrow(GasEstimationException);

      expect(deleteStub).not.toHaveBeenCalled();
      expect(onFailedStub).not.toHaveBeenCalled();
      expect(mockedWalletClient.writeContract).not.toHaveBeenCalled();
    });

    it('should trigger nonce deletion when MaxRetryAttemptsReachedException is thrown', async () => {
      classifier.mockReturnValue({ isRetriable: true, shouldIncrementNonce: false });
      const maxRetryError = new MaxRetryAttemptsReachedException('nonce generation', 100);
      const mixedCaseAddress = '0xAbCd1234567890123456789012345678901234Ef' as Address;

      mockedWalletClient.account = { address: mixedCaseAddress } as any;
      mockedNonceService.isAddressBlocked.mockResolvedValue(false);
      mockedNonceService.getNextNonce.mockRejectedValue(maxRetryError);

      const deleteStub = mockedNonceService.deleteNonceRecord.mockResolvedValue(undefined);
      const onFailedStub = mockedNonceService.onTransactionFailed.mockResolvedValue(undefined);

      const result = operationService.walletClientWriteContract(testPrivateKey, mockContractParams, { interval: 10, retries: 1 });
      await expect(result).rejects.toThrow(MaxRetryAttemptsReachedException);

      expect(deleteStub).toHaveBeenCalledTimes(1);
      expect(deleteStub).toHaveBeenCalledWith(mixedCaseAddress);
      expect(onFailedStub).not.toHaveBeenCalled();
      expect(mockedWalletClient.writeContract).not.toHaveBeenCalled();
    });

    it('should trigger onFailure notification any other exception is thrown', async () => {
      classifier.mockReturnValue({ isRetriable: true, shouldIncrementNonce: false });
      const blockchainError = new Error('VM execution error: revert');

      mockedNonceService.isAddressBlocked.mockResolvedValue(false);
      mockedWalletClient.writeContract.mockRejectedValue(blockchainError);

      const deleteStub = mockedNonceService.deleteNonceRecord.mockResolvedValue(undefined);
      const onFailedStub = mockedNonceService.onTransactionFailed.mockResolvedValue(undefined);

      const result = operationService.walletClientWriteContract(testPrivateKey, mockContractParams, { interval: 10, retries: 3 });
      await expect(result).rejects.toThrow(blockchainError);
      expect(mockedWalletClient.writeContract).toHaveBeenCalledTimes(4);

      expect(onFailedStub).toHaveBeenCalledTimes(1);
      expect(onFailedStub).toHaveBeenCalledWith(mockAddress, blockchainError.message);
      expect(deleteStub).not.toHaveBeenCalled();
    });
  });
});
