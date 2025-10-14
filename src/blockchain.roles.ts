import { keccak256, toHex } from 'viem';

export type DomainRole = 'vendor' | 'beneficiary' | 'orgAdmin' | 'userAdmin';

export function roleHash(role: DomainRole): `0x${string}` {
    return keccak256(toHex(role)) as `0x${string}`;
}

export enum BlockchainRoles {
    vendor = 'VENDOR',
    beneficiary = 'BENEFICIARY',
}
