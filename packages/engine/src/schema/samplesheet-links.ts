// Which record type a samplesheet schema describes (F-603, FI-13, ADR 0096): a param of the entry script's params block
// typed `Channel<R>` whose `nextflow_schema.json` entry has a `schema` key names the samplesheet schema, and `R` is the
// record that matches it. The key is read as a path from the project root, like nf-schema's own example.
import type {
  Param,
  ParamsBlock,
  Range,
  RecordDef,
  ScriptSourceFile,
} from "@nf-builder/lang-core";
import { SCHEMA_PATH } from "../diagnostics/schema";
import { isManagedPath } from "../files/paths";
import { pipelineFolders } from "../files/pipelines";
import type { RegistryFolder } from "../files/types";
import type { ProjectModel } from "../model/project";
import { member, type SchemaDocument, stringOf } from "./document";
import {
  readSamplesheetSchema,
  type SamplesheetDocument,
} from "./samplesheet-document";
import { channelArgument } from "./types";
import { rangeIn } from "./validate";

/** Where a samplesheet schema lives when no param names it (the nf-core convention). */
export const DEFAULT_SAMPLESHEET = "assets/schema_input.json";

export interface SamplesheetLink {
  /** The param whose schema entry has the `schema` key. */
  readonly param: string;
  /** The samplesheet schema's project path. */
  readonly schemaPath: string;
  /** The `schema` value in `nextflow_schema.json`. */
  readonly valueRange: Range;
  /** The record the param's `Channel<R>` names; null for `Channel<Record>`, `Channel<Map>`, a Path and the like. */
  readonly record: {
    readonly name: string;
    readonly path: string;
    readonly def: RecordDef;
  } | null;
}

const documents = new WeakMap<object, SamplesheetDocument>();

/** A JSON file read as a samplesheet schema, once per parsed file (QA-04). */
export function samplesheetDocumentOf(source: {
  readonly text: string;
}): SamplesheetDocument {
  let doc = documents.get(source);
  if (doc === undefined) {
    doc = readSamplesheetSchema(source.text);
    documents.set(source, doc);
  }
  return doc;
}

/** The samplesheet schemas no param names, sorted by path: not nextflow_schema.json, nor a file of nf-builder, a registry module or an included pipeline (F-721). */
export function unlinkedSamplesheets(
  model: ProjectModel,
  linked: ReadonlySet<string>,
  registry: readonly RegistryFolder[],
): { path: string; doc: SamplesheetDocument }[] {
  const folders = [
    ...registry.map((f) => f.path),
    ...pipelineFolders(model),
  ].map((f) => `${f}/`);
  const out: { path: string; doc: SamplesheetDocument }[] = [];
  for (const path of model.paths()) {
    if (linked.has(path) || path === SCHEMA_PATH || isManagedPath(path))
      continue;
    const source = model.file(path)?.source;
    // the text test spares most JSON files a parse
    if (
      source?.language !== "json" ||
      !source.text.includes('"items"') ||
      !source.text.includes('"array"') ||
      folders.some((f) => path.startsWith(f))
    )
      continue;
    const doc = samplesheetDocumentOf(source);
    if (doc.status === "ok") out.push({ path, doc });
  }
  return out;
}

/** A `schema` value as a project path; null for an absolute path, a URL, a `..` segment or a `${}` placeholder. */
export function normaliseSchemaRef(value: string): string | null {
  const text = value.trim();
  if (text === "" || text.startsWith("/") || text.includes("${")) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(text) || text.includes("\\")) return null;
  const parts = text.split("/").filter((p) => p !== "" && p !== ".");
  if (parts.length === 0 || parts.includes("..")) return null;
  return parts.join("/");
}

/** The entry script's params block; null when it isn't a script that has one. */
export function entryParams(
  model: ProjectModel,
  entryPath: string,
): {
  readonly file: ScriptSourceFile;
  readonly params: readonly Param[];
} | null {
  const file = model.file(entryPath)?.source;
  if (file?.language !== "nextflow" || file.ast === null) return null;
  const block = file.ast.body.find(
    (i): i is ParamsBlock => i.kind === "ParamsBlock",
  );
  return block ? { file, params: block.params } : null;
}

/** The param's type as written; "" without one. */
export const typeTextOf = (
  block: ReturnType<typeof entryParams>,
  param: Param | undefined,
): string =>
  block && param?.type
    ? block.file.text.slice(param.type.range.start, param.type.range.end)
    : "";

/** The record `typeText` reads rows into: the `R` of `Channel<R>`, resolved through includes. */
export function recordForType(
  model: ProjectModel,
  entryPath: string,
  typeText: string,
): SamplesheetLink["record"] {
  const name = channelArgument(typeText);
  return name === null ? null : recordOf(model, entryPath, name);
}

/** A param whose schema entry has a string `schema` key, whatever it says. */
export interface SamplesheetRef {
  readonly param: string;
  readonly value: string;
  /** The project path; null when the value isn't one. */
  readonly schemaPath: string | null;
  readonly valueRange: Range;
  readonly record: SamplesheetLink["record"];
}

interface LinkInput {
  model: ProjectModel;
  entryPath: string;
  schema: SchemaDocument | null;
}

export function samplesheetRefs(input: LinkInput): SamplesheetRef[] {
  const { model, entryPath, schema } = input;
  if (schema === null || schema.status !== "ok") return [];
  const block = entryParams(model, entryPath);
  const out: SamplesheetRef[] = [];
  const seen = new Set<string>();
  for (const loc of schema.params) {
    if (seen.has(loc.name)) continue;
    const entry = loc.member.value;
    const ref = entry.kind === "object" ? member(entry, "schema") : undefined;
    const value = stringOf(ref?.value);
    if (ref === undefined || value === undefined) continue;
    seen.add(loc.name);
    const param = block?.params.find((p) => p.name.name === loc.name);
    out.push({
      param: loc.name,
      value,
      schemaPath: normaliseSchemaRef(value),
      valueRange: rangeIn(schema.text, ref.valueRange),
      record: recordForType(model, entryPath, typeTextOf(block, param)),
    });
  }
  return out;
}

/** The refs whose value is a project path, as links. */
export const linksOf = (refs: readonly SamplesheetRef[]): SamplesheetLink[] =>
  refs.flatMap(({ param, schemaPath, valueRange, record }) =>
    schemaPath === null ? [] : [{ param, schemaPath, valueRange, record }],
  );

function recordOf(
  model: ProjectModel,
  entryPath: string,
  name: string,
): SamplesheetLink["record"] {
  const binding = model.lookup(entryPath, name);
  if (binding === undefined) return null;
  if (binding.kind === "declaration")
    return binding.declaration.kind === "Record"
      ? { name, path: entryPath, def: binding.declaration }
      : null;
  const declaration = binding.entry.declaration;
  const target = binding.include.target;
  return declaration?.kind === "Record" && target.kind === "file"
    ? { name, path: target.path, def: declaration }
    : null;
}

/** The samplesheet schemas that exist, linked ones first (each once), then the conventional one. */
export function samplesheetPaths(
  links: readonly SamplesheetLink[],
  has: (path: string) => boolean,
): string[] {
  const out: string[] = [];
  for (const path of [...links.map((l) => l.schemaPath), DEFAULT_SAMPLESHEET])
    if (has(path) && !out.includes(path)) out.push(path);
  return out;
}
