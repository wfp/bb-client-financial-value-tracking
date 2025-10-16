export class TokenDecimalPrecisionException extends Error {
    constructor(balance: string, fractionDigits: number) {
        super(`Token balance ${balance} cannot be represented with ${fractionDigits} fraction digits`);
        this.name = TokenDecimalPrecisionException.name;
    }
}
