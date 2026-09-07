/**
 * Read basic network state — peer count and latest block.
 *
 *   tsx examples/network-info.ts
 *
 * Uses createBlockchainClient with contract addresses supplied directly, rather
 * than resolved from the registrar. Reads only — no key, no signing.
 */

import 'dotenv/config';
import { randomBytes } from "crypto";
import type { Address, Hex } from 'viem';
import { createBlockchainClient, type Logger } from '@building-blocks/client-fvtt';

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
  categoryToTokenId: { FOOD: 'FOOD-TOKEN-ID' },
  cryptoKey: process.env.CRYPTO_KEY! || `0x${randomBytes(32).toString('hex')}`,
  currency: { name: 'USD', fractionDigits: 2 },
}, { logger });

async function main() {
  const peerCount = await client.network.getPeerCount();
  const block = await client.network.getLatestBlock();

  console.log(`peers:        ${peerCount}`);
  console.log(`latest block: ${block.number}`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
