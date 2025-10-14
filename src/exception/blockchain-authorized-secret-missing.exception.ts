export class BlockchainAuthorizedSecretMissingException extends Error {
    constructor() {
        super('Missing blockchain authorized secret configuration');
        this.name = BlockchainAuthorizedSecretMissingException.name;
    }
}
