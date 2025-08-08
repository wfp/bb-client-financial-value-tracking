import { Module } from '@nestjs/common';

import { BlockchainService } from './blockchain.service';
import { BlockchainArchiveService } from './blockchain-archive.service';

@Module({
    providers: [BlockchainService, BlockchainArchiveService],
    exports: [BlockchainService, BlockchainArchiveService],
})
export class BlockchainModule {}
