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

/**
 * Optional dependencies for low-level operations injected at client construction.
 */
export interface ClientOptions {
  /** Logger for the library's internal logging. Defaults to {@link consoleLogger}. */
  logger?: Logger;
  /**
   * Custom nonce resolution, for coordinating a signing key across workers.
   * Defaults to reading the count from the chain under an in-process mutex. See the [multi-worker documentation](docs/multi-worker.md).
   */
  nonceStrategy?: NonceStrategy;
  /**
   * Custom receipt resolution, for deferring receipt handling to consumer infrastructure.
   * Defaults to polling the chain until the receipt appears. See the [multi-worker documentation](docs/multi-worker.md).
   */
  receiptStrategy?: ReceiptStrategy;
}

/**
 * The client: six namespaces grouped by contract capability.
 *
 * Returned by {@link createBlockchainClient} and {@link createBlockchainClientFromRegistrar}. One client acts as one organisation for its lifetime.
 */
export interface BlockchainClient {
  /** Token supply and lifecycle: load, reclaim, swap, deploy, updateValidity. */
  tokens: Tokens;
  /** Value movement between wallets: spend, adjust. */
  transfers: Transfers;
  /** Wallet provisioning and authorisation: createCredentials, provision, authorize, revoke. */
  accounts: Accounts;
  /** Organisation control: authorizeTransfer, revokeTransfer, pause, unpause. */
  org: Org;
  /** Application-level reads: balances, token catalogue, authorisations. */
  query: Query;
  /** Chain-level reads: blocks, transactions, receipts, logs, peer count. */
  network: Network;
}

/**
 * Creates a client from explicit contract addresses.
 *
 * Synchronous: the organisation, wallet-factory, and token-factory addresses are supplied directly on the config.
 * To resolve them on-chain from a SystemRegistrar instead, use {@link createBlockchainClientFromRegistrar}.
 *
 * Validation occurs during construction: an invalid address, key, or chain ID will throw.
 *
 * @throws InvalidConfigurationException when a config field fails validation.
 */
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

/**
 * Creates a client, resolving contract addresses from a SystemRegistrar.
 *
 * Asynchronous: supply the registrar address and an organisation name, and the organisation, wallet-factory, and token-factory addresses are read on-chain at construction.
 * This is the minimum information needed to build a client. To supply the three addresses directly, use {@link createBlockchainClient}.
 *
 * @throws RegistrarResolutionException when the registrar address is malformed, a lookup reverts, or a resolved address is the zero address.
 * @throws InvalidConfigurationException when a config field fails validation.
 */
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
