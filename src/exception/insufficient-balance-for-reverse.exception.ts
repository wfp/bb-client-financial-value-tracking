export class InsufficientBalanceForReverseException extends Error {
    constructor(tokenAddress: string, requestedAmount: string, actualBalance: string) {
        super(
            `Vendor has insufficient balance for reverse transaction: token ${tokenAddress}, requested ${requestedAmount}, actual ${actualBalance}`
        );
        this.name = 'InsufficientBalanceForReverseException';
    }
}
