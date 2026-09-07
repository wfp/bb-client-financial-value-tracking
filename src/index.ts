// ─────────────────────────────────────────────────────────────────────────
// @building-blocks/client-fvtt - public entry point
// ─────────────────────────────────────────────────────────────────────────

// Client factory + shape
export { createBlockchainClient, createBlockchainClientFromRegistrar } from './client';
export type { BlockchainClient, ClientOptions } from './client';

// Configuration
export type { BlockchainClientConfig, BlockchainClientType, RegistrarClientConfig } from './config';

// Public API namespace types (consumers receive these via the client; not constructable directly)
export type { Tokens } from './api/tokens';
export type { Transfers } from './api/transfers';
export type { Accounts } from './api/accounts';
export type { Org } from './api/org';
export type { Query } from './api/query';
export type { Network } from './api/network';

// Operation params / result shapes consumers pass in and receive back
export type {
  LoadParams, UnloadParams, SpendParams, AdjustParams, SwapParams,
} from './operations/value-operations';
export type {
  AuthorizeResult, ProvisionResult, DeployTokenResult,
  ProvisionWalletParams, AuthorizeWalletParams, RevokeWalletParams,
  DeployTokenParams, UpdateValidityParams,
} from './operations/account-operations';
export type {
  BalanceParams, BalanceDetailedParams, BalanceForTokensParams,
  TokensParams, TokenBalancesParams, TokenAccountingParams,
  IsAuthorizedParams, UserRoleParams, IsTransferAuthorizedParams,
} from './operations/query-operations';

// Extension points
export type { NonceStrategy } from './chain/nonce';
export type { ReceiptStrategy } from './chain/receipt';

// Domain types
export type {
  Balance, CategoryBalance, BalancePerTokenStatus, TokenStatus,
  TokenContract, TokenContractWithBalance, TokensPerCategory, TokensPerCategoryWithBalance,
  TokenWithBalance, TokenAccounting, TokenAccounting as Accounting,
  AccountCreationData, PredefinedCurrency, CategoryCode, RetryOptions,
  ExpirationTokenType, AmountTokenType,
  OperationResult, SpendResult,
} from './types';
export { BlockchainRoles, ExpirationTokenTypes, AmountTokenTypes } from './types';

// Standalone utilities
export { TokensForTransfer } from './utils/tokens-for-transfer';
export { TokensSquasher } from './utils/tokens-squasher';
export { BigNumber } from './utils/big-number';
export { decryptPrivateKey, type DecryptPrivateKeyParams } from './utils/crypto';

// Logger interface + default
export { type Logger, consoleLogger } from './logger';

// Exceptions
export * from './exception';
