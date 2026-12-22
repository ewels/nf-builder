// The file each editor page works on, and which of the rail's pages are marked while theirs is missing (F-719, ADR 0131).
import { METRO_MMD_PATH } from "@nf-builder/engine";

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
export type MarkedPage = "params" | "metro" | "docs";

export function missingPages(
  files: readonly { readonly path: string }[],
): ReadonlySet<MarkedPage> {
  const paths = new Set(files.map((f) => f.path));
  return new Set(
    (["params", "metro", "docs"] as const).filter(
      (page) => !paths.has(PAGE_PATHS[page]),
    ),
  );
}
