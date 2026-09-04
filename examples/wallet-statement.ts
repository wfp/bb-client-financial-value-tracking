/**
 * Produce a full read-only statement for a wallet.
 *
 *   tsx examples/wallet-statement.ts <wallet>
 *
 * Composes the query namespace into one view: summed balance per category, the
 * same split by validity status, and the individual token holdings. Reads only
 * — no key, no signing.
 */

import 'dotenv/config';
import { randomBytes } from "crypto";
import type { Address, Hex } from 'viem';
import { createBlockchainClient, ExpirationTokenTypes, type Logger } from '@building-blocks/client-fvtt';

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

async function main() {
  const [wallet] = process.argv.slice(2) as [Address];
  if (!wallet) {
    throw new Error('usage: wallet-statement.ts <wallet>');
  }

  // Summed spendable balance per category.
  const balance = await client.query.balance({ wallet });
  console.log(`balance (${balance.status}):`);
  for (const c of balance.categories) console.log(`  ${c.category}: ${c.value.toString()}`);

  // The same balance split by validity status.
  const detailed = await client.query.balanceDetailed({ wallet });
  const line = (label: string, categories: { category: string; value: { toString(): string } }[]) =>
    `  ${label}: ${categories.map(c => `${c.category}=${c.value.toString()}`).join(', ') || '-'}`;
  console.log('by status:');
  console.log(line('active', detailed.active.categories));
  console.log(line('expired', detailed.expired.categories));
  console.log(line('future', detailed.future.categories));

  // The individual active token contracts held, with balances.
  const holdings = await client.query.tokenBalances({
    wallet,
    categories: [CATEGORY],
    expirationTokenType: ExpirationTokenTypes.active,
  });
  console.log('active holdings:');
  for (const group of holdings) {
    for (const token of group.tokens) {
      console.log(`  [${group.category}] ${token.metadata.symbol} ${token.address}: ${token.balance.toString()}`);
    }
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
