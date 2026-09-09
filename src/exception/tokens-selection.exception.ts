/** Thrown by the token selection utility when available balances cannot cover the requested amount. */
export class TokensSelectionException extends Error {
    constructor(message = 'Unable to select tokens for transaction') {
        super(message);
        this.name = TokensSelectionException.name;
    }
}
