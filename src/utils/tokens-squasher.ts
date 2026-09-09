import { Address } from 'viem';

import { BigNumber } from '@/utils/big-number';

/**
 * Consolidates a list of tokens by address, summing the balances of duplicates.
 */
export class TokensSquasher<T extends { address: Address; balance: BigNumber }> {
  /** Returns one entry per unique address, with balances summed across duplicates. */
  squash(tokens: T[]): { address: Address; balance: BigNumber }[] {
    const reduced = [] as { address: Address; balance: BigNumber }[];
    for (const token of tokens) {
      let el = reduced.find((el) => el.address === token.address);
      if (!el) {
        el = { address: token.address, balance: new BigNumber(token.balance) };
        reduced.push(el);
      } else {
        el.balance = el.balance.plus(token.balance);
      }
    }
    return reduced;
  }
}
