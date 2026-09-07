/**
 * Provision a wallet from scratch and print the inputs the funding examples need.
 *
 *   tsx examples/create-new-account.ts <beneficiary|vendor>
 *
 * The client resolves its contract addresses from the SystemRegistrar given only
 * the registrar address and the organisation name — the recommended way for a
 * network member to construct a client. Prints the deployed proxy wallet address
 * and the decrypted private key so the result can be fed straight into
 * fund-and-spend.ts and the adjust examples.
 */

import 'dotenv/config';
import { randomBytes } from "crypto";
import type { Address, Hex } from 'viem';
import { createBlockchainClientFromRegistrar, BlockchainRoles, decryptPrivateKey, Logger } from '@building-blocks/client-fvtt';

const CRYPTO_KEY = process.env.CRYPTO_KEY! || `0x${randomBytes(32).toString('hex')}`;

const logger: Logger = {
  debug: console.debug,
  log: console.log,
  warn: console.warn,
  error: console.error,
}

async function main() {
  const kind = process.argv[2];
  if (kind !== 'beneficiary' && kind !== 'vendor') {
    throw new Error('usage: create-new-account.ts <beneficiary|vendor>');
  }
  const role = kind === 'vendor' ? BlockchainRoles.vendor : BlockchainRoles.beneficiary;

  const client = await createBlockchainClientFromRegistrar({
    nodeUrl: process.env.RPC_URL!,
    chainId: Number(process.env.CHAIN_ID!),
    deployerAuthorizedSecret: process.env.DEPLOYER_AUTHORIZED_SECRET! as Hex,
    registrarAddress: process.env.REGISTRAR_ADDRESS! as Address,
    organizationName: process.env.ORGANIZATION_NAME!,
    categoryToTokenId: { FOOD: 'FOOD-TOKEN-ID' },
    cryptoKey: CRYPTO_KEY,
    currency: { name: 'USD', fractionDigits: 2 },
  }, { logger });

  // Off-chain: generate the keypair and encrypt the private key.
  const credentials = client.accounts.createCredentials();

  // On-chain: deploy the proxy wallet, authorize the key, assign the role.
  const result = await client.accounts.provision({
    blockchainAddress: credentials.blockchainAddress,
    role,
  });

  if (!result.walletAuthorization || !result.roleAssignment) {
    throw new Error(
      `provisioning incomplete for wallet ${result.wallet} — ` +
      `${!result.walletAuthorization ? 'authorization' : 'role assignment'} failed`
    );
  }

  // A real consumer stores the encrypted key + iv, then decrypts when it needs
  // to sign. The funding examples take this plaintext key directly.
  const privateKey = decryptPrivateKey({
    cryptoKey: CRYPTO_KEY,
    ciphertext: credentials.privateKeyEncrypted,
    iv: credentials.initializationVector,
  });

  console.log(`${kind} provisioned`);
  console.log(`  wallet:     ${result.wallet}`);
  console.log(`  address:    ${credentials.blockchainAddress}`);
  console.log(`  privateKey: ${privateKey}`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
