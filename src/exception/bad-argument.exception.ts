export class BadArgumentException extends Error {
    constructor(message = 'Bad argument provided') {
        super(message);
        this.name = BadArgumentException.name;
    }
}
