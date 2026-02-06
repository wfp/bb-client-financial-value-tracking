import { Module } from '@nestjs/common';

import { ClientService } from './infra/client.service';
import { WalletService } from './infra/wallet.service';
import { TokenService } from './infra/token.service';
import { OrganizationAbiService } from './abi/organization-abi.service';
import { WalletFactoryAbiService } from './abi/wallet-factory-abi.service';
import { ProxyWalletAbiService } from './abi/proxy-wallet-abi.service';
import { ParityAbiService } from './abi/parity-abi.service';
import { EthAbiService } from './abi/eth-abi.service';
import { BlockchainConfigService } from './infra/blockchain-config.service';
import { NonceService } from './infra/nonce.service';
import { UsedNonceService } from './infra/used-nonce.service';
import { BlockchainBeneficiaryService } from './domain/blockchain-beneficiary.service';
import { BlockchainVendorService } from './domain/blockchain-vendor.service';
import { BlockchainTopupService } from './domain/blockchain-topup.service';
import { TokenFactoryAbiService } from './abi/token-factory-abi.service';
import { BlockchainTransactionService } from './domain/blockchain-transaction.service';
import { BlockchainTokenService } from './domain/blockchain-token.service';
import { BlockchainBlockService } from './domain/blockchain-block.service';
import { ExpiringTokenAbiService } from './abi/expiring-token-abi.service';
import { CommonService } from './infra/common.service';
import { UserAccountService } from './infra/user-account.service';
import { OperationService } from './infra/operation.service';
import { ReceiptService } from './infra/receipt.service';
import { ErrorClassifierService } from './infra/error-classifier.service';
import { TransactionFailureLoggerService } from './infra/transaction-failure-logger.service';
import { BlockchainNetworkService } from './domain/blockchain-network.service';

@Module({
    providers: [
        ClientService,
        OperationService,
        ReceiptService,
        ErrorClassifierService,
        OrganizationAbiService,
        WalletFactoryAbiService,
        TokenFactoryAbiService,
        ProxyWalletAbiService,
        ExpiringTokenAbiService,
        ParityAbiService,
        EthAbiService,
        BlockchainConfigService,
        NonceService,
        UsedNonceService,
        WalletService,
        TokenService,
        CommonService,
        UserAccountService,
        TransactionFailureLoggerService,
        BlockchainBeneficiaryService,
        BlockchainVendorService,
        BlockchainTopupService,
        BlockchainTokenService,
        BlockchainBlockService,
        BlockchainTransactionService,
        BlockchainNetworkService,
    ],
    exports: [
        BlockchainBeneficiaryService,
        BlockchainTransactionService,
        BlockchainVendorService,
        BlockchainTopupService,
        BlockchainTokenService,
        BlockchainBlockService,
        BlockchainNetworkService,
    ],
})
export class BlockchainModule {}
