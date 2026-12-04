// UpdateDeclaration for a record (F-323, UX-41, AR-21): the form's fields become the record's fields. Unchanged rows keep
// their node and comments; a renamed or retyped one is rebuilt and carries its comments. A rename touches nothing else:
// `x.field` reads stay as they are (lint reports the ones on a value typed as the record).
import {
  type AstNode,
  type FieldProblem,
  NO_RANGE,
  type RecordDef,
  type RecordFieldRow,
  type RecordForm,
  type ScriptSourceFile,
  type TextPatch,
  type TypedName,
} from "@nf-builder/lang-core";
import { formChanged } from "../../form/form-diff";
import { recordForm } from "../../form/read-declarations";
import type { EditState } from "../apply";
import { isIdentifier } from "../names";
import { identifier } from "../nodes";
import { reprintDeclaration } from "../splice";
import { parseType } from "./take-emit";
import {
  carry,
  detach,
  invalidName,
  mergePatches,
  problem,
  refuse,
} from "./update-common";

const unchanged = (row: RecordFieldRow, was: RecordFieldRow | undefined) =>
  was !== undefined && was.name === row.name && was.type === row.type;

function checkForm(
  state: EditState,
  original: RecordForm,
  form: RecordForm,
): FieldProblem[] {
  const out: FieldProblem[] = [];
  const seen = new Set<string>();
  form.fields.forEach((row, i) => {
    const was = original.fields.find((f) => f.origin === row.origin);
    if (row.origin !== null && unchanged(row, was)) {
      seen.add(row.name);
      return;
    }
    if (!isIdentifier(row.name))
      out.push(problem("fields", i, "name", invalidName(row.name)));
    else if (seen.has(row.name))
      out.push(
        problem(
          "fields",
          i,
          "name",
          `Another field is already called ${row.name}.`,
        ),
      );
    seen.add(row.name);
    if (row.type.trim() === "")
      out.push(
        problem("fields", i, "type", "Enter a type, for example String."),
      );
    else if (parseType(state, row.type) === null)
      out.push(
        problem(
          "fields",
          i,
          "type",
          `"${row.type}" isn't a type Nextflow accepts here.`,
        ),
      );
  });
  return out;
}

export function updateRecord(
  state: EditState,
  path: string,
  file: ScriptSourceFile,
  d: RecordDef,
  form: RecordForm,
): TextPatch[] {
  const original = recordForm(file, d);
  // the name is not applied here: a rename is its own command (RenameDeclaration)
  const wanted: RecordForm = { ...form, name: original.name };
  if (!formChanged(original, wanted)) return [];
  const checked = checkForm(state, original, wanted);
  if (checked.length > 0) refuse(checked, path);

  const fields = wanted.fields.map((row): TypedName => {
    const item = row.origin === null ? undefined : d.fields[row.origin];
    const was = original.fields.find((f) => f.origin === row.origin);
    if (item && unchanged(row, was)) return item;
    const next: TypedName = {
      kind: "TypedName",
      name: identifier(row.name),
      type: parseType(state, row.type),
      range: NO_RANGE,
    };
    return item ? carry(detach(next), item) : next;
  });
  const kept = new Set(wanted.fields.map((f) => f.origin));
  const removed: AstNode[] = d.fields.filter((_, i) => !kept.has(i));
  const edit = reprintDeclaration(
    file,
    d,
    { ...d, fields },
    state.parser.printer,
    removed,
  );
  return mergePatches([{ path, edit }]);
}
