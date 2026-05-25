import { Injectable } from '@nestjs/common';

import { AppLoggerService } from '../../app-logger/app-logger.service';
import { InjectLogger } from '../../app-logger/app-logger.decorator';
import { TransactionTypes, TransactionType } from '../../../models/transaction.entity';

@Injectable()
export class TransactionFailureLoggerService {
    constructor(
        @InjectLogger(TransactionFailureLoggerService.name)
        private readonly appLoggerService: AppLoggerService
    ) {}

    logTransactionFailed(transactionType: TransactionType): void {
        const typeName = this.getTransactionTypeName(transactionType);
        this.appLoggerService.logOccurrence(`Blockchain${typeName}TransactionFailed`);
    }

    logTransactionFailedOnGasEstimate(transactionType: TransactionType): void {
        const typeName = this.getTransactionTypeName(transactionType);
        this.appLoggerService.logOccurrence(`Blockchain${typeName}TransactionFailedOnGasEstimate`);
    }

    private getTransactionTypeName(type: TransactionType): string {
        switch (type) {
            case TransactionTypes.topup:
                return 'Topup';
            case TransactionTypes.unload:
                return 'Unload';
            case TransactionTypes.reverse:
                return 'Reverse';
            case TransactionTypes.spendBalance:
                return 'Spend';
            case TransactionTypes.addVendorBalance:
                return 'AddVendorBalance';
            case TransactionTypes.reclaimBalance:
                return 'ReclaimBalance';
            default:
                return 'Unknown';
        }
    }
}
