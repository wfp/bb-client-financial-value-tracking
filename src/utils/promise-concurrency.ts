// this replaces the bluebird promiseConcurrency dependency which was
// only used in one location: `blockchain-token.domain.ts`

export async function mapLimit<T, R>(
  arr: T[],
  iterator: (item: T) => Promise<R>,
  limit: number
): Promise<R[]> {
  const results: R[] = [];
  const toIterate = arr.entries();

  async function worker() {
    for (const [index, item] of toIterate) {
      results[index] = await iterator(item);
    }
  }

  const workers = Array.from({ length: Math.min(limit, arr.length) }, worker);
  await Promise.all(workers);

  return results;
}
