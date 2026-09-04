import type { Address, Hex } from "viem";

import { TokenService, WalletService } from "@/contracts";
import { ConfigService, ReceiptService } from "@/chain";
import { BlockchainUnitConverter } from "@/utils/unit-converter";
import { Logger } from "@/logger";
import { ArrayLengthMismatchException } from "@/exception/array-length-mismatch.exception";
import { TransactionFailedException } from "@/exception/transaction-failed.exception";
import { BigNumber } from "@/utils/big-number";
import type { OperationResult, SpendResult } from "@/types";

export interface LoadParams {
  token: Address;
  wallets: Address[];
  amounts: BigNumber[];
}
export interface UnloadParams {
  wallet: Address;
  tokens: Address[];
  amounts: BigNumber[];
}
export interface SpendParams {
  privateKey: Hex;
  sendWallet: Address;
  receiveWallet: Address;
  tokens: Address[];
  amounts: BigNumber[];
}
export interface AdjustParams {
  transactionId: bigint;
  from: Address;
  to: Address;
  tokens: Address[];
  amounts: BigNumber[];
}
export interface SwapParams {
  wallet: Address;
  tokenFrom: Address;
  tokenTo: Address;
  amountFrom: BigNumber;
  amountTo: BigNumber;
}

export interface ValueOperationsConfig {
  configService: ConfigService;
  tokenService: TokenService;
  walletService: WalletService;
  receiptService: ReceiptService;
  logger?: Logger;
}

export class ValueOperations {
  private readonly converter: BlockchainUnitConverter;
  private readonly configService: ConfigService;
  private readonly tokenService: TokenService;
  private readonly walletService: WalletService;
  private readonly receiptService: ReceiptService;
  private readonly logger?: Logger;

  constructor(config: ValueOperationsConfig) {
    this.configService = config.configService;
    this.tokenService = config.tokenService;
    this.walletService = config.walletService;
    this.receiptService = config.receiptService;
    this.logger = config.logger;
    this.converter = new BlockchainUnitConverter(this.configService.getCurrency());
  }

  // Resolves token, converts amounts, mints, waits for receipt
  async load(params: LoadParams): Promise<OperationResult> {
    this.logger?.debug?.("ops.value.load::called", { token: params.token, walletsCount: params.wallets.length });
    const startTime = Date.now();
    if (params.wallets.length !== params.amounts.length) throw new ArrayLengthMismatchException('wallets', 'amounts');

    const privateKey = this.configService.getDeployerAuthorizedSecret();
    const organization = this.configService.getOrganizationContractAddress();
    const amounts = params.amounts.map(a => this.converter.toBigInt(a));

    const hash = await this.tokenService.load({
      privateKey,
      organization,
      token: params.token,
      wallets: params.wallets,
      amounts
    });

    const receipt = await this.receiptService.getTransactionReceipt(hash);
    if (!receipt) throw new TransactionFailedException("load", hash, "no receipt");
    if (receipt.status !== "success") throw new TransactionFailedException("load", hash, receipt.status);

    this.logger?.debug?.("ops.value.load::completed", { token: params.token, walletsCount: params.wallets.length, hash, duration: Date.now() - startTime })
    return { hash, receipt };
  }

  // Selects tokens from wallet using TokensForTransfer, burns, waits for receipt
  async unload(params: UnloadParams): Promise<OperationResult> {
    this.logger?.debug?.("ops.value.unload::called", { wallet: params.wallet, amountCount: params.amounts.length });
    const startTime = Date.now();

    if (params.amounts.length !== params.tokens.length) throw new ArrayLengthMismatchException('amounts', 'tokens');

    const privateKey = this.configService.getDeployerAuthorizedSecret();
    const organization = this.configService.getOrganizationContractAddress();
    const amounts = params.amounts.map(a => this.converter.toBigInt(a));

    const hash = await this.tokenService.unload({
      privateKey,
      organization,
      wallet: params.wallet,
      tokens: params.tokens,
      amounts,
    });

    const receipt = await this.receiptService.getTransactionReceipt(hash);
    if (!receipt) throw new TransactionFailedException("unload", hash, "no receipt");
    if (receipt.status !== "success") throw new TransactionFailedException("unload", hash, receipt.status);

    this.logger?.debug?.("ops.value.unload::completed", { wallet: params.wallet,amountCount: params.amounts.length, hash, duration: Date.now() - startTime })
    return { hash, receipt };
  }

