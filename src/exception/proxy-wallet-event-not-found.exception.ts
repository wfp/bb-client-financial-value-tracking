export class ProxyWalletEventNotFoundException extends Error {
    constructor(eventName: string = 'ProxyWalletCreated') {
        super(`${eventName} event not found in transaction receipt`);
        this.name = ProxyWalletEventNotFoundException.name;
    }
}
