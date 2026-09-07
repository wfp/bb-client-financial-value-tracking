import type { SpendParams, AdjustParams } from "@/operations/value-operations";
import type { OperationResult, SpendResult } from "@/types";
import { ValueOperations } from "@/operations/value-operations";
import type { Logger } from "@/logger";

/**
 * client.transfers — value movement between wallets.
 *
 * Movement-side operations: value moves between two holders, generating an
 * on-chain transaction record (txid), and can be corrected/reversed via adjust.
 *
 * - spend  is user-signed (routed through the sender's ProxyWallet)
 * - adjust is admin-signed (Organization.adjust against a known txid)
 */
export interface TransfersApiConfig {
  valueOperations: ValueOperations;
  logger?: Logger;
}

export interface Transfers {
  spend(params: SpendParams): Promise<SpendResult>;
  adjust(params: AdjustParams): Promise<OperationResult>;
}

export class TransfersApi implements Transfers {
  private readonly valueOperations: ValueOperations;

  constructor(config: TransfersApiConfig) {
    this.valueOperations = config.valueOperations;
  }

  // Returns the on-chain txid needed for any future adjust against this transfer.
  spend(params: SpendParams): Promise<SpendResult> {
    return this.valueOperations.spend(params);
  }

  // Positive amounts = adjustUp, negative = reverse.
  adjust(params: AdjustParams): Promise<OperationResult> {
    return this.valueOperations.adjust(params);
  }
}
