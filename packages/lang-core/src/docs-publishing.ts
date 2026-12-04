// Planning for docs publishing (F-606, ADR 0095): pure, so scripts import it under Node. It decides which of the pack's
// docs files a project is missing and how README.md changes; it never overwrites an existing file (FI-43).

import type { DocsPublishing, TemplateFile } from "./templates.ts";

export const README_PATH = "README.md";

const SETUP = "Settings → Pages";

/** The line of `docs.readme` that contains "Settings → Pages"; a README that already holds it is left alone. */
export function pagesSetupLine(docs: DocsPublishing): string {
  const line = docs.readme.split("\n").find((l) => l.includes(SETUP));
  if (line === undefined) {
    throw new Error(`The docs-publishing README has no "${SETUP}" line`);
  }
  return line;
}

export interface DocsPublishingPlan {
  /** Missing docs files, plus README.md when absent. */
  readonly creates: readonly TemplateFile[];
  /** README.md with the section appended (a blank line first), or null. */
  readonly readme: TemplateFile | null;
  /** Docs paths that already exist, left as they are. */
  readonly kept: readonly string[];
}

const byPath = (a: TemplateFile, b: TemplateFile): number =>
  a.path < b.path ? -1 : a.path > b.path ? 1 : 0;

const appended = (existing: string, section: string): string => {
  const base = existing.replace(/\n*$/, "");
  return base === "" ? section : `${base}\n\n${section}`;
};

export function planDocsPublishing(
  read: (path: string) => string | undefined,
  docs: DocsPublishing,
): DocsPublishingPlan {
  const creates: TemplateFile[] = [];
  const kept: string[] = [];
  for (const file of docs.files) {
    if (read(file.path) === undefined) creates.push(file);
    else kept.push(file.path);
  }
  let readme: TemplateFile | null = null;
  const existing = read(README_PATH);
  if (existing === undefined) {
    creates.push({ path: README_PATH, text: docs.readme });
  } else if (!existing.includes(pagesSetupLine(docs))) {
    readme = { path: README_PATH, text: appended(existing, docs.readme) };
  }
  return {
    creates: creates.sort(byPath),
    readme,
    kept: kept.sort(),
  };
}

/** A template's files with the docs files added and the README section appended; sorted by path. */
export function withDocsPublishing(
  files: readonly TemplateFile[],
  docs: DocsPublishing,
): TemplateFile[] {
  const out = new Map(files.map((f) => [f.path, f] as const));
  for (const file of docs.files) out.set(file.path, file);
  const existing = out.get(README_PATH);
  out.set(README_PATH, {
    path: README_PATH,
    text:
      existing === undefined
        ? docs.readme
        : existing.text.includes(pagesSetupLine(docs))
          ? existing.text
          : appended(existing.text, docs.readme),
  });
  return [...out.values()].sort(byPath);
}