  // Builds transfer calldata, executes through proxy wallet, waits for receipt
  async spend(params: SpendParams): Promise<SpendResult> {
    this.logger?.debug?.("ops.value.spend::called", { sendWallet: params.sendWallet, receiveWallet: params.receiveWallet, tokensCount: params.tokens.length });
    const startTime = Date.now();

    if (params.amounts.length !== params.tokens.length) throw new ArrayLengthMismatchException('amounts', 'tokens');

    const organization = this.configService.getOrganizationContractAddress();
    const amounts = params.amounts.map(a => this.converter.toBigInt(a));

    const calldata = this.tokenService.buildTransferCalldata({
      receiver: params.receiveWallet,
      tokens: params.tokens,
      amounts,
    });

    const hash = await this.walletService.executeTransaction({
      privateKey: params.privateKey,
      organization,
      wallet: params.sendWallet,
      data: calldata
    });

    const receipt = await this.receiptService.getTransactionReceipt(hash);
    if (!receipt) throw new TransactionFailedException("spend", hash, "no receipt");
    if (receipt.status !== "success") throw new TransactionFailedException("spend", hash, receipt.status);

    const onChainTxId = this.tokenService.parseTransferEventForTxId(receipt.logs);

    this.logger?.debug?.("ops.value.spend::completed", { sendWallet: params.sendWallet, receiveWallet: params.receiveWallet, hash, duration: Date.now() - startTime });
    return { hash, receipt, onChainTxId }
  }

  // Amount conversion, validates txid exists on-chain, adjusts, waits for receipt
  async adjust(params: AdjustParams): Promise<OperationResult> {
    this.logger?.debug?.("ops.value.adjust::called", { txid: params.transactionId, from: params.from, to: params.to, amountCount: params.amounts.length });
    const startTime = Date.now();

    if (params.amounts.length !== params.tokens.length) throw new ArrayLengthMismatchException('amounts', 'tokens');

    const privateKey = this.configService.getDeployerAuthorizedSecret();
    const organization = this.configService.getOrganizationContractAddress();
    const amounts = params.amounts.map(a => this.converter.toBigInt(a));

    const hash = await this.tokenService.adjust({
      privateKey,
      organization,
      transactionId: params.transactionId,
      from: params.from,
      to: params.to,
      tokens: params.tokens,
      amounts
    });

    const receipt = await this.receiptService.getTransactionReceipt(hash);
    if (!receipt) throw new TransactionFailedException("adjust", hash, "no receipt");
    if (receipt.status !== "success") throw new TransactionFailedException("adjust", hash, receipt.status);

    this.logger?.debug?.("ops.value.adjust::completed", { duration: Date.now() - startTime });
    return { hash, receipt }
  }

  // Amount conversion for both sides, swaps, waits for receipt
  async swap(params: SwapParams): Promise<OperationResult> {
    this.logger?.debug?.("ops.value.swap::called", { wallet: params.wallet, tokenFrom: params.tokenFrom, tokenTo: params.tokenTo });
    const startTime = Date.now();

    const privateKey = this.configService.getDeployerAuthorizedSecret();
    const organization = this.configService.getOrganizationContractAddress();
    const amountFrom = this.converter.toBigInt(params.amountFrom);
    const amountTo = this.converter.toBigInt(params.amountTo);

    const hash = await this.tokenService.swap({
      privateKey,
      organization,
      wallet: params.wallet,
      tokenFrom: params.tokenFrom,
      tokenTo: params.tokenTo,
      amountFrom,
      amountTo,
    });

    const receipt = await this.receiptService.getTransactionReceipt(hash);
    if (!receipt) throw new TransactionFailedException("swap", hash, "no receipt");
    if (receipt.status !== "success") throw new TransactionFailedException("swap", hash, receipt.status);

    this.logger?.debug?.("ops.value.swap::completed", { duration: Date.now() - startTime });
    return { hash, receipt }
  }
}
