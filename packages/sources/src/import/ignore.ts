import {
  ANY_FOLDER,
  type GlobTokens,
  globMatches,
  globTokens,
} from "@nf-builder/lang-core";
import type { IgnoreProblem } from "./types.ts";

export const DEFAULT_IGNORE = `# Run output and caches
work/
results/
null/
.nextflow*
.nf-test*
.lineage/
# Test data
/data/
/testing/
/test-datasets/
# Version control and system files
.git/
node_modules/
__MACOSX/
.DS_Store
`;

interface IgnoreRule {
  readonly line: number;
  readonly folderOnly: boolean;
  readonly tokens: GlobTokens;
}

export interface IgnoreList {
  readonly rules: readonly IgnoreRule[];
  readonly problems: readonly IgnoreProblem[];
}

function unsupported(text: string): string | null {
  if (text.startsWith("!")) return "Negated patterns (!) aren't supported.";
  if (text.includes("[")) return "Character classes ([ ]) aren't supported.";
  if (text.includes("\\")) return "Backslash escapes aren't supported.";
  return null;
}

export function parseIgnore(text: string): IgnoreList {
  const rules: IgnoreRule[] = [];
  const problems: IgnoreProblem[] = [];
  text.split(/\r\n|\r|\n/).forEach((raw, index) => {
    const line = index + 1;
    const trimmed = raw.trim();
    if (trimmed === "" || trimmed.startsWith("#")) return;
    const message = unsupported(trimmed);
    if (message !== null) {
      problems.push({ line, text: trimmed, message });
      return;
    }
    const folderOnly = trimmed.endsWith("/");
    const body = folderOnly ? trimmed.slice(0, -1) : trimmed;
    const anchored = body.includes("/");
    const pattern = body.startsWith("/") ? body.slice(1) : body;
    if (pattern === "") {
      problems.push({ line, text: trimmed, message: "The pattern is empty." });
      return;
    }
    const tokens = anchored
      ? globTokens(pattern)
      : [ANY_FOLDER, ...globTokens(pattern)];
    rules.push({ line, folderOnly, tokens });
  });
  return { rules, problems };
}

/** A path is ignored when a rule matches it or any folder above it. */
export function isIgnored(list: IgnoreList, path: string): boolean {
  const segments = path.split("/");
  for (let n = 1; n <= segments.length; n += 1) {
    const prefix = segments.slice(0, n).join("/");
    const isFolder = n < segments.length;
    for (const rule of list.rules) {
      if (rule.folderOnly && !isFolder) continue;
      if (globMatches(rule.tokens, prefix)) return true;
    }
  }
  return false;
}
