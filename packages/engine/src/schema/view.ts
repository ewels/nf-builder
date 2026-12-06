// What the schema tab shows (F-602, FI-10 to FI-12): the form, the params the schema lacks, and the file's diagnostics.
import type {
  Diagnostic,
  SamplesheetLinkView,
  SchemaOffer,
  SchemaView,
} from "@nf-builder/lang-core";
import { SCHEMA_PATH } from "../diagnostics/schema";
import { readSchema } from "./document";
import { readSamplesheetSchema } from "./samplesheet-document";
import { rangeIn } from "./validate";

const PARAMS_MODE = {
  mode: "params",
  rows: null,
  link: null,
  meta: {},
} as const;

export function schemaView(input: {
  /** The file's text; null when there is no schema file. */
  readonly text: string | null;
  readonly offers: readonly SchemaOffer[];
  readonly diagnostics: readonly Diagnostic[];
  /** The params whose entry names a samplesheet schema, as param to path (F-603). */
  readonly samplesheets: Readonly<Record<string, string>>;
  /** The entry script that reads the params (F-715). */
  readonly usedBy: readonly string[];
}): SchemaView {
  const { text, offers, diagnostics, samplesheets, usedBy } = input;
  if (text === null)
    return {
      status: "missing",
      draft: null,
      form: { groups: [], ungrouped: [] },
      offers,
      diagnostics,
      ranges: {},
      ...PARAMS_MODE,
      samplesheets,
      usedBy,
    };
  const doc = readSchema(text);
  if (doc.status !== "ok")
    return {
      status: doc.status,
      draft: null,
      form: null,
      offers: [],
      diagnostics,
      ranges: {},
      ...PARAMS_MODE,
      samplesheets,
      usedBy,
    };
  const ranges: Record<string, ReturnType<typeof rangeIn>> = {};
  for (const loc of doc.params)
    if (!(loc.name in ranges))
      ranges[loc.name] = rangeIn(text, {
        start: loc.member.keyRange.start,
        end: loc.member.valueRange.end,
      });
  return {
    status: "ok",
    draft: doc.draft,
    form: doc.form,
    offers,
    diagnostics,
    ranges,
    ...PARAMS_MODE,
    samplesheets,
    usedBy,
  };
}

/** What the schema tab shows for a samplesheet schema (F-603, FI-13): its columns, the record it matches and the findings. */
export function samplesheetView(input: {
  readonly text: string;
  readonly link: SamplesheetLinkView | null;
  /** The record's fields that have no column. */
  readonly offers: readonly SchemaOffer[];
  readonly diagnostics: readonly Diagnostic[];
  /** The files that use the sheet (F-715). */
  readonly usedBy: readonly string[];
}): SchemaView {
  const { text, link, offers, diagnostics, usedBy } = input;
  const doc = readSamplesheetSchema(text);
  const base = {
    mode: "rows",
    form: null,
    link,
    samplesheets: {},
    diagnostics,
    usedBy,
  } as const;
  if (doc.status !== "ok")
    return {
      ...base,
      status: doc.status,
      draft: doc.draft,
      rows: null,
      offers: [],
      ranges: {},
      meta: {},
    };
  const ranges: Record<string, ReturnType<typeof rangeIn>> = {};
  for (const loc of doc.columns)
    if (!(loc.name in ranges))
      ranges[loc.name] = rangeIn(text, {
        start: loc.member.keyRange.start,
        end: loc.member.valueRange.end,
      });
  return {
    ...base,
    status: "ok",
    draft: doc.draft,
    rows: doc.form,
    offers,
    ranges,
    meta: doc.meta,
  };
}

/** Which builder a path opens in: the root schema's, a samplesheet schema's, or none (`sheets` are the existing samplesheet schemas). */
export function schemaKindOf(
  path: string,
  sheets: readonly string[],
): "params" | "rows" | null {
  if (path === SCHEMA_PATH) return "params";
  return sheets.includes(path) ? "rows" : null;
}
