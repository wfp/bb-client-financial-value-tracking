import { Sequelize } from 'sequelize';
import { Injectable, Inject } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { from, interval, zip, Observable } from 'rxjs';
import { map, concatMap, filter, bufferCount, take, tap, reduce } from 'rxjs/operators';
import { AppLoggerService } from '../../app-logger/app-logger.service';
import { AppConfigService } from '../../app-config/app-config.service';
import { InjectClassicModel } from '../../app-config/database.providers';
import { classicModelsAliases } from '../../models';
import { VendorModel } from '../../models/vendor';
import { ClusterCleanerConfig, ClusterCleanerEvent, TokenClusterWithIndex } from './blockchain.interface';
import { ReceiptResult } from '../../blockchain/blockchain_api/api';
import { Beneficiary } from '../../models/beneficiary.entity';
import { BlockchainCleanedCluster, CLUSTER_CLEAN_SEQUENCE } from '../../models/blockchain-cleaned-cluster.entity';
import { SEQUELIZE } from '../../app-config/constants';

@Injectable()
export class ClusterCleanerService {
    constructor(
        private readonly logger: AppLoggerService,
        private readonly config: AppConfigService,
        @Inject(SEQUELIZE)
        private readonly sequelize: Sequelize,
        @InjectClassicModel(classicModelsAliases.Vendor)
        private readonly vendorRepository: VendorModel,
        @InjectModel(Beneficiary)
        private readonly beneficiaryRepository: typeof Beneficiary,
        @InjectModel(BlockchainCleanedCluster)
        private readonly blockchainCleanedClusterRepository: typeof BlockchainCleanedCluster
    ) {
        this.logger.setContext('cluster-cleaner');
    }

    public async cleanVendorsTokens(config: ClusterCleanerConfig): Promise<ReceiptResult[]> {
        const loggerMessage = 'cleanVendorTokens';

        this.logger.log(`${loggerMessage} with config`, {
            ...config,
        });
        const vendors = await this.vendorRepository.findAll();
        const vendorsBcAddresses = vendors.map((v) => v.blockchainAddress);

        const emptyTokenStream$ = await this.getEmptyTokenStream(vendorsBcAddresses, config);

        return this.getCleanTokensResult(emptyTokenStream$, loggerMessage);
    }

    public async cleanVendorsTokensDryRun(config: ClusterCleanerConfig): Promise<ClusterCleanerEvent[]> {
        const loggerMessage = 'cleanVendorTokensDryRun';

        this.logger.log(`${loggerMessage} with config`, {
            ...config,
        });
        const vendors = await this.vendorRepository.findAll();
        const vendorsBcAddresses = vendors.map((v) => v.blockchainAddress);

        const emptyTokenStream$ = await this.getEmptyTokenStream(vendorsBcAddresses, config);

        return this.getCleanTokensDryRunResult(emptyTokenStream$, loggerMessage);
    }

    public async cleanBeneficiariesTokens(
        beneficiariesIds: string[],
        config: ClusterCleanerConfig
    ): Promise<ReceiptResult[]> {
        const loggerMessage = 'cleanBeneficiariesTokens';

        this.logger.log(`${loggerMessage} with config`, {
            ...config,
        });
        const beneficiaries = await this.beneficiaryRepository.findAll({
            where: {
                id: beneficiariesIds,
            },
        });
        const beneficiariesBcAddresses = beneficiaries.map((b) => b.proxyContractAddress);

        const emptyTokenStream$ = await this.getEmptyTokenStream(beneficiariesBcAddresses, config);

        return this.getCleanTokensResult(emptyTokenStream$, loggerMessage);
    }

    public async cleanBeneficiariesTokensDryRun(
        beneficiariesIds: string[],
        config: ClusterCleanerConfig
    ): Promise<ClusterCleanerEvent[]> {
        const loggerMessage = 'cleanBeneficiariesTokensDryRun';

        this.logger.log(`${loggerMessage} with config`, {
            ...config,
        });
        const beneficiaries = await this.beneficiaryRepository.findAll({
            where: {
                id: beneficiariesIds,
            },
        });
        const beneficiariesBcAddresses = beneficiaries.map((b) => b.proxyContractAddress);

        const emptyTokenStream$ = await this.getEmptyTokenStream(beneficiariesBcAddresses, config);

        return this.getCleanTokensDryRunResult(emptyTokenStream$, loggerMessage);
    }

