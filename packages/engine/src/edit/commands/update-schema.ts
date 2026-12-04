// UpdateSchema (F-602, FI-10, FI-11, AR-21): rewrites the root nextflow_schema.json from the builder's form.
import type {
  SchemaParamRow,
  TextPatch,
  UpdateSchema,
} from "@nf-builder/lang-core";
import { SCHEMA_PATH } from "../../diagnostics/schema";
import { defaultWorkflowRef } from "../../navigation";
import { createProjector } from "../../projection/project";
import { readSchema } from "../../schema/document";
import { newSchemaText, schemaEdits } from "../../schema/write";
import type { EditState } from "../apply";
import { EditRefusal } from "../refusal";
import { paramRows, updateParams } from "./params-outputs";

const NO_CHANGE = "There is nothing to change: the schema already matches.";

export function updateSchema(
  state: EditState,
  command: UpdateSchema,
): TextPatch[] {
  const { path, form } = command;
  const refuse = (why: string) => new EditRefusal("invalid", why, path);
  if (path !== SCHEMA_PATH)
    throw refuse(
      `Only ${SCHEMA_PATH} at the project root has a schema form. Nothing was changed.`,
    );
  const rows = [...form.groups.flatMap((g) => g.params), ...form.ungrouped];
  const text = state.model.file(path)?.source.text;
  /** Whether the file itself already has `name` twice, so the form can't fix it. */
  const inFile = (name: string): boolean =>
    text !== undefined &&
    readSchema(text).params.filter((p) => p.name === name).length > 1;
  const names = new Set<string>();
  for (const row of rows) {
    if (row.name.trim() === "")
      throw refuse("A param needs a name. Nothing was changed.");
    if (names.has(row.name))
      throw refuse(
        inFile(row.name)
          ? `${row.name} appears twice in ${path} already. Fix it in the Code view. Nothing was changed.`
          : `${row.name} appears twice in the schema. Pick another name. Nothing was changed.`,
      );
    names.add(row.name);
  }
  const keys = new Set<string>();
  for (const g of form.groups) {
    if (g.key.trim() === "")
      throw refuse("A group needs a key. Nothing was changed.");
    if (keys.has(g.key))
      throw refuse(
        `The group key ${g.key} is used twice. Nothing was changed.`,
      );
    keys.add(g.key);
  }

  const file = state.model.file(path)?.source;
  if (file === undefined) {
    if (
      rows.some((r) => r.origin !== null) ||
      form.groups.some((g) => g.origin !== null)
    )
      throw refuse(
        `${path} doesn't exist, so no entry can have an origin. Nothing was changed.`,
      );
    return [{ kind: "create", path, text: newSchemaText(form) }];
  }
  if (file.language !== "json")
    throw refuse(`${path} isn't a JSON file. Nothing was changed.`);
  const doc = readSchema(file.text);
  if (doc.status !== "ok")
    throw refuse("Fix the JSON in the Code view. Nothing was changed.");

  const origins = new Set<string>();
  const old = new Map<string, SchemaParamRow>();
  for (const p of doc.params) if (!old.has(p.name)) old.set(p.name, p.row);
  for (const row of rows) {
    if (row.origin === null) continue;
    const was = old.get(row.origin);
    if (was === undefined)
      throw refuse(`${row.origin} isn't in ${path}. Nothing was changed.`);
    if (origins.has(row.origin))
      throw refuse(`${row.origin} appears twice. Nothing was changed.`);
    origins.add(row.origin);
    if (
      !was.editable &&
      JSON.stringify({ ...row, required: 0 }) !==
        JSON.stringify({ ...was, required: 0 })
    )
      throw refuse(
        `${row.origin} uses schema features the form can't edit (a type list, a $ref and the like). Edit it in the Code view. Nothing was changed.`,
      );
  }
  const groupKeys = new Set(doc.groups.map((g) => g.key));
  const seenGroups = new Set<string>();
  for (const g of form.groups) {
    if (g.origin === null) continue;
    if (!groupKeys.has(g.origin))
      throw refuse(
        `The group ${g.origin} isn't in ${path}. Nothing was changed.`,
      );
    if (seenGroups.has(g.origin))
      throw refuse(`The group ${g.origin} appears twice. Nothing was changed.`);
    seenGroups.add(g.origin);
  }

  const edits = schemaEdits(doc, form);
  if (edits.length === 0) throw refuse(NO_CHANGE);
  return [{ kind: "edit", path, edits }, ...renamedParams(state, rows)];
}

/**
 * A rename in the builder renames the params-block param of the same name too, with its reads and its config
 * assignments (FI-11, ADR 0092): one undo step, the same result as renaming from the params form.
 */
function renamedParams(
  state: EditState,
  rows: readonly SchemaParamRow[],
): TextPatch[] {
  const renames = new Map(
    rows.flatMap((r) =>
      r.origin !== null && r.origin !== r.name
        ? [[r.origin, r.name] as const]
        : [],
    ),
  );
  if (renames.size === 0) return [];
  const entry =
    defaultWorkflowRef(
      createProjector(state.model, state.catalogue).workflows(),
    )?.path ?? "main.nf";
  const file = state.model.file(entry)?.source;
  if (file?.language !== "nextflow" || file.ast === null) return [];
  const current = paramRows(file);
  if (!current.some((p) => renames.has(p.name))) return [];
  const params = current.map((p) => ({
    ...p,
    name: renames.get(p.name) ?? p.name,
  }));
  return updateParams(
    state,
    { kind: "updateParams", path: entry, params },
    { schema: false },
  );
}
