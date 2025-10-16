export class BeneficiaryInitializationVectorMissingException extends Error {
    constructor(beneficiaryId: string) {
        super(`Beneficiary ${beneficiaryId} is missing initialization vector.`);
        this.name = BeneficiaryInitializationVectorMissingException.name;
    }
}
