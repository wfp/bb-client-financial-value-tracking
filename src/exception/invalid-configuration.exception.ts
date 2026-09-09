/** Thrown during construction when a config field fails validation (bad address, key, or chain ID). */
export class InvalidConfigurationException extends Error {
    constructor(configKey: string, reason: string) {
        super(`Invalid configuration for ${configKey}: ${reason}`);
        this.name = InvalidConfigurationException.name;
    }
}
