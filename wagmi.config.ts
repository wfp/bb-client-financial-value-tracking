import { defineConfig } from '@wagmi/cli';
import { foundry } from '@wagmi/cli/plugins';

export default defineConfig({
  out: 'src/abi/generated.ts',
  plugins: [
    foundry({
      // https://github.com/wfp/bb-contracts-financial-value-tracking
      project: "../bb-contracts-financial-value-tracking",
      include: [
        "SystemRegistrar.json",
        "SystemAccessControl.json",
        "OrganizationFactory.json",
        "Organization.json",
        "WalletFactory.json",
        "ProxyWallet.json",
        "TokenFactory.json",
        "BaseToken.json",
        "ExpiringToken.json",
        "UniqueToken.json",
      ]
    })
  ]
})
