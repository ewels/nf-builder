// The labels a `label` directive can reuse (F-711, UX-41): the ones the project's processes carry and the ones its
// parsed `withLabel:` selectors name, sorted. A selector pattern that isn't a plain label (a regular expression) is left out.
import type { ConfigAst } from "@nf-builder/lang-core";
import type { ProcessUses } from "../config/types";

const PLAIN = /^[A-Za-z0-9_.-]+$/;

/** The targets of the `withLabel` selectors under `node`, however deeply nested in scopes and profiles. */
function selectorTargets(node: unknown, found: string[]): void {
  if (typeof node !== "object" || node === null) return;
  const item = node as {
    kind?: string;
    selector?: { name?: string };
    target?: { name?: string };
    statements?: readonly unknown[];
  };
  if (
    item.kind === "ConfigSelector" &&
    item.selector?.name === "withLabel" &&
    item.target?.name !== undefined
  )
    found.push(item.target.name.trim());
  for (const child of item.statements ?? []) selectorTargets(child, found);
}

export function collectLabels(
  uses: ProcessUses,
  configs: readonly (ConfigAst | null)[],
): string[] {
  const labels = new Set<string>();
  for (const use of uses.uses)
    for (const label of use.labels) labels.add(label);
  for (const ast of configs) {
    const found: string[] = [];
    selectorTargets(ast, found);
    for (const pattern of found) if (PLAIN.test(pattern)) labels.add(pattern);
  }
  return [...labels].sort();
}
