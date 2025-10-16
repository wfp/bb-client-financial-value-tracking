export class ConfigurationMissingException extends Error {
    constructor(configKey: string) {
        super(`Missing configuration value for key: ${configKey}`);
        this.name = ConfigurationMissingException.name;
    }
}
