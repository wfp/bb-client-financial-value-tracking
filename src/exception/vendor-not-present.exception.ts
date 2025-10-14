export class VendorNotPresentException extends Error {
    constructor(vendorId: string) {
        super(`Vendor ${vendorId} not present.`);
        this.name = VendorNotPresentException.name;
    }
}
