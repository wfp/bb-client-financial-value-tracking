export class NotImplementedException extends Error {
    constructor(message = 'Operation not implemented') {
        super(message);
        this.name = NotImplementedException.name;
    }
}
