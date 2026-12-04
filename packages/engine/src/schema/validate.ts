// The schema file's own diagnostics (F-602, FI-12): the 2020-12 meta-schema through the precompiled Ajv validator
// (QA-30 forbids runtime compilation), plus our checks for what nf-schema needs on top of it.
import type { Diagnostic, Range, TextEdit } from "@nf-builder/lang-core";
import { positionAt } from "../diagnostics/ranges";
import { SCHEMA_PATH } from "../diagnostics/schema";
import { validate2020 } from "../generated/json-schema-2020-12.js";
import type { SchemaDocument } from "./document";
import { insertMember, printJson, withEndings } from "./json-edit";
import {
  type JsonMember,
  type JsonObject,
  type JsonRange,
  nodeAt,
} from "./json-tree";
import type { SamplesheetDocument } from "./samplesheet-document";
import { valueFitsType } from "./types";
/** An offset pair as a diagnostic range (lines end at "\n"; columns count code points). */
export function rangeIn(text: string, r: JsonRange): Range {
  const from = positionAt(text, r.start);
  const to = positionAt(text, r.end);
  return {
    start: r.start,
    end: r.end,
    line: from.line,
    column: from.column,
    endLine: to.line,
    endColumn: to.column,
  };
}

/** The 2020-12 meta-schema and the `$schema` draft, for any schema file (the parts that are the same for both kinds). */
function metaDiagnostics(
  root: JsonObject,
  text: string,
  path: string,
  draft: SchemaDocument["draft"],
): Diagnostic[] {
  const out: Diagnostic[] = [];
  const add = (
    code: string,
    severity: Diagnostic["severity"],
    message: string,
    range: JsonRange,
  ) => out.push({ path, range: rangeIn(text, range), severity, message, code });
  // the 2020-12 meta-schema: one diagnostic per place, the most specific message
  const ok = validate2020(JSON.parse(text));
  if (!ok) {
    const byPath = new Map<string, { keyword: string; message: string }>();
    for (const e of validate2020.errors ?? []) {
      // the blank template (and the builder, after the last group goes) writes `"allOf": []`: the meta-schema's
      // minItems rejects it, but an empty list of groups is how nf-schema reads a pipeline with no params
      if (e.instancePath === "/allOf" && e.keyword === "minItems") continue;
      const known = byPath.get(e.instancePath);
      if (known && (!NOISE.has(known.keyword) || NOISE.has(e.keyword)))
        continue;
      byPath.set(e.instancePath, {
        keyword: e.keyword,
        message: e.message ?? "is invalid",
      });
    }
    for (const [pointer, e] of byPath) {
      const node = nodeAt(root, pointer);
      if (node === null) continue;
      const where = pointer === "" ? "The schema" : `\`${pointer}\``;
      add(
        "schema-invalid",
        "error",
        `${where} ${e.message} (JSON Schema 2020-12).`,
        node.range,
      );
    }
  }
  const schemaMember = root.members.find((m) => m.key === "$schema");
  if ((draft === "draft-07" || draft === "other") && schemaMember)
    add(
      "schema-draft",
      "warning",
      "nf-schema expects JSON Schema draft 2020-12 (`https://json-schema.org/draft/2020-12/schema`); this schema declares another draft.",
      schemaMember.valueRange,
    );
  return out;
}

const NOISE = new Set(["anyOf", "oneOf", "if", "$dynamicRef", "allOf"]);

export function validateSchema(
  doc: SchemaDocument,
  path: string = SCHEMA_PATH,
): Diagnostic[] {
  const { text } = doc;
  const at = (r: JsonRange) => rangeIn(text, r);
  const out: Diagnostic[] = [];
  const add = (
    code: string,
    severity: Diagnostic["severity"],
    message: string,
    range: JsonRange,
    fix?: Diagnostic["fix"],
  ) =>
    out.push({
      path,
      range: at(range),
      severity,
      message,
      code,
      ...(fix ? { fix } : {}),
    });

  if (doc.status === "invalid-json") {
    const offset = Math.min(doc.parseError?.offset ?? 0, text.length);
    add(
      "schema-json",
      "error",
      `${path} isn't valid JSON: ${doc.parseError?.message ?? "syntax error"}. Fix it in the Code view.`,
      { start: offset, end: Math.min(offset + 1, text.length) },
    );
    return out;
  }
  const root = doc.root;
  if (doc.status !== "ok" || root === null) {
    add("schema-json", "error", `${path} must hold a JSON object.`, {
      start: 0,
      end: text.length,
    });
    return out;
  }

  out.push(...metaDiagnostics(root, text, path, doc.draft));
  if (
    doc.draft !== "draft-07" &&
    doc.draft !== "other" &&
    doc.defsKey === "definitions" &&
    doc.groups.length > 0
  )
    add(
      "schema-draft",
      "warning",
      "`definitions` is the draft-07 spelling; nf-schema expects `$defs` with 2020-12.",
      root.members.find((m) => m.key === "definitions")?.keyRange ?? root.range,
    );

  for (const group of doc.groups)
    if (group.allOfIndex < 0)
      add(
        "schema-group-unused",
        "warning",
        `The group \`${group.key}\` isn't listed in \`allOf\`, so nf-schema ignores its params.`,
        group.member.keyRange,
        {
          title: `Add \`${group.key}\` to allOf`,
          path,
          edits: addGroupRef(doc, group.key),
        },
      );

  const seen = new Set<string>();
  for (const loc of doc.params) {
    if (seen.has(loc.name))
      add(
        "schema-duplicate",
        "warning",
        `\`${loc.name}\` is defined more than once in the schema.`,
        loc.member.keyRange,
      );
    seen.add(loc.name);
    const problem = defaultProblem(loc.row);
    if (problem === null) continue;
    const entry = loc.member.value;
    const dflt =
      entry.kind === "object"
        ? entry.members.find((m) => m.key === "default")
        : undefined;
    if (dflt)
      add(
        "schema-default",
        "warning",
        `The default of \`${loc.name}\` ${problem}.`,
        dflt.valueRange,
      );
  }
  return out;
}

