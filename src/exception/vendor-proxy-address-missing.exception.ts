export class VendorProxyAddressMissingException extends Error {
    constructor(vendorId: string) {
        super(`Vendor ${vendorId} is missing proxy contract address.`);
        this.name = VendorProxyAddressMissingException.name;
    }
}
