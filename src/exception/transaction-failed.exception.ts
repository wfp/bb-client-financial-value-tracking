export class TransactionFailedException extends Error {
    constructor(transactionType: string, hash: string, status: unknown) {
        super(`${transactionType} transaction failed with hash ${hash} and status: ${status}`);
        this.name = TransactionFailedException.name;
    }
}
