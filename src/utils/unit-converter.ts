import { BigNumber } from "./big-number";
import type { PredefinedCurrency } from "@/types";

export class BlockchainUnitConverter {
  private readonly scale: BigNumber;

  constructor(private readonly currency: PredefinedCurrency) {
    this.scale = new BigNumber(10).pow(this.currency.fractionDigits);
  }

  toNumber = (amount: BigNumber) => Math.trunc(amount.multipliedBy(this.scale).toNumber());
  toBigNumber = (amount: BigNumber) => amount.dividedBy(this.scale);
  toBigInt = (amount: BigNumber) => BigInt(amount.multipliedBy(this.scale).toFixed(0));
  toBigIntArray = (tokens: { balance: BigNumber }[]) => tokens.map(t => this.toBigInt(t.balance));
  negate = (amount: number) => new BigNumber(amount).negated().toNumber();
}
