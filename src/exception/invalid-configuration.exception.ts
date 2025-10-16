export class InvalidConfigurationException extends Error {
    constructor(configKey: string, reason: string) {
        super(`Invalid configuration for ${configKey}: ${reason}`);
        this.name = InvalidConfigurationException.name;
    }
}
