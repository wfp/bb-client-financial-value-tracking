/**
 * Fund a beneficiary and spend to a vendor — the full value cycle.
 *
 *   tsx examples/fund-and-spend.ts <beneficiaryWallet> <beneficiaryKey> <vendorWallet>
 */

import 'dotenv/config';
import { randomBytes } from "crypto";
import type { Address, Hex } from 'viem';
import { createBlockchainClient, BigNumber, type Logger } from '@building-blocks/client-fvtt';

const CATEGORY = 'FOOD';
const logger: Logger = {
  debug: console.debug,
  log: console.log,
  warn: console.warn,
  error: console.error,
}

const client = createBlockchainClient({
  nodeUrl: process.env.RPC_URL!,
  chainId: Number(process.env.CHAIN_ID!),
  deployerAuthorizedSecret: process.env.DEPLOYER_AUTHORIZED_SECRET! as Hex,
  organizationContractAddress: process.env.ORGANIZATION_CONTRACT_ADDRESS! as Address,
  walletFactoryContractAddress: process.env.WALLET_FACTORY_CONTRACT_ADDRESS! as Address,
  tokenFactoryContractAddress: process.env.TOKEN_FACTORY_CONTRACT_ADDRESS! as Address,
  categoryToTokenId: { [CATEGORY]: 'FOOD-TOKEN-ID' },
  cryptoKey: process.env.CRYPTO_KEY! || `0x${randomBytes(32).toString('hex')}`,
  currency: { name: 'USD', fractionDigits: 2 },
}, { logger });

async function categoryBalance(wallet: Address): Promise<string> {
  const balance = await client.query.balance({ wallet, categories: [CATEGORY] });
  const entry = balance.categories.find(c => c.category === CATEGORY);
  return (entry?.value ?? new BigNumber(0)).toString();
}

async function main() {
  const [beneficiary, beneficiaryKey, vendor] = process.argv.slice(2) as [Address, Hex, Address];
  if (!beneficiary || !beneficiaryKey || !vendor) {
    throw new Error('usage: fund-and-spend.ts <beneficiaryWallet> <beneficiaryKey> <vendorWallet>');
  }

  // Deploy a token valid from now for 30 days.
  const now = new Date();
  const { address: token } = await client.tokens.deploy({
    category: CATEGORY,
    startDate: now,
    expireDate: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
  });
  console.log(`deployed ${CATEGORY} token: ${token}`);
  console.log(`before:  beneficiary=${await categoryBalance(beneficiary)} vendor=${await categoryBalance(vendor)}`);

  // Mint 100 into the beneficiary wallet.
  await client.tokens.load({
    token,
    wallets: [beneficiary],
    amounts: [new BigNumber(100)],
  });
  console.log(`loaded:  beneficiary=${await categoryBalance(beneficiary)} vendor=${await categoryBalance(vendor)}`);

  // Beneficiary spends 25 to the vendor, signed with the beneficiary's key.
  const { onChainTxId } = await client.transfers.spend({
    privateKey: beneficiaryKey,
    sendWallet: beneficiary,
    receiveWallet: vendor,
    tokens: [token],
    amounts: [new BigNumber(25)],
  });
  console.log(`spent 25 (txid ${onChainTxId}): beneficiary=${await categoryBalance(beneficiary)} vendor=${await categoryBalance(vendor)}`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
