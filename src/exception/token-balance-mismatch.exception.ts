export class TokenBalanceMismatchException extends Error {
    constructor(expected: string, actual: string) {
        super(`Total token balance ${actual} does not equal transaction amount ${expected}`);
        this.name = TokenBalanceMismatchException.name;
    }
}
