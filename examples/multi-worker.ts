/**
 * Multi-worker nonce + receipt coordination via ClientOptions strategies.
 *
 *   tsx examples/multi-worker.ts <wallet> [concurrency]
 *
 * When several workers share one authorised key, the chain-read nonce default is
 * unsafe: two workers can read the same nonce and collide. A NonceStrategy moves
 * nonce assignment to a single coordinator all workers reach; a ReceiptStrategy
 * lets them read receipts from a shared cache instead of each polling the chain.
 *
 * The coordinators below are backed by an in-memory Map, which only coordinates
 * within THIS process. That is sufficient to demonstrate the interfaces and the
 * atomic reserve-and-increment contract A real multi-worker deployment should
 * replace the Map with a shared store (a Postgres row lock, Redis, a dedicated
 * nonce service) reachable by every worker — the strategy interface stays
 * identical; only the storage changes.
 *
 * This script simulates workers as concurrent async tasks sharing one client.
 */

import 'dotenv/config';
import { randomBytes } from "crypto";
import { Mutex } from "async-mutex";

import { createPublicClient, http } from "viem";
import type { Address, Hash, Hex, TransactionReceipt } from 'viem';

import { createBlockchainClientFromRegistrar, BigNumber, type NonceStrategy, type ReceiptStrategy, type Logger } from '@building-blocks/client-fvtt';

const CATEGORY = 'FOOD';
const logger: Logger = {
  debug: console.debug,
  log: console.log,
  warn: console.warn,
  error: console.error,
}

class InMemoryNonceCoordinator implements NonceStrategy {
  private readonly counters = new Map<string, number>();
  private readonly blocked = new Map<string, string>();
  private readonly locks = new Map<string, Mutex>();

  constructor(private readonly seed: (address: Address) => Promise<number>) {}

  async getNextNonce(address: Address): Promise<number> {
    const key = address.toLowerCase();
    return this.lock(key).runExclusive(async () => {
      if (!this.counters.has(key)) this.counters.set(key, await this.seed(address));
      const nonce = this.counters.get(key)!;
      this.counters.set(key, nonce + 1);
      return nonce;
    });
  }

  async isAddressBlocked(address: Address): Promise<boolean> {
    return this.blocked.has(address.toLowerCase());
  }

  async onTransactionFailed(address: Address, reason: string): Promise<void> {
    this.blocked.set(address.toLowerCase(), reason);
    logger.warn?.(`nonce desync for ${address}: ${reason}`);
  }

  async deleteNonceRecord(address: Address): Promise<void> {
    const key = address.toLowerCase();
    this.counters.delete(key);
    this.blocked.delete(key);
  }

  private lock(key: string): Mutex {
    if (!this.locks.has(key)) this.locks.set(key, new Mutex());
    return this.locks.get(key)!;
  }
}

class InMemoryReceiptCache implements ReceiptStrategy {
  private readonly receipts = new Map<Hash, TransactionReceipt>();

  constructor(private readonly await_: (hash: Hash) => Promise<TransactionReceipt | null>) {}

  async getTransactionReceipt(hash: Hash): Promise<TransactionReceipt | null> {
    const cached = this.receipts.get(hash);
    if (cached) return cached;
    // No observer populates the cache here, so the miss path waits for the
    // receipt itself. A production cache fed by a block observer would expect a
    // hit and could skip the wait.
    const receipt = await this.await_(hash);
    if (receipt) this.receipts.set(hash, receipt);
    return receipt;
  }
}

async function main() {
  const [wallet, concurrencyArg] = process.argv.slice(2) as [Address, string?];
  if (!wallet) {
    throw new Error('usage: multi-worker.ts <wallet> [concurrency]');
  }
  const concurrency = Number(concurrencyArg ?? 4);

  const publicClient = createPublicClient({ transport: http(process.env.RPC_URL!) });
  // simulates an external nonce manager such as a database
  const nonceStrategy = new InMemoryNonceCoordinator(
    async (address) => Number(await publicClient.getTransactionCount({ address })),
  );
  // simulates an external receipt resolver
  const receiptStrategy = new InMemoryReceiptCache(
    async (hash) => publicClient.waitForTransactionReceipt({ hash }).catch(() => null),
  );

  const client = await createBlockchainClientFromRegistrar({
    nodeUrl: process.env.RPC_URL!,
    chainId: Number(process.env.CHAIN_ID!),
    deployerAuthorizedSecret: process.env.DEPLOYER_AUTHORIZED_SECRET! as Hex,
    registrarAddress: process.env.REGISTRAR_ADDRESS! as Address,
    organizationName: process.env.ORGANIZATION_NAME!,
    categoryToTokenId: { [CATEGORY]: 'FOOD-TOKEN-ID' },
    cryptoKey: process.env.CRYPTO_KEY! || `0x${randomBytes(32).toString('hex')}`,
    currency: { name: 'USD', fractionDigits: 2 },
  }, { nonceStrategy, receiptStrategy, logger });

  const now = new Date();
  const { address: token } = await client.tokens.deploy({
    category: CATEGORY,
    startDate: now,
    expireDate: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
  });
  console.log(`deployed ${CATEGORY} token: ${token}`);

  // Fire `concurrency` loads at once from one shared key. Every write draws its
  // nonce from the single coordinator, so the concurrent submissions get distinct
  // sequential nonces instead of colliding.
  const results = await Promise.allSettled(
    Array.from({ length: concurrency }, (_, i) =>
      client.tokens.load({ token, wallets: [wallet], amounts: [new BigNumber(i + 1)] }),
    ),
  );

  results.forEach((r, i) => {
    if (r.status === 'fulfilled') {
      console.log(`worker ${i}: mined hash=${r.value.hash}`);
    } else {
      console.log(`worker ${i}: failed ${r.reason}`);
    }
  });

  const succeeded = results.filter(r => r.status === 'fulfilled').length;
  console.log(`${succeeded}/${concurrency} loads mined without nonce collision`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
