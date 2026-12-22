// The file each editor page works on, and which of the rail's pages are marked while theirs is missing (F-719, ADR 0131).
import { languageOf, METRO_MMD_PATH } from "@nf-builder/engine";
import type { Page } from "./page-store";

export const DOCS_WORKFLOW_PATH = ".github/workflows/docs.yml";
export const SAMPLESHEET_SCHEMA_PATH = "assets/schema_input.json";

export const PAGE_PATHS = {
  params: "nextflow_schema.json",
  samplesheets: SAMPLESHEET_SCHEMA_PATH,
  config: "nextflow.config",
  metro: METRO_MMD_PATH,
  docs: DOCS_WORKFLOW_PATH,
} as const;

/** Samplesheet and Config are never marked: a pipeline without either is complete. */
export function missingPages(
  files: readonly { readonly path: string }[],
): ReadonlySet<Page> {
  const paths = new Set(files.map((f) => f.path));
  return new Set(
    (["params", "metro", "docs"] as const).filter(
      (page) => !paths.has(PAGE_PATHS[page]),
    ),
  );
}

/** The page a path's editor is, as far as the name alone tells; a samplesheet schema takes the engine (ADR 0132). */
export function pageForPath(
  path: string,
): "params" | "metro" | "config" | null {
  if (path === PAGE_PATHS.params) return "params";
  if (path === PAGE_PATHS.metro) return "metro";
  return languageOf(path) === "config" ? "config" : null;
}

/** Where a file went when the change moved it or a folder above it (F-303). */
export function movedPath(
  path: string,
  moves: readonly { readonly from: string; readonly to: string }[],
): string {
  for (const m of moves) {
    if (path === m.from) return m.to;
    if (path.startsWith(`${m.from}/`))
      return `${m.to}${path.slice(m.from.length)}`;
  }
  return path;
}
