import type { Address, Hex } from 'viem';
import { isAddress, isHex } from 'viem';
import { ConfigurationMissingException } from '@/exception/configuration-missing.exception';
import { InvalidConfigurationException } from '@/exception/invalid-configuration.exception';
import { DEFAULT_GAS_ESTIMATION_MULTIPLIER } from '@/constants';
import type { BlockchainClientConfig, BlockchainClientType } from '@/config';

export class BlockchainConfigService {
  constructor(private readonly config: BlockchainClientConfig) {
    this.validate();
  }

  // Fail fast: required-and-format-sensitive fields are checked once, up front
  private validate(): void {
    this.requireString("nodeUrl", this.config.nodeUrl);
    this.requireChainId(this.config.chainId);
    this.requirePrivateKey("deployerAuthorizedSecret", this.config.deployerAuthorizedSecret);
    this.requireAddress("organizationContractAddress", this.config.organizationContractAddress);
    this.requireAddress("walletFactoryContractAddress", this.config.walletFactoryContractAddress);
    this.requireAddress("tokenFactoryContractAddress", this.config.tokenFactoryContractAddress);
    this.requireCryptoKey(this.config.cryptoKey);
    this.requirePresent("categoryToTokenId", this.config.categoryToTokenId);
    this.requirePresent("currency", this.config.currency);
  }

  private requirePresent<T>(key: string, value: T | undefined | null): T {
    if (value === undefined || value === null) throw new ConfigurationMissingException(key);
    return value;
  }

  private requireString(key: string, value: string | undefined | null): string {
    const present = this.requirePresent(key, value);
    if (present.length === 0) throw new InvalidConfigurationException(key, "must not be empty");
    return present;
  }

  private requireAddress(key: string, value: Address | undefined | null): Address {
    const present = this.requirePresent(key, value);
    if (!isAddress(present)) throw new InvalidConfigurationException(key, "must be a 0x-prefixed 20-byte address");
    return present;
  }

  private requirePrivateKey(key: string, value: Hex | undefined | null): Hex {
    const present = this.requirePresent(key, value);
    if (!isHex(present) || present.length !== 66) {
      throw new InvalidConfigurationException(key, "must be a 0x-prefixed 32-byte hex string");
    }
    return present;
  }

  private requireCryptoKey(value: string | undefined | null): string {
    const present = this.requirePresent("cryptoKey", value);
    if (!isHex(present) || present.length !== 66) {
      throw new InvalidConfigurationException("cryptoKey", "must be a 0x-prefixed 32-byte hex string");
    }
    return present;
  }

  private requireChainId(value: number | undefined | null): number {
    const chainId = Number(this.requirePresent("chainId", value));
    if (!Number.isInteger(chainId) || chainId <= 0) {
      throw new InvalidConfigurationException("chainId", "must be a positive integer");
    }
    return chainId;
  }

  getCryptoKey(): string {
    return this.config.cryptoKey;
  }

  getNodeUrl(): string {
    return this.config.nodeUrl;
  }

  getArchiveNodeUrl(): string {
    return this.config.archiveNodeUrl || this.config.nodeUrl;
  }

  getChainId(): number {
    return Number(this.config.chainId);
  }

  getDeployerAuthorizedSecret(): Hex {
    return this.config.deployerAuthorizedSecret;
  }

  // TODO: contract addresses will become optional once the SystemRegistrar
  // wrapper can resolve them from a registrar; mandatory for now.
  getOrganizationContractAddress(): Address {
    return this.config.organizationContractAddress;
  }

  getWalletFactoryAddress(): Address {
    return this.config.walletFactoryContractAddress;
  }

  getTokenFactoryAddress(): Address {
    return this.config.tokenFactoryContractAddress;
  }

  getCategoryToTokenIdMapping(): Record<string, string> {
    return this.config.categoryToTokenId;
  }

  getBlockReceiptsMethod(): "eth" | "parity" {
    return this.config.getBlockReceiptsMethod || "parity";
  }

  getReceiptFetchInterval(): number {
    return this.config.receiptFetchInterval ? Number(this.config.receiptFetchInterval) : 2500;
  }

  retryOnSpecificErrors(): boolean {
    return this.config.retryOnSpecificErrors === true;
  }

  getClientType(): BlockchainClientType {
    return this.config.clientType ?? 'parity';
  }

  getCurrency() {
    return this.config.currency;
  }

  getGasEstimationMultiplier(): number {
    const value = this.config.gasEstimationMultiplier;
    if (value) {
      const multiplier = Number(value);
      if (!isNaN(multiplier) && multiplier > 0) return multiplier;
    }
    return DEFAULT_GAS_ESTIMATION_MULTIPLIER;
  }
}
