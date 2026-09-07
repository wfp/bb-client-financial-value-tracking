import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { namehash, zeroAddress, type Address, type Hash, type Hex } from 'viem';

const mockRead = {
  tokenFactory: jest.fn<() => Promise<Address>>(),
  walletFactory: jest.fn<() => Promise<Address>>(),
  addr: jest.fn<(args: [Hash]) => Promise<Address>>(),
};

const mockCreatePublicClient = jest.fn();
const mockGetContract = jest.fn(() => ({ read: mockRead }));

jest.mock('viem', () => {
  const actual = jest.requireActual('viem') as typeof import('viem');
  return {
    ...actual,
    createPublicClient: (...args: unknown[]) => mockCreatePublicClient(...args),
    getContract: (...args: unknown[]) => (mockGetContract as any)(...args),
  };
});

const capturedConfigs: any[] = [];
jest.mock('@/chain', () => ({
  ConfigService: class {
    config: any;
    constructor(config: any) { this.config = config; capturedConfigs.push(config); }
    getNodeUrl() { return this.config.nodeUrl; }
    getChainId() { return this.config.chainId; }
    getArchiveNodeUrl() { return this.config.archiveNodeUrl ?? this.config.nodeUrl; }
    getBlockReceiptsMethod() { return 'parity'; }
  },
  ClientService: class {},
  NonceService: class {},
  ReceiptService: class {},
  OperationService: class {},
}));

jest.mock('@/contracts', () => ({
  OrganizationService: class {},
  WalletService: class {},
  TokenService: class {},
}));

jest.mock('@/operations/value-operations', () => ({ ValueOperations: class {} }));
jest.mock('@/operations/account-operations', () => ({ AccountOperations: class {} }));
jest.mock('@/operations/query-operations', () => ({ QueryOperations: class {} }));
jest.mock('@/api/tokens', () => ({ TokensApi: class {} }));
jest.mock('@/api/transfers', () => ({ TransfersApi: class {} }));
jest.mock('@/api/accounts', () => ({ AccountsApi: class {} }));
jest.mock('@/api/org', () => ({ OrgApi: class {} }));
jest.mock('@/api/query', () => ({ QueryApi: class {} }));
jest.mock('@/api/network', () => ({ NetworkApi: class {} }));

import { createBlockchainClientFromRegistrar } from '@/client';
import { RegistrarResolutionException } from '@/exception/registrar-resolution.exception';

describe('[unit] client/createBlockchainClientFromRegistrar', () => {
  const REGISTRAR = '0x1111111111111111111111111111111111111111' as Address;
  const TOKEN_FACTORY = '0x2222222222222222222222222222222222222222' as Address;
  const WALLET_FACTORY = '0x3333333333333333333333333333333333333333' as Address;
  const ORGANIZATION = '0x4444444444444444444444444444444444444444' as Address;
  const ORG_NAME = 'yem';

  const BASE_CONFIG = {
    nodeUrl: 'http://localhost:8545',
    chainId: 16962,
    deployerAuthorizedSecret: '0x1234567890123456789012345678901234567890123456789012345678901234' as Hex,
    registrarAddress: REGISTRAR,
    organizationName: ORG_NAME,
    categoryToTokenId: { FOOD: 'FOOD-TOKEN-ID' },
    cryptoKey: '0x1234567890123456789012345678901234567890123456789012345678901234',
    currency: { name: 'USD', fractionDigits: 2 },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    capturedConfigs.length = 0;
    mockRead.tokenFactory.mockResolvedValue(TOKEN_FACTORY);
    mockRead.walletFactory.mockResolvedValue(WALLET_FACTORY);
    mockRead.addr.mockResolvedValue(ORGANIZATION);
  });

  it('resolves all three addresses into the assembled config', async () => {
    await createBlockchainClientFromRegistrar(BASE_CONFIG);

    const config = capturedConfigs[0];
    expect(config.tokenFactoryContractAddress).toBe(TOKEN_FACTORY);
    expect(config.walletFactoryContractAddress).toBe(WALLET_FACTORY);
    expect(config.organizationContractAddress).toBe(ORGANIZATION);
  });

  it('appends .org and resolves the organisation by namehash', async () => {
    await createBlockchainClientFromRegistrar(BASE_CONFIG);

    expect(mockRead.addr).toHaveBeenCalledWith([namehash(`${ORG_NAME}.org`)]);
  });

  it('passes client options through to the assembled client', async () => {
    const logger = { debug: jest.fn(), log: jest.fn(), warn: jest.fn(), error: jest.fn() };

    await createBlockchainClientFromRegistrar(BASE_CONFIG, { logger });

    expect(logger.debug).toHaveBeenCalledWith('client.resolveFromRegistrar::called', expect.anything());
  });

  it('throws when the organisation resolves to the zero address', async () => {
    mockRead.addr.mockResolvedValue(zeroAddress);

    await expect(createBlockchainClientFromRegistrar(BASE_CONFIG)).rejects.toThrow(RegistrarResolutionException);
    await expect(createBlockchainClientFromRegistrar(BASE_CONFIG)).rejects.toThrow(`${ORG_NAME}.org`);
  });

  it('throws naming token-factory.contracts when the token factory is unset', async () => {
    mockRead.tokenFactory.mockResolvedValue(zeroAddress);

    await expect(createBlockchainClientFromRegistrar(BASE_CONFIG)).rejects.toThrow('token-factory.contracts');
  });

  it('throws naming wallet-factory.contracts when the wallet factory is unset', async () => {
    mockRead.walletFactory.mockResolvedValue(zeroAddress);

    await expect(createBlockchainClientFromRegistrar(BASE_CONFIG)).rejects.toThrow('wallet-factory.contracts');
  });

  it('normalises a reverting factory read into RegistrarResolutionException and preserves the cause', async () => {
    const revert = new Error('execution reverted: TokenFactory is not set');
    mockRead.tokenFactory.mockRejectedValue(revert);

    const error = await createBlockchainClientFromRegistrar(BASE_CONFIG).catch(e => e);
    expect(error).toBeInstanceOf(RegistrarResolutionException);
    expect((error as Error).cause).toBe(revert);
  });

  it('throws before any registrar read when registrarAddress is invalid', async () => {
    await expect(
      createBlockchainClientFromRegistrar({ ...BASE_CONFIG, registrarAddress: 'not-an-address' as Address }),
    ).rejects.toThrow(RegistrarResolutionException);
    expect(mockGetContract).not.toHaveBeenCalled();
  });
});
