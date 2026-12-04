/** `--shard i/n` (1-based): this run takes every n-th item, so n runs together cover each item exactly once. */
export type Shard = { index: number; count: number };

export function parseShard(text: string): Shard {
  const match = /^(\d+)\/(\d+)$/.exec(text);
  const index = Number(match?.[1]);
  const count = Number(match?.[2]);
  if (!match || count < 1 || index < 1 || index > count)
    throw new Error(
      `--shard must be <i>/<n> with 1 <= i <= n, got ${JSON.stringify(text)}`,
    );
  return { index, count };
}

/** The items at positions i-1, i-1+n, i-1+2n, ...; all of them without a shard. */
export function inShard<T>(items: readonly T[], shard?: Shard): T[] {
  return shard === undefined
    ? [...items]
    : items.filter((_, position) => position % shard.count === shard.index - 1);
}
