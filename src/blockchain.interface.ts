import { BigNumber } from '../../utils/bigNumber';

export interface ClusterCleanerConfig {
    fetchInterval: number;
    cleanInterval: number;
    chunkSize: number;
    chunksLimit: number;
}

export interface ClusterCleanerEvent {
    blockchainAddress: string;
    category: string;
    clustersToClean: {
        index: number;
        id: string;
    }[];
}

export interface TokenClusterWithIndex {
    id: string;
    index: number;
    validFrom: Date;
    validUntil: Date;
    balance: BigNumber;
    tokensCount: string;
    metadata: any;
}
