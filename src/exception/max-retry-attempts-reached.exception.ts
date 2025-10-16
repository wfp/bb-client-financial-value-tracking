export class MaxRetryAttemptsReachedException extends Error {
    constructor(operation: string, maxAttempts: number) {
        super(`Max retry attempts (${maxAttempts}) reached for operation: ${operation}`);
        this.name = MaxRetryAttemptsReachedException.name;
    }
}
