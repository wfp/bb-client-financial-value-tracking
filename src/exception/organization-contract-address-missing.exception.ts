export class OrganizationContractAddressMissingException extends Error {
    constructor() {
        super('Missing blockchain contract address configuration value');
        this.name = OrganizationContractAddressMissingException.name;
    }
}
