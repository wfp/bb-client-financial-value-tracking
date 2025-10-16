export class BeneficiaryProxyAddressMissingException extends Error {
    constructor(beneficiaryId: string) {
        super(`Beneficiary ${beneficiaryId} is missing proxy contract address.`);
        this.name = BeneficiaryProxyAddressMissingException.name;
    }
}
