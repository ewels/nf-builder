// A record type against its samplesheet schema (F-603, FI-13, ADR 0096): the fields of `Channel<R>`'s record and the
// columns of the schema it is linked to must say the same thing, or the pipeline reads rows the schema doesn't describe.
// Each finding carries the fix that makes the other side agree; a missing file has none, since a fix can't create one.
import type {
  Diagnostic,
  RecordDef,
  SamplesheetColumn,
  SamplesheetForm,
  SchemaOffer,
  ScriptSourceFile,
  TextEdit,
} from "@nf-builder/lang-core";
import { isIdentifier } from "../edit/names";
import type { RegistryFolder } from "../files/types";
import type { ProjectModel } from "../model/project";
import type { SamplesheetDocument } from "./samplesheet-document";
import type { SamplesheetLink } from "./samplesheet-links";
import { columnTypeOf, columnTypesAgree, nextflowTypeOf } from "./types";
import { rangeIn } from "./validate";
import { samplesheetEdits } from "./write";

export interface SamplesheetSyncResult {
  readonly byPath: Map<string, Diagnostic[]>;
  /** Per samplesheet schema: the record's fields that have no column, as the rows the builder can add. */
  readonly offers: Map<string, SchemaOffer[]>;
  /** Per linked param: how many findings its sheet and record have, a shared one counted for each. */
  readonly differences: Map<string, { warnings: number; suggestions: number }>;
}

const nullable = (type: string) => type.trim().endsWith("?");

/** The column a record field of this type gets. */
export function columnForField(
  name: string,
  typeText: string,
): SamplesheetColumn {
  const mapped = columnTypeOf(typeText);
  return {
    origin: null,
    name,
    type: mapped?.type ?? "string",
    default: null,
    description: "",
    helpText: "",
    enum: null,
    pattern: "",
    format: mapped?.format ?? "",
    required: !nullable(typeText),
    hidden: false,
    editable: true,
    exists: mapped?.format === "file-path",
    errorMessage: "",
  };
}

const typeLabel = (c: SamplesheetColumn): string =>
  c.type === "string" && c.format !== ""
    ? `a string (${c.format})`
    : `${/^[aeiou]/.test(c.type) ? "an" : "a"} ${c.type}`;

/** An edit that appends a field after the record's last one, on its own line; null when the layout has no such place. */
function addFieldEdit(
  file: ScriptSourceFile,
  def: RecordDef,
  field: string,
): TextEdit | null {
  const last = def.fields.at(-1);
  if (last === undefined) return null;
  const text = file.text;
  const lineEnd = text.indexOf("\n", last.range.end);
  const end = lineEnd < 0 ? text.length : lineEnd;
  const after = text.slice(last.range.end, end);
  // `}` on the line, or a block comment left open on it: a new line would land inside the comment or the record's end
  if (after.includes("}") || /\/\*(?![\s\S]*\*\/)/.test(after)) return null;
  const at = text[end - 1] === "\r" ? end - 1 : end;
  const lineStart = text.lastIndexOf("\n", last.range.start - 1) + 1;
  const indent = /^[ \t]*/.exec(text.slice(lineStart, last.range.start))?.[0];
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  return { start: at, end: at, text: `${eol}${indent ?? ""}${field}` };
}

