import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import type { Address, Hash, Hex, TransactionReceipt } from 'viem';

import { ValueOperations } from '@/operations/value-operations';
import { TokenService, WalletService } from "@/contracts";
import { ConfigService, ReceiptService } from '@/chain';
import { PredefinedCurrency } from '@/types';
import { BigNumber } from '@/utils/big-number';
import { ArrayLengthMismatchException } from '@/exception/array-length-mismatch.exception';
import { TransactionFailedException } from '@/exception/transaction-failed.exception';

describe('[unit] operations/value-operations', () => {
  let valueOps: ValueOperations;
  let mockedTokenService: jest.Mocked<TokenService>;
  let mockedWalletService: jest.Mocked<WalletService>;
  let mockedReceiptService: jest.Mocked<ReceiptService>;
  let mockedConfigService: jest.Mocked<ConfigService>;

  const MOCK_ORG = '0x1111111111111111111111111111111111111111' as Address;
  const MOCK_SECRET = '0xdeadbeef' as Hex;
  const MOCK_TOKEN = '0x2222222222222222222222222222222222222222' as Address;
  const MOCK_WALLET = '0x3333333333333333333333333333333333333333' as Address;
  const MOCK_RECEIVER = '0x4444444444444444444444444444444444444444' as Address;
  const MOCK_HASH = '0xabc' as Hash;
  const MOCK_CALLDATA = '0xcalldata' as Hex;
  const MOCK_CURRENCY: PredefinedCurrency = { name: 'JOD', fractionDigits: 3 };

  const successReceipt = { status: 'success', logs: [] } as unknown as TransactionReceipt;
  const revertedReceipt = { status: 'reverted', logs: [] } as unknown as TransactionReceipt;

  beforeEach(() => {
    jest.clearAllMocks();

    mockedTokenService = {
      load: jest.fn<any>().mockResolvedValue(MOCK_HASH),
      unload: jest.fn<any>().mockResolvedValue(MOCK_HASH),
      swap: jest.fn<any>().mockResolvedValue(MOCK_HASH),
      adjust: jest.fn<any>().mockResolvedValue(MOCK_HASH),
      buildTransferCalldata: jest.fn<any>().mockReturnValue(MOCK_CALLDATA),
      parseTransferEventForTxId: jest.fn<any>().mockReturnValue(42n),
    } as unknown as jest.Mocked<TokenService>;

    mockedWalletService = {
      executeTransaction: jest.fn<any>().mockResolvedValue(MOCK_HASH),
    } as unknown as jest.Mocked<WalletService>;

    mockedReceiptService = {
      getTransactionReceipt: jest.fn<any>().mockResolvedValue(successReceipt),
    } as unknown as jest.Mocked<ReceiptService>;

    mockedConfigService = {
      getCurrency: jest.fn<() => PredefinedCurrency>().mockReturnValue(MOCK_CURRENCY),
      getDeployerAuthorizedSecret: jest.fn<() => Hex>().mockReturnValue(MOCK_SECRET),
      getOrganizationContractAddress: jest.fn<() => Address>().mockReturnValue(MOCK_ORG),
    } as unknown as jest.Mocked<ConfigService>;

    valueOps = new ValueOperations({ configService: mockedConfigService, tokenService: mockedTokenService, walletService: mockedWalletService, receiptService: mockedReceiptService });
  });

  describe('load', () => {
    it('converts amounts, resolves key/org from config, mints, returns receipt', async () => {
      const result = await valueOps.load({
        token: MOCK_TOKEN,
        wallets: [MOCK_WALLET],
        amounts: [new BigNumber('1.5')],
      });

      expect(mockedTokenService.load).toHaveBeenCalledWith({
        privateKey: MOCK_SECRET,
        organization: MOCK_ORG,
        token: MOCK_TOKEN,
        wallets: [MOCK_WALLET],
        amounts: [1500n], // 1.5 * 10^3
      });
      expect(result).toEqual({ hash: MOCK_HASH, receipt: successReceipt });
    });

    it('throws when wallets and amounts length mismatch', async () => {
      await expect(valueOps.load({
        token: MOCK_TOKEN,
        wallets: [MOCK_WALLET],
        amounts: [new BigNumber('1'), new BigNumber('2')],
      })).rejects.toThrow(ArrayLengthMismatchException);
      expect(mockedTokenService.load).not.toHaveBeenCalled();
    });

    it('throws when no receipt is returned', async () => {
      mockedReceiptService.getTransactionReceipt.mockResolvedValue(null as any);
      await expect(valueOps.load({ token: MOCK_TOKEN, wallets: [MOCK_WALLET], amounts: [new BigNumber('1')] }))
        .rejects.toThrow(TransactionFailedException);
    });

    it('throws when receipt status is not success', async () => {
      mockedReceiptService.getTransactionReceipt.mockResolvedValue(revertedReceipt);
      await expect(valueOps.load({ token: MOCK_TOKEN, wallets: [MOCK_WALLET], amounts: [new BigNumber('1')] }))
        .rejects.toThrow(TransactionFailedException);
    });
  });

  describe('unload', () => {
    it('converts amounts, burns, returns receipt', async () => {
      const result = await valueOps.unload({
        wallet: MOCK_WALLET,
        tokens: [MOCK_TOKEN],
        amounts: [new BigNumber('2.5')],
      });

      expect(mockedTokenService.unload).toHaveBeenCalledWith({
        privateKey: MOCK_SECRET,
        organization: MOCK_ORG,
        wallet: MOCK_WALLET,
        tokens: [MOCK_TOKEN],
        amounts: [2500n],
      });
      expect(result).toEqual({ hash: MOCK_HASH, receipt: successReceipt });
    });

    it('throws when tokens and amounts length mismatch', async () => {
      await expect(valueOps.unload({
        wallet: MOCK_WALLET,
        tokens: [MOCK_TOKEN, MOCK_TOKEN],
        amounts: [new BigNumber('1')],
      })).rejects.toThrow(ArrayLengthMismatchException);
      expect(mockedTokenService.unload).not.toHaveBeenCalled();
    });

    it('throws on reverted receipt', async () => {
      mockedReceiptService.getTransactionReceipt.mockResolvedValue(revertedReceipt);
      await expect(valueOps.unload({ wallet: MOCK_WALLET, tokens: [MOCK_TOKEN], amounts: [new BigNumber('1')] }))
        .rejects.toThrow(TransactionFailedException);
    });
  });

  describe('spend', () => {
    it('builds calldata, routes through proxy, parses txid, returns SpendResult', async () => {
      const result = await valueOps.spend({
        privateKey: '0xuserkey' as Hex,
        sendWallet: MOCK_WALLET,
        receiveWallet: MOCK_RECEIVER,
        tokens: [MOCK_TOKEN],
        amounts: [new BigNumber('3')],
      });

      expect(mockedTokenService.buildTransferCalldata).toHaveBeenCalledWith({
        receiver: MOCK_RECEIVER,
        tokens: [MOCK_TOKEN],
        amounts: [3000n],
      });
      expect(mockedWalletService.executeTransaction).toHaveBeenCalledWith({
        privateKey: '0xuserkey',
        organization: MOCK_ORG,
        wallet: MOCK_WALLET,
        data: MOCK_CALLDATA,
      });
      expect(result).toEqual({ hash: MOCK_HASH, receipt: successReceipt, onChainTxId: 42n });
    });

    it('throws when tokens and amounts length mismatch', async () => {
      await expect(valueOps.spend({
        privateKey: '0xuserkey' as Hex,
        sendWallet: MOCK_WALLET,
        receiveWallet: MOCK_RECEIVER,
        tokens: [MOCK_TOKEN],
        amounts: [new BigNumber('1'), new BigNumber('2')],
      })).rejects.toThrow(ArrayLengthMismatchException);
      expect(mockedWalletService.executeTransaction).not.toHaveBeenCalled();
    });

    it('throws on reverted receipt and does not parse txid', async () => {
      mockedReceiptService.getTransactionReceipt.mockResolvedValue(revertedReceipt);
      await expect(valueOps.spend({
        privateKey: '0xuserkey' as Hex,
        sendWallet: MOCK_WALLET,
        receiveWallet: MOCK_RECEIVER,
        tokens: [MOCK_TOKEN],
        amounts: [new BigNumber('1')],
      })).rejects.toThrow(TransactionFailedException);
      expect(mockedTokenService.parseTransferEventForTxId).not.toHaveBeenCalled();
    });
  });

  describe('adjust', () => {
    it('passes signed amounts through conversion and adjusts', async () => {
      const result = await valueOps.adjust({
        transactionId: 7n,
        from: MOCK_WALLET,
        to: MOCK_RECEIVER,
        tokens: [MOCK_TOKEN],
        amounts: [new BigNumber('-1.25')],
      });

      expect(mockedTokenService.adjust).toHaveBeenCalledWith({
        privateKey: MOCK_SECRET,
        organization: MOCK_ORG,
        transactionId: 7n,
        from: MOCK_WALLET,
        to: MOCK_RECEIVER,
        tokens: [MOCK_TOKEN],
        amounts: [-1250n], // sign preserved through conversion
      });
      expect(result).toEqual({ hash: MOCK_HASH, receipt: successReceipt });
    });

    it('throws when tokens and amounts length mismatch', async () => {
      await expect(valueOps.adjust({
        transactionId: 7n,
        from: MOCK_WALLET,
        to: MOCK_RECEIVER,
        tokens: [MOCK_TOKEN, MOCK_TOKEN],
        amounts: [new BigNumber('1')],
      })).rejects.toThrow(ArrayLengthMismatchException);
      expect(mockedTokenService.adjust).not.toHaveBeenCalled();
    });

    it('throws on reverted receipt', async () => {
      mockedReceiptService.getTransactionReceipt.mockResolvedValue(revertedReceipt);
      await expect(valueOps.adjust({
        transactionId: 7n, from: MOCK_WALLET, to: MOCK_RECEIVER, tokens: [MOCK_TOKEN], amounts: [new BigNumber('1')],
      })).rejects.toThrow(TransactionFailedException);
    });
  });

  describe('swap', () => {
    it('converts both amounts and swaps', async () => {
      const result = await valueOps.swap({
        wallet: MOCK_WALLET,
        tokenFrom: MOCK_TOKEN,
        tokenTo: MOCK_RECEIVER,
        amountFrom: new BigNumber('10'),
        amountTo: new BigNumber('8'),
      });

      expect(mockedTokenService.swap).toHaveBeenCalledWith({
        privateKey: MOCK_SECRET,
        organization: MOCK_ORG,
        wallet: MOCK_WALLET,
        tokenFrom: MOCK_TOKEN,
        tokenTo: MOCK_RECEIVER,
        amountFrom: 10000n,
        amountTo: 8000n,
      });
      expect(result).toEqual({ hash: MOCK_HASH, receipt: successReceipt });
    });

    it('throws on reverted receipt', async () => {
      mockedReceiptService.getTransactionReceipt.mockResolvedValue(revertedReceipt);
      await expect(valueOps.swap({
        wallet: MOCK_WALLET, tokenFrom: MOCK_TOKEN, tokenTo: MOCK_RECEIVER,
        amountFrom: new BigNumber('1'), amountTo: new BigNumber('1'),
      })).rejects.toThrow(TransactionFailedException);
    });
  });
});