    public async getEmptyTokenStream(
        addresses: string[],
        config: ClusterCleanerConfig
    ): Promise<Observable<ClusterCleanerEvent>> {
        const allCategories = this.config.getAllCategories();
        const blockchainApi = this.config.prepareBlockchainApi();

        const fetchAccountTokenClustersInterval$ = interval(config.fetchInterval);
        const cleanAccountTokenClustersInterval$ = interval(config.cleanInterval);

        const prepareChunkStreamFromAccountTokenClusters = (accTokenClusters: {
            blockchainAddress: string;
            category: string;
            tokenClusters: TokenClusterWithIndex[];
        }) =>
            from(accTokenClusters.tokenClusters).pipe(
                filter((tc) => tc.balance.eq(0) && tc.validUntil < new Date()),
                map((tc) => ({
                    index: tc.index,
                    id: tc.id,
                })),
                bufferCount(config.chunkSize),
                map((clustersToClean) => ({
                    blockchainAddress: accTokenClusters.blockchainAddress,
                    category: accTokenClusters.category,
                    // sort by index asc to avoid blockchain error
                    clustersToClean: clustersToClean.sort((a, b) => a.index - b.index),
                }))
            );

        const emptyTokenClusters$ = zip(from(addresses), fetchAccountTokenClustersInterval$).pipe(
            map(([addresses]) => addresses),
            concatMap(async (blockchainAddress) => ({
                blockchainAddress,
                categories: allCategories,
                accountTokenClusters: await blockchainApi.getAccountTokenClusters(
                    blockchainAddress,
                    allCategories,
                    this.logger.getClassicLogger()
                ),
            })),
            concatMap(({ blockchainAddress, accountTokenClusters }) =>
                accountTokenClusters.map(({ tokenClusters, category }) => ({
                    blockchainAddress,
                    category,
                    tokenClusters: tokenClusters
                        .map((tc, index) => ({ ...tc, index }))
                        // starting from end to make sure indices will not change when clusters will be removed
                        .sort((a, b) => b.index - a.index) as TokenClusterWithIndex[],
                }))
            ),
            concatMap(prepareChunkStreamFromAccountTokenClusters)
        );

        return zip(emptyTokenClusters$, cleanAccountTokenClustersInterval$).pipe(
            map(([etc]) => etc),
            take(config.chunksLimit)
        );
    }

    public async getCleanTokensResult(
        emptyTokenStream$: Observable<ClusterCleanerEvent>,
        loggerMessage: string
    ): Promise<ReceiptResult[]> {
        const blockchainFacade = this.config.prepareBlockchainFacade();
        const runId = await this.getNewRunIdForCleanedCluster();

        return emptyTokenStream$
            .pipe(
                tap((event) => {
                    this.logger.log(`${loggerMessage} event`, event);
                }),
                concatMap(async (event) => {
                    const receiptResult = await blockchainFacade.cleanClusters(
                        event.blockchainAddress,
                        event.category,
                        event.clustersToClean,
                        this.logger.getClassicLogger()
                    );

                    await this.addInfoForCleanedClustersToDb(event, runId, false, JSON.stringify(receiptResult));

                    return receiptResult;
                }),
                reduce((acc, current): ReceiptResult[] => {
                    return [...acc, current];
                }, [])
            )
            .toPromise();
    }

    public async getCleanTokensDryRunResult(
        emptyTokenStream$: Observable<ClusterCleanerEvent>,
        loggerMessage: string
    ): Promise<ClusterCleanerEvent[]> {
        const runId = await this.getNewRunIdForCleanedCluster();

        return emptyTokenStream$
            .pipe(
                tap((event) => {
                    this.logger.log(`${loggerMessage} event`, event);
                }),
                concatMap(async (event) => {
                    await this.addInfoForCleanedClustersToDb(event, runId, true);
                    return event;
                }),
                reduce((acc, current): ClusterCleanerEvent[] => {
                    return [...acc, current];
                }, [])
            )
            .toPromise();
    }

    private async getNewRunIdForCleanedCluster(): Promise<number> {
        const dbRes = await this.sequelize.query(`
            SELECT nextval('${CLUSTER_CLEAN_SEQUENCE}');
        `);

        return dbRes[0][0]['nextval'];
    }

    private addInfoForCleanedClustersToDb(
        clusterCleanerEvent: ClusterCleanerEvent,
        runId: number,
        dryRun: boolean,
        receiptResult: string = null
    ) {
        return this.blockchainCleanedClusterRepository.create({
            runId: runId,
            dryRun: dryRun,
            clusters: clusterCleanerEvent.clustersToClean.map((c) => c.id),
            bcAddress: clusterCleanerEvent.blockchainAddress,
            category: clusterCleanerEvent.category,
            receiptResult: receiptResult,
        });
    }
}