export function samplesheetSync(input: {
  model: ProjectModel;
  links: readonly SamplesheetLink[];
  docs: ReadonlyMap<string, SamplesheetDocument>;
  schemaPath: string;
  registry?: readonly RegistryFolder[];
}): SamplesheetSyncResult {
  const { model, links, docs, schemaPath, registry } = input;
  const byPath = new Map<string, Diagnostic[]>();
  const offers = new Map<string, SchemaOffer[]>();
  const differences: SamplesheetSyncResult["differences"] = new Map();
  const seen = new Set<string>();
  let param = "";
  const push = (d: Diagnostic) => {
    if (d.code !== "samplesheet-schema-missing") {
      const count = differences.get(param) ?? { warnings: 0, suggestions: 0 };
      if (d.severity === "suggestion") count.suggestions++;
      else count.warnings++;
      differences.set(param, count);
    }
    const key = `${d.path}|${d.code}|${d.range.start}|${d.range.end}`;
    if (seen.has(key)) return;
    seen.add(key);
    const list = byPath.get(d.path) ?? [];
    list.push(d);
    byPath.set(d.path, list);
  };
  for (const link of links) {
    param = link.param;
    const sheetPath = link.schemaPath;
    const doc = docs.get(sheetPath);
    if (doc === undefined) {
      const exists = model.file(sheetPath) !== undefined;
      push({
        path: schemaPath,
        range: link.valueRange,
        severity: "warning",
        code: "samplesheet-schema-missing",
        message: `The samplesheet schema \`${sheetPath}\` of \`${link.param}\` ${exists ? "isn't a JSON samplesheet schema" : "doesn't exist in the project"}`,
      });
      continue;
    }
    const record = link.record;
    if (record === null || doc.status !== "ok" || doc.form === null) continue;
    const file = model.file(record.path)?.source;
    if (file?.language !== "nextflow") continue;
    const form: SamplesheetForm = doc.form;
    const editable = !registry?.some((f) =>
      record.path.startsWith(`${f.path}/`),
    );
    const slice = (r: { start: number; end: number }) =>
      file.text.slice(r.start, r.end);
    const columns = new Map(doc.columns.map((c) => [c.name, c] as const));
    const sheetFix = (title: string, next: SamplesheetForm) => {
      const edits = samplesheetEdits(doc, next);
      return edits.length === 0
        ? {}
        : { fix: { title, path: sheetPath, edits } };
    };
    const withRequired = (
      name: string,
      required: boolean,
    ): SamplesheetForm => ({
      columns: form.columns.map((c) =>
        c.name === name ? { ...c, required } : c,
      ),
    });

    for (const field of record.def.fields) {
      const name = field.name.name;
      if (field.type === null) continue;
      const typeText = slice(field.type.range);
      const loc = columns.get(name);
      if (loc === undefined) {
        const column = columnForField(name, typeText);
        const list = offers.get(sheetPath) ?? [];
        // two params may share the file and the record
        if (!list.some((o) => o.name === name))
          list.push({ name, entry: column, range: field.name.range });
        offers.set(sheetPath, list);
        push({
          path: record.path,
          range: field.name.range,
          severity: "warning",
          code: "samplesheet-missing-column",
          message: `\`${name}\` of ${record.name} has no column in ${sheetPath} -- add it so nf-schema validates and documents it`,
          ...sheetFix(`Add column \`${name}\` to ${sheetPath}`, {
            columns: [...form.columns, column],
          }),
        });
        continue;
      }
      const column = loc.column;
      if (!columnTypesAgree(typeText, column)) {
        const target = nextflowTypeOf(column);
        push({
          path: record.path,
          range: field.type.range,
          severity: "warning",
          code: "samplesheet-column-type",
          message: `\`${name}\` is ${typeText} in ${record.name} but ${typeLabel(column)} in ${sheetPath}`,
          ...(target !== null && editable
            ? {
                fix: {
                  title: `Change \`${name}\` to ${target}`,
                  path: record.path,
                  edits: [
                    {
                      ...field.type.range,
                      text: target + (nullable(typeText) ? "?" : ""),
                    },
                  ],
                },
              }
            : {}),
        });
      }
      if (!nullable(typeText) && !column.required)
        push({
          path: record.path,
          range: field.name.range,
          severity: "warning",
          code: "samplesheet-column-required",
          message: `\`${name}\` isn't optional in ${record.name} but its column is in ${sheetPath}: a row with an empty cell fails at run time`,
          ...sheetFix(
            `Make \`${name}\` required in ${sheetPath}`,
            withRequired(name, true),
          ),
        });
      else if (nullable(typeText) && column.required)
        push({
          path: record.path,
          range: field.name.range,
          severity: "suggestion",
          code: "samplesheet-column-required",
          message: `\`${name}\` is optional in ${record.name} but its column is required in ${sheetPath}`,
          ...sheetFix(
            `Make \`${name}\` optional in ${sheetPath}`,
            withRequired(name, false),
          ),
        });
    }

    const fields = new Set(record.def.fields.map((f) => f.name.name));
    for (const loc of doc.columns) {
      if (fields.has(loc.name)) continue;
      const type = nextflowTypeOf(loc.column);
      const edit =
        editable && type !== null && isIdentifier(loc.name)
          ? addFieldEdit(
              file,
              record.def,
              `${loc.name}: ${type}${loc.column.required ? "" : "?"}`,
            )
          : null;
      push({
        path: sheetPath,
        range: rangeIn(doc.text, loc.member.keyRange),
        severity: "suggestion",
        code: "samplesheet-extra-column",
        message: `The column \`${loc.name}\` of ${sheetPath} isn't a field of ${record.name}; Nextflow keeps it in the row, but code can't read it as a typed field`,
        ...(edit
          ? {
              fix: {
                title: `Add \`${loc.name}\` to the ${record.name} record`,
                path: record.path,
                edits: [edit],
              },
            }
          : {}),
      });
    }
  }
  return { byPath, offers, differences };
}
