export class BurnAmountExceedsBalanceException extends Error {
    constructor(tokenAddress: string, requestedAmount: string, actualBalance: string) {
        super(
            `burn amount exceeds balance for token ${tokenAddress}: requested ${requestedAmount}, actual ${actualBalance}`
        );
        this.name = 'BurnAmountExceedsBalanceException';
    }
}
