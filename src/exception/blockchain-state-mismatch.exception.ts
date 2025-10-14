export class BlockchainStateMismatchException extends Error {
    constructor(description: string) {
        super(`DB/Blockchain state mismatch: ${description}`);
        this.name = BlockchainStateMismatchException.name;
    }
}
