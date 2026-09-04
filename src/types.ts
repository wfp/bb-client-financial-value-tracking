import type { Address, Hash, Hex, TransactionReceipt } from "viem";
import { BigNumber } from "./utils/big-number";

export type RetryOptions = {
  retries?: number;
  interval?: number;
}

export interface OperationResult {
  hash: Hash;
  receipt: TransactionReceipt;
}

export interface SpendResult extends OperationResult {
  onChainTxId: bigint;
}

export interface PredefinedCurrency {
  name: string;
  fractionDigits: number;
}

export interface AccountCreationData {
  blockchainAddress: Address;
  privateKeyEncrypted: string;
  initializationVector: string;
}

export type CategoryCode = { category: string; abbreviation: string };

export enum BlockchainRoles {
  vendor = "VENDOR",
  beneficiary = "BENEFICIARY",
}

// ============================================================================
// Token Types
// ============================================================================

export type ExpirationTokenType = "active" | "inactive" | "expired" | "future" | "all";
export type AmountTokenType = "all" | "positive";

export const ExpirationTokenTypes = {
  active: "active" as ExpirationTokenType,
  inactive: "inactive" as ExpirationTokenType,
  expired: "expired" as ExpirationTokenType,
  future: "future" as ExpirationTokenType,
  all: "all" as ExpirationTokenType,
};

export const AmountTokenTypes = {
  positive: "positive" as AmountTokenType,
  all: "all" as AmountTokenType,
};

export interface TokenContract {
  address: Address;
  validFrom: Date;
  validUntil: Date;
  metadata: { symbol: string };
}

export interface TokenContractWithBalance extends TokenContract {
  balance: BigNumber;
}

export interface TokensPerCategory {
  category: string;
  tokens: TokenContract[];
}

export interface TokensPerCategoryWithBalance {
  category: string;
  tokens: TokenContractWithBalance[];
}

export interface TokenWithBalance {
  readonly address: Address;
  balance: BigNumber;
}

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

// ============================================================================
// Balance Types
// ============================================================================

export type TokenStatus = "active" | "inactive" | "all" | "expired" | "future";

export type CategoryBalance = {
  category: string;
  value: BigNumber;
}

export type Balance = {
  wallet: Address;
  categories: CategoryBalance[];
  status: TokenStatus;
  blockNumber?: bigint;
}

export interface BalancePerTokenStatus {
  active: Balance;
  inactive: Balance;
  all: Balance;
  expired: Balance;
  future: Balance;
}
