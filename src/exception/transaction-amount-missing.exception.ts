export class TransactionAmountMissingException extends Error {
    constructor() {
        super('Transaction amount is required to spend balance');
        this.name = TransactionAmountMissingException.name;
    }
}
