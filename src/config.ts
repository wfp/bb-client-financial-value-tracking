import type { Address, Hex } from "viem";

export type BlockchainClientType = 'besu' | 'parity';

/** Configuration for a client built from explicit contract addresses. */
export interface BlockchainClientConfig {
    /** Primary Ethereum node URL (JSON-RPC) */
    nodeUrl: string;
    /** Archive node URL for historical queries (defaults to nodeUrl) */
    archiveNodeUrl?: string;
    /** Chain ID for the network */
    chainId: number;
    /** Client type: 'besu' or 'parity' (default: 'parity') */
    clientType?: BlockchainClientType;

    /** Private key of the authorized account (hex, 0x-prefixed) */
    deployerAuthorizedSecret: Hex;

    /** Organization contract address */
    organizationContractAddress: Address;
    /** Wallet factory contract address */
    walletFactoryContractAddress: Address;
    /** Token factory contract address */
    tokenFactoryContractAddress: Address;

    /** Mapping of category names to on-chain token IDs (JSON string or object) */
    categoryToTokenId: Record<string, string>;

    /** Encryption key for private key storage (hex) */
    cryptoKey: string;

    /** Currency configuration - determines decimal precision for amount conversion */
    currency: { name: string; fractionDigits: number };

    /** Gas estimation multiplier (default: 1.1) */
    gasEstimationMultiplier?: number;
    /** Whether to auto-fund newly created accounts via anvil_setBalance - dev/test only (default: false) */
    devAutoFundAccounts?: boolean;
    /** Method for fetching block receipts: 'eth' or 'parity' (default: 'parity') */
    getBlockReceiptsMethod?: 'eth' | 'parity';
    /** Interval between receipt fetch retries in ms (default: 2500) */
    receiptFetchInterval?: number;
    /** Whether to only retry on specific classified errors (default: false) */
    retryOnSpecificErrors?: boolean;
}

/** Configuration for a client that resolves its contract addresses from a SystemRegistrar. */
export interface RegistrarClientConfig extends Omit<BlockchainClientConfig,
    | "organizationContractAddress"
    | "walletFactoryContractAddress"
    | "tokenFactoryContractAddress"
> {
    /** Address of the deployed SystemRegistrar contract */
    registrarAddress: Address;
    /** Organisation ENS label; ".org" is appended internally */
    organizationName: string;
}
