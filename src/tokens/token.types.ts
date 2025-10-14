import BigNumber from 'bignumber.js';
import { Address } from 'viem';

export type TokenMetadata = { symbol: string };

export interface TokenWithBalance {
    readonly address: Address;
    balance: BigNumber;
}

export interface TokenUsed {
    readonly address: Address;
    readonly balance: BigNumber;
    readonly productId?: number;
}

export class TokenContract {
    constructor(
        readonly address: string,
        readonly validFrom: Date,
        readonly validUntil: Date,
        readonly metadata: TokenMetadata
    ) {}
}

export interface TokenContractWithBalance extends TokenContract {
    balance: BigNumber;
}
