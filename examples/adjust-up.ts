/**
 * Adjust up a spend — move additional value in the original direction.
 *
 *   tsx examples/adjust-up.ts <beneficiaryWallet> <beneficiaryKey> <vendorWallet>
 *
 * An adjust-up corrects an underpayment: an admin-signed adjust against the
 * spend's on-chain txid, with a POSITIVE amount and the same from/to as the
 * original spend. It is the reverse.ts example with the sign flipped — the
 * value moves further along the from -> to axis instead of back.
 */

import 'dotenv/config';
import { randomBytes } from "crypto";
import type { Address, Hex } from 'viem';
import { createBlockchainClient, BigNumber, type Logger } from '@building-blocks/client-fvtt';

const CATEGORY = 'FOOD';
const logger: Logger = {
  // debug: console.debug,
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
  return (balance.categories.find(c => c.category === CATEGORY)?.value ?? new BigNumber(0)).toString();
}

async function main() {
  const [beneficiary, beneficiaryKey, vendor] = process.argv.slice(2) as [Address, Hex, Address];
  if (!beneficiary || !beneficiaryKey || !vendor) {
    throw new Error('usage: adjust-up.ts <beneficiaryWallet> <beneficiaryKey> <vendorWallet>');
  }

  const now = new Date();
  const { address: token } = await client.tokens.deploy({
    category: CATEGORY,
    startDate: now,
    expireDate: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
  });
  await client.tokens.load({ token, wallets: [beneficiary], amounts: [new BigNumber(100)] });
  console.log(`loaded:      beneficiary=${await categoryBalance(beneficiary)} vendor=${await categoryBalance(vendor)}`);

  // Spend 25 beneficiary -> vendor and keep the txid to adjust against.
  const { onChainTxId } = await client.transfers.spend({
    privateKey: beneficiaryKey,
    sendWallet: beneficiary,
    receiveWallet: vendor,
    tokens: [token],
    amounts: [new BigNumber(25)],
  });
  console.log(`spent 25 (txid ${onChainTxId}):      beneficiary=${await categoryBalance(beneficiary)} vendor=${await categoryBalance(vendor)}`);

  // Correct an underpayment: move a further 10 in the same direction. Same
  // from/to as the spend, positive amount.
  await client.transfers.adjust({
    transactionId: onChainTxId,
    from: beneficiary,
    to: vendor,
    tokens: [token],
    amounts: [new BigNumber(10)],
  });
  console.log(`adjusted +10 (txid ${onChainTxId}): beneficiary=${await categoryBalance(beneficiary)} vendor=${await categoryBalance(vendor)}`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
