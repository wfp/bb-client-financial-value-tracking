import { Module } from '@nestjs/common';
import { ClusterCleanerService } from './cluster-cleaner.service';
import { BlockchainService } from './blockchain.service';

@Module({
    providers: [ClusterCleanerService, BlockchainService],
    exports: [ClusterCleanerService, BlockchainService],
})
export class BlockchainModule {}
