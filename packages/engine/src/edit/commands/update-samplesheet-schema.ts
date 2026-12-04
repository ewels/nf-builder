// UpdateSamplesheetSchema (F-603, FI-13, AR-21): rewrites a samplesheet schema's columns from the builder's rows. Only
// the schema file changes: a column rename doesn't rewrite the record that matches it (ADR 0096).
import type { TextPatch, UpdateSamplesheetSchema } from "@nf-builder/lang-core";
import { readSamplesheetSchema } from "../../schema/samplesheet-document";
import { samplesheetEdits } from "../../schema/write";
import type { EditState } from "../apply";
import { EditRefusal } from "../refusal";

const NO_CHANGE = "There is nothing to change: the schema already matches.";

export function updateSamplesheetSchema(
  state: EditState,
  command: UpdateSamplesheetSchema,
): TextPatch[] {
  const { path, form } = command;
  const refuse = (why: string) => new EditRefusal("invalid", why, path);
  const file = state.model.file(path)?.source;
  if (file === undefined)
    throw refuse(`${path} doesn't exist. Nothing was changed.`);
  if (file.language !== "json")
    throw refuse(`${path} isn't a JSON file. Nothing was changed.`);
  const doc = readSamplesheetSchema(file.text);
  if (doc.status === "not-array")
    throw refuse(
      `${path} isn't a samplesheet schema: it needs \`type: array\` and an \`items\` object. Fix it in the Code view. Nothing was changed.`,
    );
  if (doc.status !== "ok")
    throw refuse("Fix the JSON in the Code view. Nothing was changed.");

  const inFile = (name: string): boolean =>
    doc.columns.filter((c) => c.name === name).length > 1;
  const names = new Set<string>();
  for (const column of form.columns) {
    if (column.name.trim() === "")
      throw refuse("A column needs a name. Nothing was changed.");
    if (names.has(column.name))
      throw refuse(
        inFile(column.name)
          ? `${column.name} appears twice in ${path} already. Fix it in the Code view. Nothing was changed.`
          : `${column.name} appears twice in the schema. Pick another name. Nothing was changed.`,
      );
    names.add(column.name);
  }
  const old = new Map<string, (typeof doc.columns)[number]["column"]>();
  for (const c of doc.columns) if (!old.has(c.name)) old.set(c.name, c.column);
  const origins = new Set<string>();
  for (const column of form.columns) {
    if (column.origin === null) continue;
    const was = old.get(column.origin);
    if (was === undefined)
      throw refuse(`${column.origin} isn't in ${path}. Nothing was changed.`);
    if (origins.has(column.origin))
      throw refuse(`${column.origin} appears twice. Nothing was changed.`);
    origins.add(column.origin);
    if (
      !was.editable &&
      JSON.stringify({ ...column, required: 0 }) !==
        JSON.stringify({ ...was, required: 0 })
    )
      throw refuse(
        `${column.origin} uses schema features the form can't edit (a type list, a $ref and the like). Edit it in the Code view. Nothing was changed.`,
      );
  }
  const edits = samplesheetEdits(doc, form);
  if (edits.length === 0) throw refuse(NO_CHANGE);
  return [{ kind: "edit", path, edits }];
}
