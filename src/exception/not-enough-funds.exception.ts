import { GasEstimationException } from './gas-estimation.exception';

export class NotEnoughFundsException extends GasEstimationException {
    public static readonly ERROR_NOT_ENOUGH_FUNDS = 'ERROR_NOT_ENOUGH_FUNDS';

    constructor(reason: string) {
        super(reason);
        this.name = NotEnoughFundsException.name;
    }
}
