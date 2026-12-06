// The outputs the process form keeps as written (F-710, UX-41).
import type { OutputRow } from "@nf-builder/lang-core";

/** The text of an output the form keeps as written: an unnamed `record(...)` or `tuple(...)`; null for a row it edits. */
export function keptOutput(row: OutputRow): string | null {
  if (row.fields || row.name !== "" || row.mode !== "expression") return null;
  return /^(record|tuple)\s*\(/.test(row.value) ? row.value : null;
}
