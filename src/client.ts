import type { Address, Hash } from "viem";
import { createPublicClient, getContract, http, isAddress, namehash, zeroAddress } from "viem";

import { BlockchainClientConfig, RegistrarClientConfig } from "./config";
import { RegistrarResolutionException } from "@/exception/registrar-resolution.exception";

import { AbiWrapper } from "./abi/contract-wrapper";
import { expiringTokenAbi, organizationAbi, proxyWalletAbi, systemRegistrarAbi, tokenFactoryAbi, walletFactoryAbi } from "./abi/generated";

import { ClientService, OperationService, NonceService, ReceiptService, ConfigService, type NonceStrategy, type ReceiptStrategy } from '@/chain';
import { OrganizationService, WalletService, TokenService } from "@/contracts";

import { ValueOperations } from "@/operations/value-operations";
import { AccountOperations } from "@/operations/account-operations";
import { QueryOperations } from "@/operations/query-operations";

import { TokensApi, type Tokens } from "@/api/tokens";
import { TransfersApi, type Transfers } from "@/api/transfers";
import { AccountsApi, type Accounts } from "@/api/accounts";
import { OrgApi, type Org } from "@/api/org";
import { QueryApi, type Query } from "@/api/query";
import { NetworkApi, type Network } from "@/api/network";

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
  const tokens = new TokensApi({ valueOperations, accountOperations, logger });
  const transfers = new TransfersApi({ valueOperations, logger });
  const accounts = new AccountsApi({ accountOperations, logger });
  const org = new OrgApi({ organizationService, receiptService, configService, logger });
  const query = new QueryApi({ queryOperations, logger });
  const network = new NetworkApi({ clientService, configService, receiptService, logger });

  return { tokens, transfers, accounts, org, query, network };
}

export async function createBlockchainClientFromRegistrar(config: RegistrarClientConfig, options: ClientOptions = {}): Promise<BlockchainClient> {
  const logger = options.logger ?? consoleLogger;

  const { registrarAddress, organizationName, ...rest } = config;

  if (!isAddress(registrarAddress)) throw new RegistrarResolutionException("registrarAddress must be a 0x-prefixed 20-byte address");

  const orgFqdn = `${organizationName}.org`;
  const node = namehash(orgFqdn) as Hash;

  logger.debug?.("client.resolveFromRegistrar::called", { registrarAddress, organizationName });

  const registrar = getContract({
    address: registrarAddress,
    abi: systemRegistrarAbi,
    client: createPublicClient({ transport: http(config.nodeUrl) }),
  });

  const tokenFactory = await resolveRegistrarAddress("token-factory.contracts", () => registrar.read.tokenFactory());
  const walletFactory = await resolveRegistrarAddress("wallet-factory.contracts", () => registrar.read.walletFactory());
  const organization = await resolveRegistrarAddress(orgFqdn, () => registrar.read.addr([node]));

  logger.debug?.("client.resolveFromRegistrar::completed", { tokenFactory, walletFactory, organization });

  const fullConfig: BlockchainClientConfig = {
    ...rest,
    organizationContractAddress: organization,
    walletFactoryContractAddress: walletFactory,
    tokenFactoryContractAddress: tokenFactory,
  };

  return createBlockchainClient(fullConfig, options);
}

async function resolveRegistrarAddress(name: string, read: () => Promise<Address>): Promise<Address> {
  let address: Address;
  try {
    address = await read();
  } catch (cause) {
    throw new RegistrarResolutionException(name, { cause });
  }
  if (!address || address.toLowerCase() === zeroAddress) throw new RegistrarResolutionException(name);
  return address;
}
