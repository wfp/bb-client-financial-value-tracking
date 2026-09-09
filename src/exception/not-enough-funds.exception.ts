import { GasEstimationException } from './gas-estimation.exception';

/** A {@link GasEstimationException} raised when the contract reports insufficient funds for the operation. */
export class NotEnoughFundsException extends GasEstimationException {
    public static readonly ERROR_NOT_ENOUGH_FUNDS = 'ERROR_NOT_ENOUGH_FUNDS';

    constructor(reason: string) {
        super(reason);
        this.name = NotEnoughFundsException.name;
    }
}
