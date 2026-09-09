/** Thrown by createBlockchainClientFromRegistrar when an address cannot be resolved: malformed registrar address, a reverted lookup, or a zero-address result. */
export class RegistrarResolutionException extends Error {
    constructor(name: string, options?: { cause?: unknown }) {
        super(`Registrar could not resolve "${name}". Verify the registrar address is correct and the name is registered.`, options);
        this.name = RegistrarResolutionException.name;
    }
}
