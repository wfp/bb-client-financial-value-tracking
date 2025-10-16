export class OriginalTransactionIdMissingException extends Error {
    constructor() {
        super('Missing original transaction ID for operation');
        this.name = OriginalTransactionIdMissingException.name;
    }
}
