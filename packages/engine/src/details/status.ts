// The details pane's closing note (F-713, UX-30): whether the workflow is valid for the Nextflow version, or how many
// problems it has. Suggestions are advice, not problems.

import type { Diagnostic } from "@nf-builder/lang-core";

export function detailsStatus(
  diagnostics: readonly Diagnostic[],
  version: string,
): { valid: boolean; text: string } {
  const n = diagnostics.filter((d) => d.severity !== "suggestion").length;
  return n === 0
    ? { valid: true, text: `Valid for Nextflow ${version}` }
    : { valid: false, text: `${n} problem${n === 1 ? "" : "s"}` };
}
