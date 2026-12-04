// Which record type a samplesheet schema describes (F-603, FI-13, ADR 0096): a param of the entry script's params block
// typed `Channel<R>` whose `nextflow_schema.json` entry has a `schema` key names the samplesheet schema, and `R` is the
// record that matches it. The key is read as a path from the project root, like nf-schema's own example.
import type { ParamsBlock, Range, RecordDef } from "@nf-builder/lang-core";
import type { ProjectModel } from "../model/project";
import { member, type SchemaDocument, stringOf } from "./document";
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

/** A `schema` value as a project path; null for an absolute path, a URL, a `..` segment or a `${}` placeholder. */
export function normaliseSchemaRef(value: string): string | null {
  const text = value.trim();
  if (text === "" || text.startsWith("/") || text.includes("${")) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(text) || text.includes("\\")) return null;
  const parts = text.split("/").filter((p) => p !== "" && p !== ".");
  if (parts.length === 0 || parts.includes("..")) return null;
  return parts.join("/");
}

/** The `R` of `Channel<R>`; null for any other type. */
function channelArgument(type: string): string | null {
  const m = /^Channel<\s*([A-Za-z_][A-Za-z0-9_]*)\s*>\??$/.exec(type.trim());
  return m?.[1] ?? null;
}

export function samplesheetLinks(input: {
  model: ProjectModel;
  entryPath: string;
  schema: SchemaDocument | null;
  schemaPath: string;
}): SamplesheetLink[] {
  const { model, entryPath, schema } = input;
  if (schema === null || schema.status !== "ok") return [];
  const file = model.file(entryPath)?.source;
  const block =
    file?.language === "nextflow" && file.ast !== null
      ? file.ast.body.find((i): i is ParamsBlock => i.kind === "ParamsBlock")
      : undefined;
  const out: SamplesheetLink[] = [];
  const seen = new Set<string>();
  for (const loc of schema.params) {
    if (seen.has(loc.name)) continue;
    const entry = loc.member.value;
    const ref = entry.kind === "object" ? member(entry, "schema") : undefined;
    const value = stringOf(ref?.value);
    if (ref === undefined || value === undefined) continue;
    const schemaPath = normaliseSchemaRef(value);
    if (schemaPath === null) continue;
    seen.add(loc.name);
    const param = block?.params.find((p) => p.name.name === loc.name);
    const typeText =
      param?.type && file?.language === "nextflow"
        ? file.text.slice(param.type.range.start, param.type.range.end)
        : "";
    const recordName = channelArgument(typeText);
    out.push({
      param: loc.name,
      schemaPath,
      valueRange: rangeIn(schema.text, ref.valueRange),
      record:
        recordName === null ? null : recordOf(model, entryPath, recordName),
    });
  }
  return out;
}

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
