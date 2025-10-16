export class OriginalTokensNotFoundException extends Error {
    constructor(originalTxId: string) {
        super(`No tokens found for original transaction: ${originalTxId}`);
        this.name = OriginalTokensNotFoundException.name;
    }
}
