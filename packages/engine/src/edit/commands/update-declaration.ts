// UpdateDeclaration for a typed process (F-303, UX-41, UX-44, AR-21): the Configure form's rows become the declaration's
// parts. Unchanged rows keep their nodes and comments; new and changed rows are written as text, parsed by the pack and
// detached; the declaration is reprinted (LA-45) and refused if that would lose a comment. A workflow's form is applied by
// `update-workflow.ts` (F-316).
import {
  type AstNode,
  docTextProblem,
  type FieldProblem,
  type FormField,
  NO_RANGE,
  type ScriptSourceFile,
  type Section,
  type TextPatch,
  type TypedProcess,
  type TypedProcessForm,
  type UpdateDeclaration,
} from "@nf-builder/lang-core";
import { nextDoc } from "../../form/doc";
import { formChanged, inputOrigins } from "../../form/form-diff";
import { docComment, processForm } from "../../form/read-process";
import {
  FORM_PROCESS,
  formSource,
  type RowChanges,
  rowChanges,
} from "../../form/write-rows";
import type { EditState } from "../apply";
import { isIdentifier } from "../names";
import { EditRefusal } from "../refusal";
import { reprintDeclaration } from "../splice";
import {
  callSiteEdits,
  holder,
  invalidName,
  mergePatches,
  problem,
  rebuild,
  refuse,
  renameUses,
  swap,
} from "./update-common";
import { updateWorkflow } from "./update-workflow";

/** What can be said about the form without parsing it. */
function checkForm(
  form: TypedProcessForm,
  changes: RowChanges,
): FieldProblem[] {
  const out: FieldProblem[] = [];
  const seen = new Set<string>();
  const docProblem = docTextProblem(form.description, true);
  if (docProblem) out.push(problem("description", null, null, docProblem));
  form.inputs.forEach((row, i) => {
    const text =
      row.kind === "named" ? docTextProblem(row.description, false) : null;
    if (text) out.push(problem("inputs", i, "description", text));
  });
  form.outputs.forEach((row, i) => {
    const text = docTextProblem(row.description, false);
    if (text) out.push(problem("outputs", i, "description", text));
  });
  form.inputs.forEach((row, i) => {
    if (row.kind !== "named" || !changes.rows.inputs[i]) {
      if (row.kind === "named") seen.add(row.name);
      return;
    }
    if (!isIdentifier(row.name))
      out.push(problem("inputs", i, "name", invalidName(row.name)));
    else if (seen.has(row.name))
      out.push(
        problem(
          "inputs",
          i,
          "name",
          `Another input is already called ${row.name}.`,
        ),
      );
    seen.add(row.name);
    if (row.type.trim() === "")
      out.push(problem("inputs", i, "type", "Enter a type, for example Path"));
  });
  form.outputs.forEach((row, i) => {
    if (!changes.rows.outputs[i]) return;
    if (row.name === "" && form.outputs.length > 1)
      out.push(problem("outputs", i, "name", "Name this output."));
    else if (row.name !== "" && !isIdentifier(row.name))
      out.push(problem("outputs", i, "name", invalidName(row.name)));
    if (row.value.trim() === "")
      out.push(
        problem(
          "outputs",
          i,
          "value",
          row.mode === "expression"
            ? `Enter a value for ${row.name === "" ? "the output" : row.name}.`
            : row.mode === "string"
              ? "Enter a value"
              : "Enter a file name or pattern",
        ),
      );
  });
  form.directives.forEach((row, i) => {
    if (row.kind !== "named" || !changes.rows.directives[i]) return;
    if (!isIdentifier(row.name))
      out.push(
        problem(
          "directives",
          i,
          "name",
          `"${row.name}" isn't a valid directive name.`,
        ),
      );
    else if (row.args.trim() === "")
      out.push(
        problem(
          "directives",
          i,
          "args",
          row.mode === "string"
            ? "Enter a value"
            : `Enter a value for ${row.name}.`,
        ),
      );
  });
  form.stage.forEach((row, i) => {
    if (!changes.rows.stage[i]) return;
    if (!isIdentifier(row.directive))
      out.push(problem("stage", i, "directive", "Pick a stage directive."));
    else if (row.args.trim() === "")
      out.push(
        problem("stage", i, "args", `Enter a value for ${row.directive}.`),
      );
  });
  form.topics.forEach((row, i) => {
    if (row.kind !== "emit" || !changes.rows.topics[i]) return;
    if (row.value.trim() === "")
      out.push(
        problem(
          "topics",
          i,
          "value",
          row.mode === "string"
            ? "Enter a value"
            : "Enter a value for the topic.",
        ),
      );
    if (row.topic.trim() === "")
      out.push(problem("topics", i, "topic", "Enter a topic name."));
  });
  if (changes.script && form.script.text.trim() === "")
    out.push(problem("script", null, "text", "Enter the script."));
  if (changes.stub && form.stub !== null && form.stub.trim() === "")
    out.push(problem("stub", null, "text", "Enter the stub or remove it."));
  return out;
}

