/** Thrown when a submitted transaction was mined but did not succeed, or no receipt was returned. */
export class TransactionFailedException extends Error {
    constructor(transactionType: string, hash: string, status: unknown) {
        super(`${transactionType} transaction failed with hash ${hash} and status: ${status}`);
        this.name = TransactionFailedException.name;
    }
}
