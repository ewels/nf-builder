// F-726, UX-85: two editors of one file, each with an edit the other hasn't seen. Pure, with no editor imports.

/** The one span of `base` that `changed` replaces, and with what. */
export function changedSpan(base: string, changed: string) {
  let start = 0;
  while (
    start < base.length &&
    start < changed.length &&
    base[start] === changed[start]
  )
    start++;
  let tail = 0;
  while (
    tail < base.length - start &&
    tail < changed.length - start &&
    base[base.length - 1 - tail] === changed[changed.length - 1 - tail]
  )
    tail++;
  return {
    start,
    end: base.length - tail,
    text: changed.slice(start, changed.length - tail),
  };
}

/** `base` with both edits made, or null when they touch the same place. */
export function mergeText(
  base: string,
  mine: string,
  theirs: string,
): string | null {
  if (mine === base) return theirs;
  if (theirs === base || theirs === mine) return mine;
  const a = changedSpan(base, mine);
  const b = changedSpan(base, theirs);
  if (a.start === b.start) return null;
  const [first, second] = a.start < b.start ? [a, b] : [b, a];
  if (first.end > second.start) return null;
  return (
    base.slice(0, first.start) +
    first.text +
    base.slice(first.end, second.start) +
    second.text +
    base.slice(second.end)
  );
}
