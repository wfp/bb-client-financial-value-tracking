import type { Address, Hash, Hex, TransactionReceipt } from "viem";
import { BigNumber } from "./utils/big-number";

/** Retry tuning for a chain read/write: number of attempts and the delay between them in milliseconds. */
export type RetryOptions = {
  retries?: number;
  interval?: number;
}

/** The result of a confirmed write: the transaction hash and its mined receipt. */
export interface OperationResult {
  hash: Hash;
  receipt: TransactionReceipt;
}

/** A spend result, adding the on-chain transfer id that a later adjust targets. */
export interface SpendResult extends OperationResult {
  onChainTxId: bigint;
}

/** Currency configuration. fractionDigits sets the decimal precision used to convert amounts to and from on-chain integer units. */
export interface PredefinedCurrency {
  name: string;
  fractionDigits: number;
}

/** Credentials produced by createCredentials: the wallet address plus the encrypted private key and its initialisation vector. */
export interface AccountCreationData {
  blockchainAddress: Address;
  privateKeyEncrypted: string;
  initializationVector: string;
}

/** A category paired with its short on-chain abbreviation. */
export type CategoryCode = { category: string; abbreviation: string };

/** The roles a wallet can hold on the organisation contract. */
export enum BlockchainRoles {
  vendor = "VENDOR",
  beneficiary = "BENEFICIARY",
}

// ============================================================================
// Token Types
// ============================================================================

/** Filter for a token's validity relative to now: currently valid, not yet valid, expired, and so on. */
export type ExpirationTokenType = "active" | "inactive" | "expired" | "future" | "all";
/** Filter for token balances: all tokens, or only those with a positive balance. */
export type AmountTokenType = "all" | "positive";

/** Named constants for {@link ExpirationTokenType} values. */
export const ExpirationTokenTypes = {
  active: "active" as ExpirationTokenType,
  inactive: "inactive" as ExpirationTokenType,
  expired: "expired" as ExpirationTokenType,
  future: "future" as ExpirationTokenType,
  all: "all" as ExpirationTokenType,
};

/** Named constants for {@link AmountTokenType} values. */
export const AmountTokenTypes = {
  positive: "positive" as AmountTokenType,
  all: "all" as AmountTokenType,
};

/** A deployed token: its address, validity window, and metadata. */
export interface TokenContract {
  address: Address;
  validFrom: Date;
  validUntil: Date;
  metadata: { symbol: string };
}

/** A token paired with a wallet's balance in it. */
export interface TokenContractWithBalance extends TokenContract {
  balance: BigNumber;
}

/** The organisation's tokens for a single category. */
export interface TokensPerCategory {
  category: string;
  tokens: TokenContract[];
}

/** A wallet's tokens for a single category, each with its balance. */
export interface TokensPerCategoryWithBalance {
  category: string;
  tokens: TokenContractWithBalance[];
}

/** A token address paired with a balance, the minimal shape the selection utilities operate on. */
export interface TokenWithBalance {
  readonly address: Address;
  balance: BigNumber;
}

/** Signed value flows for a token, for reconciliation: minted and burned supply, and value spent and adjusted in and out. */
export type TokenAccounting = {
  tokenType?: ExpirationTokenType;
  minted: BigNumber;
  burned: BigNumber;
  spendIn: BigNumber;
  spendOut: BigNumber;
  adjustIn: BigNumber;
  adjustOut: BigNumber;
};

// ============================================================================
// Balance Types
// ============================================================================

/** A token's status relative to now, used to scope a balance query. */
export type TokenStatus = "active" | "inactive" | "all" | "expired" | "future";

/** The summed value a wallet holds in a single category. */
export type CategoryBalance = {
  category: string;
  value: BigNumber;
}

/** A wallet's balance across categories at a given token status, optionally as of a specific block. */
export type Balance = {
  wallet: Address;
  categories: CategoryBalance[];
  status: TokenStatus;
  blockNumber?: bigint;
}

/** A wallet's balance broken out into one {@link Balance} per token status. */
export interface BalancePerTokenStatus {
  active: Balance;
  inactive: Balance;
  all: Balance;
  expired: Balance;
  future: Balance;
}

// ============================================================================
// Receipt Types (Parity raw receipt shapes, mapped in client.service)
// ============================================================================

export interface RawParityLog {
  address: Address;
  blockHash: Hex;
  blockNumber: Hex;
  data: Hex;
  logIndex: Hex;
  removed?: boolean;
  topics: Hex[];
  transactionHash: Hex;
  transactionIndex: Hex;
}

export interface RawParityReceipt {
  blockHash: Hex;
  blockNumber: Hex;
  contractAddress: Address | null;
  cumulativeGasUsed: Hex;
  from: Address;
  gasUsed: Hex;
  logs: RawParityLog[];
  logsBloom: Hex;
  status: "0x1" | "0x0";
  to: Address | null;
  transactionHash: Hex;
  transactionIndex: Hex;
  type?: Hex;
}
