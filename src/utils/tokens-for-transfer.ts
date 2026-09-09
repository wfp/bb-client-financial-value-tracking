import { BigNumber } from '@/utils/big-number';

import { TokensSelectionException } from '../exception/tokens-selection.exception';
import { TokenWithBalance } from '@/types';

/**
 * Selects tokens from a wallet's holdings to cover a transfer amount.
 *
 * Draws from priority tokens first (each capped at its own balance), then from the rest in order, until the amount is met.
 */
export class TokensForTransfer {
  /**
   * Returns the tokens and per-token amounts that sum to txAmount.
   *
   * @throws TokensSelectionException when the available balances cannot cover txAmount.
   */
  select(txAmount: BigNumber, tokensWithBalances: TokenWithBalance[], priorityTokens: TokenWithBalance[]): TokenWithBalance[] {
    let accumulatedAmount = new BigNumber(0);
    const tokensForTx: TokenWithBalance[] = [];

    const accumulateFromToken = (token: TokenWithBalance, maxAmount?: BigNumber): BigNumber | null => {
      if (token.balance.isZero()) return null;

      const toAccumulate = txAmount.minus(accumulatedAmount);
      if (toAccumulate.isZero()) return null;

      let accumulateFromThisToken = BigNumber.min(token.balance, toAccumulate);
      if (maxAmount) {
        accumulateFromThisToken = BigNumber.min(accumulateFromThisToken, maxAmount);
      }
      const tokenForTx = tokensForTx.find((tokenForTx) => tokenForTx.address === token.address);
      if (tokenForTx) {
        tokenForTx.balance = tokenForTx.balance.plus(accumulateFromThisToken);
      } else {
        tokensForTx.push({
          ...token,
          balance: accumulateFromThisToken,
        });
      }

      token.balance = token.balance.minus(accumulateFromThisToken);
      accumulatedAmount = accumulatedAmount.plus(accumulateFromThisToken);
      return accumulateFromThisToken;
    };

    for (const token of tokensWithBalances) {
      const priorityToken = priorityTokens.find((priorityToken) => priorityToken.address === token.address);
      if (priorityToken) {
        accumulateFromToken(token, priorityToken.balance);
        if (accumulatedAmount.isEqualTo(txAmount)) {
          break;
        }
      }
    }

    for (const token of tokensWithBalances) {
      accumulateFromToken(token);
      if (accumulatedAmount.isEqualTo(txAmount)) {
        break;
      }
    }
    if (!accumulatedAmount.isEqualTo(txAmount)) {
      throw new TokensSelectionException(`Not enough amount for TX, required: ${txAmount}, accumulated: ${accumulatedAmount}`);
    }
    return tokensForTx;
  }
}
