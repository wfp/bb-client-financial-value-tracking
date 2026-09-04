/**
 * Select tokens to satisfy a spend across a wallet's holdings.
 *
 *   tsx examples/token-selection.ts <beneficiaryWallet> <beneficiaryKey> <vendorWallet>
 *
 * When a wallet holds several tokens, the caller rarely wants to pick which ones
 * to spend by hand. Query the active holdings, let TokensForTransfer choose the
 * exact tokens and amounts for a target, then spend that selection.
 */

import 'dotenv/config';
import { randomBytes } from "crypto";
import type { Address, Hex } from 'viem';
import { createBlockchainClient, BigNumber, TokensForTransfer, ExpirationTokenTypes, Logger } from '@building-blocks/client-fvtt';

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

async function deployAndLoad(wallet: Address, amount: number): Promise<Address> {
  const now = new Date();
  const { address } = await client.tokens.deploy({
    category: CATEGORY,
    startDate: now,
    expireDate: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
  });
  await client.tokens.load({ token: address, wallets: [wallet], amounts: [new BigNumber(amount)] });
  return address;
}

async function main() {
  const [beneficiary, beneficiaryKey, vendor] = process.argv.slice(2) as [Address, Hex, Address];
  if (!beneficiary || !beneficiaryKey || !vendor) {
    throw new Error('usage: token-selection.ts <beneficiaryWallet> <beneficiaryKey> <vendorWallet>');
  }

  // Give the beneficiary two separate tokens so selection has a real choice.
  // Capture their addresses — the wallet may hold other FOOD tokens from prior
  // runs, and we want this example to select across exactly these two.
  const tokenA = await deployAndLoad(beneficiary, 30);
  const tokenB = await deployAndLoad(beneficiary, 40);
  const freshTokens = new Set<Address>([tokenA, tokenB]);

  // Read the individual active tokens the wallet holds, with balances, then
  // narrow to the two just created in case wallet not empty.
  const holdings = await client.query.tokenBalances({
    wallet: beneficiary,
    categories: [CATEGORY],
    expirationTokenType: ExpirationTokenTypes.active,
  });
  const allActive = holdings.find(h => h.category === CATEGORY)?.tokens ?? [];
  const available = allActive.filter(t => freshTokens.has(t.address));
  console.log('available:');
  for (const t of available) console.log(`  ${t.address}: ${t.balance.toString()}`);

  // Select tokens covering 50 — spans both holdings (30 fully + 20 of the 40).
  // The third argument is a priority list: tokens to draw from first; empty here.
  const target = new BigNumber(50);
  const selection = new TokensForTransfer().select(target, available, []);
  console.log(`selected for ${target.toString()}:`);
  for (const t of selection) console.log(`  ${t.address}: ${t.balance.toString()}`);

  // Spend exactly what was selected.
  const { onChainTxId } = await client.transfers.spend({
    privateKey: beneficiaryKey,
    sendWallet: beneficiary,
    receiveWallet: vendor,
    tokens: selection.map(t => t.address),
    amounts: selection.map(t => t.balance),
  });
  console.log(`spent ${target.toString()} across ${selection.length} token(s), txid ${onChainTxId}`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
