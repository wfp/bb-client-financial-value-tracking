import { createPublicClient, createWalletClient, defineChain, Hex, http, Log, TransactionReceipt, WalletClient, type Account, type Chain, type PublicClient, type Transport } from "viem";
import { privateKeyToAccount } from "viem/accounts";

import { ConfigService } from "@/chain";
import { Logger } from "@/logger";
import { RawParityReceipt } from "@/types";

export interface ClientServiceConfig {
  publicClient?: PublicClient;
  archiveClient?: PublicClient;
  configService: ConfigService,
  logger?: Logger,
}

export class ClientService {
  private publicClient?: PublicClient;
  private archiveClient?: PublicClient;
  private readonly configService: ConfigService;
  private readonly logger?: Logger;

  constructor(config: ClientServiceConfig) {
    this.publicClient = config.publicClient;
    this.archiveClient = config.archiveClient;
    this.configService = config.configService;
    this.logger = config.logger;
  }

  private makeRuntimeChain(rpcUrl: string) {
    const chainId = this.configService.getChainId();
    const chain = defineChain({
      id: chainId,
      name: `chain-${chainId}`,
      network: `chain-${chainId}`,
      nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
      rpcUrls: { default: { http: [rpcUrl] }, public: { http: [rpcUrl] } },
    });
    return { chain, rpcUrl, chainId };
  }

  getPublicClient(): PublicClient {
    if (!this.publicClient) {
      const rpcUrl = this.configService.getNodeUrl();
      const { chain, chainId } = this.makeRuntimeChain(rpcUrl);
      this.logger?.debug?.("chain.client.getPublicClient::called", { chainId, rpcUrl });
      this.publicClient = createPublicClient({ chain, transport: http(rpcUrl) });
    }
    return this.publicClient;
  }

  getArchiveClient(): PublicClient {
    if (!this.archiveClient) {
      const rpcUrl = this.configService.getArchiveNodeUrl();
      const { chain, chainId } = this.makeRuntimeChain(rpcUrl);
      this.logger?.debug?.("chain.client.getArchiveClient::called", { chainId, rpcUrl });
      this.archiveClient = createPublicClient({ chain, transport: http(rpcUrl) });
    }
    return this.archiveClient;
  }

  getWalletClient(privateKey: Hex): WalletClient<Transport, Chain, Account> {
    const rpcUrl = this.configService.getNodeUrl();
    const { chain, chainId } = this.makeRuntimeChain(rpcUrl);
    const account = privateKeyToAccount(privateKey);
    this.logger?.debug?.("chain.client.getWalletClient::called", { chainId, rpcUrl });
    return createWalletClient({ account, chain, transport: http(rpcUrl) });
  }
}

export interface IReceiptClient {
  getBlockReceipts(blocknumber: bigint): Promise<TransactionReceipt[]>;
}

export class DefaultReceiptClient implements IReceiptClient {
  constructor(private readonly getPublicClient: () => PublicClient, private readonly logger?: Logger) {}

  async getBlockReceipts(blockNumber: bigint): Promise<TransactionReceipt[]> {
    this.logger?.debug?.("client.defaultReceiptClient.getBlockReceipts::called", { blockNumber });

    const publicClient = this.getPublicClient();
    const receipts = await publicClient.getBlockReceipts({ blockNumber });

    this.logger?.debug?.("client.defaultReceiptClient.getBlockReceipts::completed", { receiptsCount: receipts?.length || 0 });
    return receipts;
  }
}

export class ParityReceiptClient implements IReceiptClient {
  constructor(
    private readonly getPublicClient: () => PublicClient,
    private readonly logger?: Logger
  ) { }

  async getBlockReceipts(blockNumber: bigint): Promise<TransactionReceipt[]> {
    this.logger?.debug?.("client.parityReceiptClient.getBlockReceipts::called", { blockNumber });

    const publicClient = this.getPublicClient();
    const receipts = await publicClient.request<{ Parameters: [Hex], ReturnType: RawParityReceipt[] }>({
      method: "parity_getBlockReceipts",
      params: [`0x${blockNumber.toString(16)}`]
    });

    // Map the parity receipts to standardised TransactionReceipt type to match EthClient
    const result: TransactionReceipt[] = receipts.map(receipt => this.standardiseReceiptFormat(receipt));

    this.logger?.debug?.("client.parityReceiptClient.getBlockReceipts::completed", { receiptsCount: result?.length || 0 });
    return result;
  }

  private standardiseReceiptFormat(receipt: RawParityReceipt): TransactionReceipt {
    const logs: Log<bigint, number, false>[] = receipt.logs.map(log => ({
      address: log.address,
      blockHash: log.blockHash ?? receipt.blockHash,
      blockNumber: BigInt(log.blockNumber),
      data: log.data,
      logIndex: Number(log.logIndex),
      removed: log.removed ?? false,
      topics: log.topics as [Hex, ...Hex[]],
      transactionHash: log.transactionHash,
      transactionIndex: Number(log.transactionIndex)
    }));

    let txType: TransactionReceipt["type"] = "legacy";
    if (receipt.type === "0x1") txType = "eip2930";
    if (receipt.type === "0x2") txType = "eip1559";
    if (receipt.type === "0x3") txType = "eip4844";

    return {
      blockHash: receipt.blockHash,
      blockNumber: BigInt(receipt.blockNumber),
      contractAddress: receipt.contractAddress,
      cumulativeGasUsed: BigInt(receipt.cumulativeGasUsed),
      effectiveGasPrice: BigInt((receipt as any).gasPrice ?? "0x0"),
      from: receipt.from,
      gasUsed: BigInt(receipt.gasUsed),
      logs: logs,
      logsBloom: receipt.logsBloom,
      status: receipt.status === "0x1" ? "success" : "reverted",
      to: receipt.to,
      transactionHash: receipt.transactionHash,
      transactionIndex: Number(receipt.transactionIndex),
      type: txType,
    };
  }
}