/** What is wrong with a row's default, as a clause ("isn't an integer"); null when it fits. */
function defaultProblem(
  row: SchemaDocument["params"][number]["row"],
): string | null {
  const d = row.default;
  if (d === null || !row.editable) return null;
  const typeOk = valueFitsType(row.type, d);
  if (!typeOk)
    return `isn't ${/^[aeiou]/.test(row.type) ? "an" : "a"} ${row.type}`;
  if (row.enum !== null && !row.enum.includes(d))
    return "isn't one of its enum values";
  if (row.pattern !== "" && typeof d === "string") {
    try {
      if (!new RegExp(row.pattern, "u").test(d))
        return "doesn't match its pattern";
    } catch {
      // a pattern JavaScript can't compile isn't checked
    }
  }
  return null;
}

/** The edit that lists a group in the root `allOf`, creating the array when it has to. */
export function addGroupRef(doc: SchemaDocument, key: string): TextEdit[] {
  return groupRefEdits(doc, key).map((e) => ({
    ...e,
    text: withEndings(doc.text, e.text),
  }));
}

function groupRefEdits(doc: SchemaDocument, key: string): TextEdit[] {
  const root = doc.root;
  if (root === null) return [];
  const ref = { $ref: `#/${doc.defsKey}/${key}` };
  const allOf = root.members.find((m) => m.key === "allOf")?.value;
  const unit = root.unit;
  if (allOf?.kind !== "array") {
    const col = root.memberIndent ?? root.lineIndent + unit;
    return insertMember(
      root,
      root.members.length,
      "allOf",
      printJson([ref], unit, col),
    );
  }
  const text = doc.text;
  const indentOfLine = (offset: number) => {
    const start = text.lastIndexOf("\n", offset - 1) + 1;
    return /^[ \t]*/.exec(text.slice(start, offset))?.[0] ?? "";
  };
  const last = allOf.items.at(-1);
  if (last === undefined) {
    const inner = indentOfLine(allOf.range.start) + unit;
    const close = indentOfLine(allOf.range.start);
    return [
      {
        start: allOf.range.start,
        end: allOf.range.end,
        text: `[\n${inner}${printJson(ref, unit, inner)}\n${close}]`,
      },
    ];
  }
  const inner = indentOfLine(last.range.start);
  const multiline = text
    .slice(allOf.range.start, last.range.start)
    .includes("\n");
  return [
    {
      start: last.range.end,
      end: last.range.end,
      text: multiline
        ? `,\n${inner}${printJson(ref, unit, inner)}`
        : `, ${JSON.stringify(ref)}`,
    },
  ];
}

/**
 * A samplesheet schema's own checks (F-603, FI-13): the meta-schema, a column defined twice, a default that isn't of its
 * type, and the warning that nf-schema reads a samplesheet as an array of rows.
 */
export function validateSamplesheetSchema(
  doc: SamplesheetDocument,
  path: string,
): Diagnostic[] {
  const { text, root } = doc;
  const out: Diagnostic[] = [];
  const add = (
    code: string,
    severity: Diagnostic["severity"],
    message: string,
    range: JsonRange,
  ) => out.push({ path, range: rangeIn(text, range), severity, message, code });
  if (doc.status === "invalid-json") {
    const offset = Math.min(doc.parseError?.offset ?? 0, text.length);
    add(
      "schema-json",
      "error",
      `${path} isn't valid JSON: ${doc.parseError?.message ?? "syntax error"}. Fix it in the Code view.`,
      { start: offset, end: Math.min(offset + 1, text.length) },
    );
    return out;
  }
  if (doc.status === "not-object" || root === null) {
    add("schema-json", "error", `${path} must hold a JSON object.`, {
      start: 0,
      end: text.length,
    });
    return out;
  }
  out.push(...metaDiagnostics(root, text, path, doc.draft));
  if (doc.status === "not-array") {
    add(
      "samplesheet-not-array",
      "warning",
      "nf-schema reads a samplesheet as an array of rows: give this schema `type: array` and `items`.",
      root.members.find((m) => m.key === "type")?.valueRange ?? root.range,
    );
    return out;
  }
  const seen = new Set<string>();
  for (const loc of doc.columns) {
    if (seen.has(loc.name))
      add(
        "schema-duplicate",
        "warning",
        `\`${loc.name}\` is defined more than once in the schema.`,
        loc.member.keyRange,
      );
    seen.add(loc.name);
    const problem = defaultProblem(loc.column);
    const entry = loc.member.value;
    const dflt =
      problem !== null && entry.kind === "object"
        ? entry.members.find((m) => m.key === "default")
        : undefined;
    if (dflt)
      add(
        "schema-default",
        "warning",
        `The default of \`${loc.name}\` ${problem}.`,
        dflt.valueRange,
      );
  }
  return out;
}
