// A line diff of two texts (F-712, FI-21, FI-52): the rows of a unified diff with the whole file shown, for the dialogs
// that confirm a regenerated file. Pure, so the main thread can import it (AR-31).

export interface DiffLine {
  readonly kind: "same" | "add" | "del";
  readonly text: string;
  /** The 1-based line in the old text; null for an added row. */
  readonly oldLine: number | null;
  /** The 1-based line in the new text; null for a removed row. */
  readonly newLine: number | null;
}

/** Splits at `\n` or `\r\n`; a final newline ends the last line instead of starting an empty one. */
function lines(text: string): string[] {
  if (text === "") return [];
  const parts = text.split(/\r?\n/);
  if (parts[parts.length - 1] === "") parts.pop();
  return parts;
}

/** The rows that turn `before` into `after`: same lines, then removed and added ones where they differ (a longest common subsequence of lines). */
export function lineDiff(before: string, after: string): readonly DiffLine[] {
  const a = lines(before);
  const b = lines(after);
  // trim the common head and tail so the table covers only the changed middle
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (
    tail < a.length - head &&
    tail < b.length - head &&
    a[a.length - 1 - tail] === b[b.length - 1 - tail]
  )
    tail++;
  const midA = a.slice(head, a.length - tail);
  const midB = b.slice(head, b.length - tail);
  const n = midA.length;
  const m = midB.length;
  // lcs[i][j]: the common length of midA[i..] and midB[j..]
  const lcs: Uint32Array[] = Array.from(
    { length: n + 1 },
    () => new Uint32Array(m + 1),
  );
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      (lcs[i] as Uint32Array)[j] =
        midA[i] === midB[j]
          ? ((lcs[i + 1] as Uint32Array)[j + 1] as number) + 1
          : Math.max(
              (lcs[i + 1] as Uint32Array)[j] as number,
              (lcs[i] as Uint32Array)[j + 1] as number,
            );
  const out: DiffLine[] = [];
  let oldLine = 1;
  let newLine = 1;
  const same = (text: string) =>
    out.push({ kind: "same", text, oldLine: oldLine++, newLine: newLine++ });
  for (let k = 0; k < head; k++) same(a[k] as string);
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && midA[i] === midB[j]) {
      same(midA[i] as string);
      i++;
      j++;
    } else if (
      i < n &&
      (j === m ||
        ((lcs[i + 1] as Uint32Array)[j] as number) >=
          ((lcs[i] as Uint32Array)[j + 1] as number))
    ) {
      out.push({
        kind: "del",
        text: midA[i] as string,
        oldLine: oldLine++,
        newLine: null,
      });
      i++;
    } else {
      out.push({
        kind: "add",
        text: midB[j] as string,
        oldLine: null,
        newLine: newLine++,
      });
      j++;
    }
  }
  for (let k = a.length - tail; k < a.length; k++) same(a[k] as string);
  return out;
}
