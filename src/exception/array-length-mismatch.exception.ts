export class ArrayLengthMismatchException extends Error {
    constructor(array1Name: string, array2Name: string) {
        super(`${array1Name} and ${array2Name} length mismatch`);
        this.name = ArrayLengthMismatchException.name;
    }
}
