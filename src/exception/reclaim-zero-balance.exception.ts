export class ReclaimZeroBalanceException extends Error {
    constructor() {
        super('Unable to reclaim balance: all provided token balances are zero');
        this.name = ReclaimZeroBalanceException.name;
    }
}
