import { describe, it, expect } from '@jest/globals';

import { BlockchainConfigService } from '@/chain/config';
import { ConfigurationMissingException } from '@/exception/configuration-missing.exception';
import { InvalidConfigurationException } from '@/exception/invalid-configuration.exception';
import { DEFAULT_GAS_ESTIMATION_MULTIPLIER } from '@/constants';
import type { BlockchainClientConfig } from '@/config';

const HEX32 = '0x1234567890123456789012345678901234567890123456789012345678901234';
const ADDR = '0x1111111111111111111111111111111111111111';

const VALID_CONFIG: BlockchainClientConfig = {
  nodeUrl: 'http://localhost:8545',
  chainId: 16962,
  deployerAuthorizedSecret: HEX32,
  organizationContractAddress: ADDR,
  walletFactoryContractAddress: ADDR,
  tokenFactoryContractAddress: ADDR,
  categoryToTokenId: { FOOD: 'FOOD-TOKEN-ID' },
  cryptoKey: HEX32,
  currency: { name: 'USD', fractionDigits: 2 },
};

const make = (overrides: Partial<BlockchainClientConfig> = {}) =>
  new BlockchainConfigService({ ...VALID_CONFIG, ...overrides });

describe('[unit] chain/config.service', () => {
  describe('validation', () => {
    it('accepts a fully valid config', () => {
      expect(() => make()).not.toThrow();
    });

    it.each([
      ['nodeUrl'],
      ['chainId'],
      ['deployerAuthorizedSecret'],
      ['organizationContractAddress'],
      ['walletFactoryContractAddress'],
      ['tokenFactoryContractAddress'],
      ['cryptoKey'],
      ['categoryToTokenId'],
      ['currency'],
    ])('throws ConfigurationMissingException when %s is missing', (key) => {
      expect(() => make({ [key]: undefined } as Partial<BlockchainClientConfig>))
        .toThrow(ConfigurationMissingException);
    });

    it('throws InvalidConfigurationException when nodeUrl is empty', () => {
      expect(() => make({ nodeUrl: '' })).toThrow(InvalidConfigurationException);
    });

    it.each([
      ['zero', 0],
      ['negative', -1],
      ['non-integer', 1.5],
      ['NaN', Number.NaN],
    ])('throws InvalidConfigurationException when chainId is %s', (_label, chainId) => {
      expect(() => make({ chainId: chainId as number })).toThrow(InvalidConfigurationException);
    });

    it.each([
      ['not hex', 'nope'],
      ['too short', '0x1234'],
      ['unprefixed 64 hex', '1'.repeat(64)],
    ])('throws InvalidConfigurationException when deployerAuthorizedSecret is %s', (_label, secret) => {
      expect(() => make({ deployerAuthorizedSecret: secret as `0x${string}` }))
        .toThrow(InvalidConfigurationException);
    });

    it.each([
      ['not hex', 'nope'],
      ['too short', '0x1234'],
    ])('throws InvalidConfigurationException when cryptoKey is %s', (_label, key) => {
      expect(() => make({ cryptoKey: key })).toThrow(InvalidConfigurationException);
    });

    it.each([
      ['organizationContractAddress'],
      ['walletFactoryContractAddress'],
      ['tokenFactoryContractAddress'],
    ])('throws InvalidConfigurationException when %s is not an address', (key) => {
      expect(() => make({ [key]: 'not-an-address' } as Partial<BlockchainClientConfig>))
        .toThrow(InvalidConfigurationException);
    });
  });

  describe('getters', () => {
    it('returns provided connection values', () => {
      const c = make();
      expect(c.getNodeUrl()).toBe(VALID_CONFIG.nodeUrl);
      expect(c.getChainId()).toBe(VALID_CONFIG.chainId);
      expect(c.getDeployerAuthorizedSecret()).toBe(HEX32);
      expect(c.getCryptoKey()).toBe(HEX32);
    });

    it('returns the contract addresses', () => {
      const c = make();
      expect(c.getOrganizationContractAddress()).toBe(ADDR);
      expect(c.getWalletFactoryAddress()).toBe(ADDR);
      expect(c.getTokenFactoryAddress()).toBe(ADDR);
    });

    it('returns categoryToTokenId and currency', () => {
      const c = make();
      expect(c.getCategoryToTokenIdMapping()).toEqual({ FOOD: 'FOOD-TOKEN-ID' });
      expect(c.getCurrency()).toEqual({ name: 'USD', fractionDigits: 2 });
    });

    it('defaults archiveNodeUrl to nodeUrl when unset', () => {
      expect(make().getArchiveNodeUrl()).toBe(VALID_CONFIG.nodeUrl);
    });

    it('returns archiveNodeUrl when set', () => {
      expect(make({ archiveNodeUrl: 'http://archive:8545' }).getArchiveNodeUrl())
        .toBe('http://archive:8545');
    });

    it('defaults clientType to parity when unset', () => {
      expect(make().getClientType()).toBe('parity');
    });

    it('returns clientType when set', () => {
      expect(make({ clientType: 'besu' }).getClientType()).toBe('besu');
    });

    it('defaults getBlockReceiptsMethod to parity when unset', () => {
      expect(make().getBlockReceiptsMethod()).toBe('parity');
    });

    it('returns getBlockReceiptsMethod when set', () => {
      expect(make({ getBlockReceiptsMethod: 'eth' }).getBlockReceiptsMethod()).toBe('eth');
    });

    it('defaults receiptFetchInterval to 2500 when unset', () => {
      expect(make().getReceiptFetchInterval()).toBe(2500);
    });

    it('returns receiptFetchInterval when set', () => {
      expect(make({ receiptFetchInterval: 1000 }).getReceiptFetchInterval()).toBe(1000);
    });

    it('defaults retryOnSpecificErrors to false, true only when explicitly true', () => {
      expect(make().retryOnSpecificErrors()).toBe(false);
      expect(make({ retryOnSpecificErrors: true }).retryOnSpecificErrors()).toBe(true);
    });

    it('returns a valid gasEstimationMultiplier when set', () => {
      expect(make({ gasEstimationMultiplier: 1.5 }).getGasEstimationMultiplier()).toBe(1.5);
    });

    it.each([
      ['unset', undefined],
      ['zero', 0],
      ['negative', -1],
    ])('falls back to the default gasEstimationMultiplier when %s', (_label, value) => {
      expect(make({ gasEstimationMultiplier: value as number }).getGasEstimationMultiplier())
        .toBe(DEFAULT_GAS_ESTIMATION_MULTIPLIER);
    });
  });
});
