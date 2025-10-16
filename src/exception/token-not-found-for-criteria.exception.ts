export class TokenNotFoundForCriteriaException extends Error {
    constructor(category: string, limitationKey: string, startDate: Date, expireDate: Date) {
        super(
            `Unable to resolve token for category "${category}", limitation key "${limitationKey}", ` +
                `start date ${startDate.toISOString()} and expiry date ${expireDate.toISOString()}`
        );
        this.name = TokenNotFoundForCriteriaException.name;
    }
}
