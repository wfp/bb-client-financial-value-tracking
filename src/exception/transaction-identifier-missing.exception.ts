export class TransactionIdentifierMissingAfterCreationException extends Error {
    constructor() {
        super('Transaction identifier missing after creation.');
        this.name = TransactionIdentifierMissingAfterCreationException.name;
    }
}
