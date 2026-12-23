// The file each editor page works on, and which of the rail's pages are marked while theirs is missing (F-719, ADR 0131).
import { languageOf, METRO_MMD_PATH } from "@nf-builder/engine";
import { candidateMmds } from "../metro/metro-files";
import type { Page } from "./page-store";

export const PAGE_PATHS = {
  params: "nextflow_schema.json",
  samplesheets: "assets/schema_input.json",
  config: "nextflow.config",
  metro: METRO_MMD_PATH,
  docs: ".github/workflows/docs.yml",
} as const;

/**
 * Samplesheet and Config are never marked: a pipeline without either is complete. Metro map is marked while the project
 * has no map at all; `metroMaps` null means they aren't read yet, so any candidate by name counts.
 */
export function missingPages(
  files: readonly { readonly path: string }[],
  metroMaps: readonly string[] | null = null,
): ReadonlySet<Page> {
  const paths = new Set(files.map((f) => f.path));
  const missing = {
    params: !paths.has(PAGE_PATHS.params),
    metro: (metroMaps ?? candidateMmds(files)).length === 0,
    docs: !paths.has(PAGE_PATHS.docs),
  };
  return new Set(
    (["params", "metro", "docs"] as const).filter((page) => missing[page]),
  );
}

/** The page a path's editor is, as far as the name alone tells; a samplesheet schema takes the engine (ADR 0132). */
export function pageForPath(
  path: string,
  metroMaps: readonly string[] = [],
): "params" | "metro" | "config" | null {
  if (path === PAGE_PATHS.params) return "params";
  if (path === PAGE_PATHS.metro || metroMaps.includes(path)) return "metro";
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
