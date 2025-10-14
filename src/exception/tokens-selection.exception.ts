export class TokensSelectionException extends Error {
    constructor(message = 'Unable to select tokens for transaction') {
        super(message);
        this.name = TokensSelectionException.name;
    }
}
