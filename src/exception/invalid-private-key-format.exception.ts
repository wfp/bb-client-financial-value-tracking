export class InvalidPrivateKeyFormatException extends Error {
    constructor() {
        super('Invalid private key format. Expected 0x-prefixed 32-byte hex string');
        this.name = InvalidPrivateKeyFormatException.name;
    }
}
