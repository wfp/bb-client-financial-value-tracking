/** Thrown when a write's pre-send gas estimation fails, including when the contract call reverts. Carries the revert reason when available. */
export class GasEstimationException extends Error {
    constructor(reason?: string) {
        super(reason ? `Gas estimation failed: ${reason}` : 'Gas estimation failed');
        this.name = GasEstimationException.name;
    }
}
