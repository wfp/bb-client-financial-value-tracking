export class ReceiptNotAvailableException extends Error {
    public readonly transactionHash?: string;

    constructor(message: string, transactionHash?: string) {
        super(message);
        this.name = ReceiptNotAvailableException.name;
        this.transactionHash = transactionHash;
    }
}
