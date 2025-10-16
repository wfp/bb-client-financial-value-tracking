export class ReclaimTokensMissingException extends Error {
    constructor() {
        super('At least one token balance is required to reclaim funds');
        this.name = ReclaimTokensMissingException.name;
    }
}
