export class GasEstimationException extends Error {
    constructor(reason?: string) {
        super(reason ? `Gas estimation failed: ${reason}` : 'Gas estimation failed');
        this.name = GasEstimationException.name;
    }
}
