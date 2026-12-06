// The labels a `label` directive can reuse (F-711, UX-41): the ones the project's processes carry and the ones its
// `withLabel:` selectors name, sorted. A selector pattern that isn't a plain label (a regular expression) is left out.
import type { ProcessUses } from "../config/types";

const SELECTOR = /withLabel\s*:\s*(?:'([^']*)'|"([^"]*)"|([A-Za-z0-9_.-]+))/g;
const PLAIN = /^[A-Za-z0-9_.-]+$/;

export function collectLabels(
  uses: ProcessUses,
  configTexts: readonly string[],
): string[] {
  const labels = new Set<string>();
  for (const use of uses.uses)
    for (const label of use.labels) labels.add(label);
  for (const text of configTexts)
    for (const match of text.matchAll(SELECTOR)) {
      const pattern = (match[1] ?? match[2] ?? match[3] ?? "").trim();
      if (PLAIN.test(pattern)) labels.add(pattern);
    }
  return [...labels].sort();
}
