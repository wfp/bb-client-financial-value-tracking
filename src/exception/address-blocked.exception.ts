import type { Address } from 'viem';

export class AddressBlockedException extends Error {
    constructor(address: Address) {
        super(`Address ${address} is blocked. Nonce generation is disabled.`);
        this.name = AddressBlockedException.name;
    }
}
