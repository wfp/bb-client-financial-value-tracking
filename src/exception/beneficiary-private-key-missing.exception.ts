export class BeneficiaryPrivateKeyMissingException extends Error {
    constructor(beneficiaryId: string) {
        super(`Beneficiary ${beneficiaryId} is missing encrypted private key.`);
        this.name = BeneficiaryPrivateKeyMissingException.name;
    }
}
