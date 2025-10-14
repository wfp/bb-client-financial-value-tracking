export class VendorProxyAddressRequiredException extends Error {
    constructor() {
        super('Vendor proxy address is required to reclaim balance');
        this.name = VendorProxyAddressRequiredException.name;
    }
}
