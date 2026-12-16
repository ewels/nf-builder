// The Changes tab's list (F-411, UX-63, ADR 0117 point 14): pure, so the order and the selection rule are tested without React (AR-31).

import type { ChangeList } from "@nf-builder/sources";

export type ChangeKind = "added" | "modified" | "deleted";

export interface ChangeEntry {
  readonly path: string;
  readonly change: ChangeKind;
}

/** The groups in the order both the push dialog and the Changes tab list them. */
export const GROUPS: readonly {
  readonly change: ChangeKind;
  readonly label: "Added" | "Modified" | "Deleted";
}[] = [
  { change: "added", label: "Added" },
  { change: "modified", label: "Modified" },
  { change: "deleted", label: "Deleted" },
];

/** Added, then modified, then deleted, each in list order; the layout sidecar (`managed`) never appears. */
export function changeEntries(list: ChangeList): readonly ChangeEntry[] {
  return GROUPS.flatMap(({ change }) =>
    list[change].map((path) => ({ path, change })),
  );
}

/** `wanted` with its current kind while it is still changed, else the first entry, else null. */
export function pickChange(
  list: ChangeList | null,
  wanted: string | null,
): ChangeEntry | null {
  if (list === null) return null;
  const entries = changeEntries(list);
  return entries.find((e) => e.path === wanted) ?? entries[0] ?? null;
}
