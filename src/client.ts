import { BlockchainClientConfig } from "./config";

import { AbiWrapper } from "./abi/contract-wrapper";
import { expiringTokenAbi, organizationAbi, proxyWalletAbi, tokenFactoryAbi, walletFactoryAbi } from "./abi/generated";

import { ClientService, OperationService, NonceService, ReceiptService, ConfigService, type NonceStrategy, type ReceiptStrategy } from '@/chain';
import { OrganizationService, WalletService, TokenService } from "@/contracts";

import { ValueOperations } from "@/operations/value-operations";
import { AccountOperations } from "@/operations/account-operations";
import { QueryOperations } from "@/operations/query-operations";

import { Tokens } from "@/api/tokens";
import { Transfers } from "@/api/transfers";
import { Accounts } from "@/api/accounts";
import { Org } from "@/api/org";
import { Query } from "@/api/query";
import { Network } from "@/api/network";

import { type Logger, consoleLogger } from "./logger";

export interface ClientOptions {
  logger?: Logger;
  nonceStrategy?: NonceStrategy;
  receiptStrategy?: ReceiptStrategy;
}

export interface BlockchainClient {
  tokens: Tokens;
  transfers: Transfers;
  accounts: Accounts;
  org: Org;
  query: Query;
  network: Network;
}

export function createBlockchainClient(config: BlockchainClientConfig, options: ClientOptions = {}): BlockchainClient {
  const logger = options.logger ?? consoleLogger;
  const configService = new ConfigService(config);

  // chain (transport)
  const clientService = new ClientService({ configService, logger });
  const nonceService = new NonceService({ clientService, strategy: options.nonceStrategy, logger });
  const receiptService = new ReceiptService({ clientService, configService, strategy: options.receiptStrategy, logger });
  const operationService = new OperationService({ clientService, nonceService, configService, logger });

  // abi wrappers
  const tokenFactoryAbiWrapper  = new AbiWrapper({ contractName: "TokenFactory",  abi: tokenFactoryAbi,  operationService });
  const walletFactoryAbiWrapper = new AbiWrapper({ contractName: "WalletFactory", abi: walletFactoryAbi, operationService });
  const organizationAbiWrapper  = new AbiWrapper({ contractName: "Organization",  abi: organizationAbi,  operationService });
  const proxyWalletAbiWrapper   = new AbiWrapper({ contractName: "ProxyWallet",   abi: proxyWalletAbi,   operationService });
  const expiringTokenAbiWrapper = new AbiWrapper({ contractName: "ExpiringToken", abi: expiringTokenAbi, operationService });

  // contracts (adapters)
  const tokenService = new TokenService({ organizationAbiWrapper, tokenFactoryAbiWrapper, expiringTokenAbiWrapper, configService, logger });
  const walletService = new WalletService({ walletFactoryAbiWrapper, proxyWalletAbiWrapper, tokenService, logger });
  const organizationService = new OrganizationService({ organizationAbiWrapper, logger });

  // operations (orchestration)
  const accountOperations = new AccountOperations({ configService, walletService, tokenService, organizationService, receiptService, logger });
  const queryOperations = new QueryOperations({ configService, tokenService, walletService, organizationService, logger });
  const valueOperations = new ValueOperations({ configService, tokenService, walletService, receiptService, logger });

  // api (public namespaces)
  const tokens = new Tokens({ valueOperations, accountOperations, logger });
  const transfers = new Transfers({ valueOperations, logger });
  const accounts = new Accounts({ accountOperations, logger });
  const org = new Org({ organizationService, receiptService, configService, logger });
  const query = new Query({ queryOperations, logger });
  const network = new Network({ clientService, configService, logger });

  return { tokens, transfers, accounts, org, query, network };
}
