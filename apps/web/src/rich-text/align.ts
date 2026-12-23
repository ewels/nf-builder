// F-726: which current block is which original one, so unchanged ones keep their bytes.
import type { Node } from "prosemirror-model";

/** Above this the table costs too much; the middle blocks then pair by place alone. */
const MAX_CELLS = 250_000;

/** For each current node the index of an equal original one, or -1: common prefix, common suffix, then LCS. */
export function align(
  current: readonly Node[],
  original: readonly Node[],
): number[] {
  const pair = new Array<number>(current.length).fill(-1);
  const same = (i: number, j: number) =>
    (current[i] as Node).eq(original[j] as Node);
  let p = 0;
  while (p < current.length && p < original.length && same(p, p)) {
    pair[p] = p;
    p++;
  }
  let a = current.length;
  let b = original.length;
  while (a > p && b > p && same(a - 1, b - 1)) {
    a--;
    b--;
    pair[a] = b;
  }
  const m = a - p;
  const n = b - p;
  if (m && n && m * n <= MAX_CELLS) {
    const table = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));
    const at = (i: number, j: number) => table[i]?.[j] ?? 0;
    for (let i = m - 1; i >= 0; i--) {
      const row = table[i] as Uint32Array;
      for (let j = n - 1; j >= 0; j--)
        row[j] = same(p + i, p + j)
          ? at(i + 1, j + 1) + 1
          : Math.max(at(i + 1, j), at(i, j + 1));
    }
    for (let i = 0, j = 0; i < m && j < n; ) {
      if (same(p + i, p + j)) {
        pair[p + i] = p + j;
        i++;
        j++;
      } else if (at(i + 1, j) >= at(i, j + 1)) i++;
      else j++;
    }
  }
  return pair;
}

/** How much two blocks' texts share: their common start and common end. */
function shared(a: Node, b: Node): number {
  const x = a.textContent;
  const y = b.textContent;
  const most = Math.min(x.length, y.length);
  let s = 0;
  while (s < most && x[s] === y[s]) s++;
  let e = 0;
  while (e < most - s && x[x.length - 1 - e] === y[y.length - 1 - e]) e++;
  return s + e;
}

/**
 * Pairs two runs of different lengths, in order: blocks of one type, taking the most shared text. A pair counts even
 * when nothing is shared, so an edited block still has its original.
 */
function pairRuns(
  current: readonly Node[],
  original: readonly Node[],
): number[] {
  const m = current.length;
  const n = original.length;
  const pair = new Array<number>(m).fill(-1);
  if (!m || !n || m * n > MAX_CELLS) return pair;
  const score = current.map((a) =>
    original.map((b) => (a.type === b.type ? shared(a, b) + 1 : 0)),
  );
  const table = Array.from({ length: m + 1 }, () => new Float64Array(n + 1));
  const at = (i: number, j: number) => table[i]?.[j] ?? 0;
  const paired = (i: number, j: number) => {
    const s = score[i]?.[j] ?? 0;
    return s ? s + at(i + 1, j + 1) : -1;
  };
  for (let i = m - 1; i >= 0; i--)
    for (let j = n - 1; j >= 0; j--)
      (table[i] as Float64Array)[j] = Math.max(
        paired(i, j),
        at(i + 1, j),
        at(i, j + 1),
      );
  for (let i = 0, j = 0; i < m && j < n; ) {
    if (paired(i, j) === at(i, j)) pair[i++] = j++;
    else if (at(i + 1, j) === at(i, j)) i++;
    else j++;
  }
  return pair;
}

/**
 * As `pair`, and in each unmatched run the blocks are paired with those of the original run in the same place: one to
 * one when the runs are as long, else by shared text.
 */
export function partners(
  pair: readonly number[],
  current: readonly Node[],
  original: readonly Node[],
): number[] {
  const from = [...pair];
  for (let i = 0; i < pair.length; ) {
    if ((pair[i] as number) >= 0) {
      i++;
      continue;
    }
    let k = i;
    while (k < pair.length && (pair[k] as number) < 0) k++;
    const low = i === 0 ? 0 : (pair[i - 1] as number) + 1;
    const high = k === pair.length ? original.length : (pair[k] as number);
    if (high - low === k - i) for (let q = i; q < k; q++) from[q] = low + q - i;
    else
      pairRuns(current.slice(i, k), original.slice(low, high)).forEach(
        (j, q) => {
          if (j >= 0) from[i + q] = low + j;
        },
      );
    i = k;
  }
  return from;
}
