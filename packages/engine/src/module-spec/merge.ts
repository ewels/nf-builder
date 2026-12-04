// Carrying descriptions over from the old meta.yml (FI-21). `nextflow module spec` pairs old and new entries by position,
// so removing an input moves its description to the next one (docs/research/upstream-bugs.md 43). This pairs by name
// first and falls back to the same position only when that old entry's name isn't used by any new entry.
import type { GenParam } from "./from-script";
import type { SpecParam } from "./types";

export interface MergedParam {
  readonly name: string | null;
  /** The code's type, else the old file's; null when neither knows (written as a placeholder). */
  readonly type: string | null;
  readonly description: string | null;
  readonly pattern: string | null;
  /** The old entry it was paired with, for the printer to keep its source style. */
  readonly old: SpecParam | null;
  readonly components: readonly MergedParam[] | null;
}

const IDENTIFIER = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

const real = (value: string | null): string | null =>
  value === null || value.startsWith("TODO: Add") ? null : value;

export function mergeParams(
  generated: readonly GenParam[],
  old: readonly SpecParam[],
): MergedParam[] {
  const used = new Set<number>();
  const paired: (SpecParam | null)[] = generated.map(() => null);
  const isTuple = (p: { components: unknown }): boolean =>
    p.components !== null;
  generated.forEach((g, i) => {
    if (g.name === null || isTuple(g)) return;
    const j = old.findIndex(
      (o, k) => !used.has(k) && !isTuple(o) && o.name === g.name,
    );
    if (j < 0) return;
    used.add(j);
    paired[i] = old[j] as SpecParam;
  });
  const names = new Set(
    generated.flatMap((g) => (g.name === null ? [] : [g.name])),
  );
  generated.forEach((g, i) => {
    const o = old[i];
    if (paired[i] !== null || o === undefined || used.has(i)) return;
    if (isTuple(o) !== isTuple(g)) return;
    if (o.name !== null && names.has(o.name)) return;
    used.add(i);
    paired[i] = o;
  });
  return generated.map((g, i): MergedParam => {
    const o = paired[i] ?? null;
    // nf-core entries are keyed by a name; module spec copies the key into `name` even when it is a file pattern
    // (upstream bug 44). Here it is carried only when it is a valid name (a recorded deviation, ADR 0093).
    const carried =
      g.name === null && g.components === null && o?.name?.match(IDENTIFIER)
        ? o.name
        : null;
    return {
      name: g.name ?? carried,
      type: g.type ?? real(o?.type ?? null),
      description: real(o?.description ?? null),
      pattern: o?.pattern ?? null,
      old: o,
      components:
        g.components === null
          ? null
          : mergeParams(g.components, o?.components ?? []),
    };
  });
}
