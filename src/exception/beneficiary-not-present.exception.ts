export class BeneficiaryNotPresentException extends Error {
    constructor(beneficiaryId: string) {
        super(`Beneficiary ${beneficiaryId} not present.`);
        this.name = BeneficiaryNotPresentException.name;
    }
}