export function updateDeclaration(
  state: EditState,
  command: UpdateDeclaration,
): TextPatch[] {
  const { path, name, form } = command;
  const model = state.model.file(path);
  if (model?.source.language !== "nextflow")
    throw new EditRefusal("not-found", `There is no script ${path}.`, path);
  const found = model.declarations.get(name);
  if (!found)
    throw new EditRefusal(
      "not-found",
      `${path} doesn't declare ${name}.`,
      path,
    );
  const declaration = found.declaration;
  if (declaration.kind === "Unparsed")
    throw new EditRefusal(
      "invalid",
      `${name} has code that doesn't parse. Fix it in the Code tab before editing it here.`,
      path,
    );
  const file = model.source as ScriptSourceFile;
  if (declaration.kind === "Workflow" && form.kind === "workflow")
    return updateWorkflow(state, path, file, declaration, form);
  if (declaration.kind !== "Process" || !declaration.typed)
    throw new EditRefusal(
      "invalid",
      `${name} isn't a typed process or a workflow, so the form can't edit it.`,
      path,
    );
  if (form.kind !== "typedProcess")
    throw new EditRefusal(
      "invalid",
      "That form is not for a typed process.",
      path,
    );
  const process: TypedProcess = declaration;
  const original = processForm(file, process, state.catalogue);
  // the name is not applied here: a rename is its own command (RenameDeclaration)
  const wanted = { ...form, name: original.name };
  if (!formChanged(original, wanted)) return [];

  const changes = rowChanges(original, wanted);
  const checked = checkForm(wanted, changes);
  if (checked.length > 0) refuse(checked, path);

  const { text, lines } = formSource(wanted, changes);
  const parse = state.parser.parseScript(text);
  if (parse.problems.length > 0) {
    const fields: FieldProblem[] = [];
    for (const p of parse.problems) {
      // a problem often shows up on a later line (an unclosed bracket): the nearest row above it is the likeliest culprit
      let at = p.line;
      while (at > 0 && !lines.has(at)) at -= 1;
      const field = lines.get(at);
      if (field)
        fields.push({
          field: {
            ...field,
            part: field.part ?? partOf(field),
          },
          message: p.message,
        });
    }
    if (fields.length === 0)
      throw new EditRefusal(
        "invalid",
        `${parse.problems[0]?.message}. Nothing was changed.`,
        path,
      );
    refuse(fields, path);
  }
  const synthetic = parse.ast?.body.find(
    (i): i is TypedProcess =>
      i.kind === "Process" && i.name.name === FORM_PROCESS,
  );
  if (!synthetic)
    throw new EditRefusal(
      "internal",
      "The form didn't parse as a process.",
      path,
    );

  // an input renamed in the form is renamed in the rows the user didn't touch (F-303 point 4)
  const renames = new Map<string, string>();
  wanted.inputs.forEach((row, i) => {
    if (row.kind !== "named" || row.origin === null || !changes.rows.inputs[i])
      return;
    const before = original.inputs.find((r) => r.origin === row.origin);
    if (before?.kind === "named" && before.name !== row.name)
      renames.set(before.name, row.name);
  });
  const untouched = <T extends AstNode>(
    node: T | null,
    kept: boolean,
  ): T | null =>
    node && kept && renames.size > 0 ? renameUses(node, renames) : node;
  const keepRows = <T extends AstNode>(
    section: Section<T> | null,
    key: keyof RowChanges["rows"],
  ): Section<T> | null => {
    if (!section || renames.size === 0) return section;
    const keptOrigins = new Set(
      (wanted[key] as readonly { origin: number | null }[])
        .map((r) => r.origin)
        .filter((o, i) => o !== null && !changes.rows[key][i]),
    );
    return {
      ...section,
      items: section.items.map((item, i) =>
        keptOrigins.has(i) ? renameUses(item, renames) : item,
      ),
    };
  };
  const base: TypedProcess = {
    ...process,
    directives: keepRows(process.directives, "directives"),
    stage: keepRows(process.stage, "stage"),
    outputs: keepRows(process.outputs, "outputs"),
    topics: keepRows(process.topics, "topics"),
    when: untouched(process.when, true),
    exec: untouched(process.exec, !changes.script),
    stub: untouched(process.stub, !changes.stub),
  };
  const removed: AstNode[] = [];
  const keep = (section: keyof RowChanges["rows"]) =>
    (wanted[section] as readonly { origin: number | null }[]).map((r, i) => ({
      origin: r.origin,
      keep: r.origin !== null && !changes.rows[section][i],
    }));
  const exec = changes.script
    ? swap(base.exec, synthetic.exec, removed)
    : base.exec;
  let stub = base.stub;
  if (wanted.stub === null) {
    if (base.stub) removed.push(base.stub);
    stub = null;
  } else if (changes.stub) stub = swap(base.stub, synthetic.stub, removed);

  let leading = process.leadingComments;
  const doc = docComment(process);
  const docNext = nextDoc(doc, original, wanted);
  if ((doc?.text ?? null) !== docNext) {
    const rest = (leading ?? []).filter((c) => c !== doc);
    if (doc) removed.push(holder([doc]));
    leading =
      docNext === null
        ? rest
        : [
            ...rest,
            { kind: "doc", text: docNext, range: NO_RANGE, ownLine: true },
          ];
  }

  const updated: TypedProcess = {
    ...base,
    directives: rebuild(
      base.directives,
      synthetic.directives,
      keep("directives"),
      removed,
    ),
    inputs: rebuild(base.inputs, synthetic.inputs, keep("inputs"), removed),
    stage: rebuild(base.stage, synthetic.stage, keep("stage"), removed),
    outputs: rebuild(base.outputs, synthetic.outputs, keep("outputs"), removed),
    topics: rebuild(base.topics, synthetic.topics, keep("topics"), removed),
    exec,
    stub,
    ...(leading ? { leadingComments: leading } : {}),
  };
  const edit = reprintDeclaration(
    file,
    process,
    updated,
    state.parser.printer,
    removed,
  );
  return mergePatches([
    { path, edit },
    ...callSiteEdits(state, path, name, {
      origins: inputOrigins(wanted),
      inputCount: process.inputs?.items.length ?? 0,
      outputs: outputRenames(original, wanted),
    }),
  ]);
}

/** The outputs renamed in the form, old name to new, when the process has two or more before and after: a sole output is read without its name. */
function outputRenames(
  original: TypedProcessForm,
  form: TypedProcessForm,
): Map<string, string> {
  const out = new Map<string, string>();
  if (original.outputs.length < 2 || form.outputs.length < 2) return out;
  for (const row of form.outputs) {
    const before = original.outputs.find(
      (r) => r.origin !== null && r.origin === row.origin,
    );
    if (
      before &&
      before.name !== "" &&
      row.name !== "" &&
      before.name !== row.name
    )
      out.set(before.name, row.name);
  }
  return out;
}

/** The part of a row a parse problem is about, when the row is one line: its value is the likeliest culprit. */
function partOf(field: FormField): string | null {
  switch (field.section) {
    case "outputs":
    case "topics":
      return "value";
    case "directives":
    case "stage":
      return "args";
    case "inputs":
      return "type";
    default:
      return null;
  }
}
