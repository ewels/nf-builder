// EditDocs (F-726, FI-45, AR-21, ADR 0140): one description, written to the schema or to a doc comment. Only the
// member's value, or the comment, changes; a declaration is never reprinted.
import {
  type Comment,
  type Declaration,
  type DeclarationForm,
  type DocContent,
  type DocsTarget,
  docTextProblem,
  type EditDocs,
  editDocText,
  type FunctionDef,
  hasUnplacedText,
  type LegacyProcess,
  normaliseDocText,
  parseDocComment,
  printDocComment,
  type ScriptSourceFile,
  type TextEdit,
  type TextPatch,
  type TypedProcess,
  unnamedReturn,
  unnamedText,
  type WorkflowDef,
  type WorkflowForm,
} from "@nf-builder/lang-core";
import { SCHEMA_PATH } from "../../diagnostics/schema";
import {
  type DeclarationTarget,
  documented,
  kindOf,
  nameOf,
  parsedScript,
  readDeclaration,
  recordNames,
  twiceLock,
  UNPLACED_LOCK,
} from "../../docs-view/view";
import { nextDoc } from "../../form/doc";
import { legacyInputName, legacyProcessForm } from "../../form/read-legacy";
import { docComment, processForm } from "../../form/read-process";
import { workflowForm } from "../../form/read-workflow";
import { readSchema, stringOf } from "../../schema/document";
import {
  insertMember,
  withEndings as jsonEndings,
  removeMember,
} from "../../schema/json-edit";
import type { JsonObject } from "../../schema/json-tree";
import { GROUP_ORDER, LINKED_ORDER, ROOT_ORDER } from "../../schema/write";
import type { EditState } from "../apply";
import { diffText } from "../patches";
import { EditRefusal } from "../refusal";
import { withEndings } from "../splice";

type SchemaTarget = Exclude<DocsTarget, { kind: "declaration" }>;

const gone = (what: string, path: string): EditRefusal =>
  new EditRefusal("not-found", `There is no ${what} in ${path}.`, path);

/** Sets, adds or (for an empty text) removes one string member, leaving every other byte. */
function memberEdits(
  obj: JsonObject,
  key: string,
  text: string,
  order: readonly string[],
): TextEdit[] {
  const index = obj.members.findIndex((m) => m.key === key);
  const found = obj.members[index];
  if (found) {
    if (text === "") return removeMember(obj, index);
    return stringOf(found.value) === text
      ? []
      : [{ ...found.valueRange, text: JSON.stringify(text) }];
  }
  if (text === "") return [];
  const rank = order.indexOf(key);
  let at = 0;
  obj.members.forEach((m, i) => {
    const r = order.indexOf(m.key);
    if (r >= 0 && r < rank) at = i + 1;
  });
  return insertMember(obj, at, key, JSON.stringify(text));
}

function schemaPatches(
  state: EditState,
  target: SchemaTarget,
  text: string,
): TextPatch[] {
  const source = state.model.file(SCHEMA_PATH)?.source;
  if (source === undefined) throw gone("schema", SCHEMA_PATH);
  const doc = readSchema(source.text);
  if (doc.status !== "ok" || doc.root === null)
    throw new EditRefusal(
      "does-not-parse",
      "Fix the JSON in the Code view. Nothing was changed.",
      SCHEMA_PATH,
    );
  let edits: TextEdit[];
  if (target.kind === "schema")
    edits = memberEdits(doc.root, target.field, text, ROOT_ORDER);
  else if (target.kind === "group") {
    const group = doc.groups.find((g) => g.key === target.key);
    if (!group) throw gone(`group ${target.key}`, SCHEMA_PATH);
    edits = memberEdits(group.object, target.field, text, GROUP_ORDER);
  } else {
    const param = doc.params.find(
      (p) => p.group === target.group && p.name === target.name,
    );
    const entry = param?.member.value;
    if (entry?.kind !== "object") throw gone(target.name, SCHEMA_PATH);
    const key = target.field === "helpText" ? "help_text" : "description";
    edits = memberEdits(entry, key, text, LINKED_ORDER);
  }
  return edits.length === 0
    ? []
    : [
        {
          kind: "edit",
          path: SCHEMA_PATH,
          edits: edits.map((e) => ({
            ...e,
            text: jsonEndings(source.text, e.text),
          })),
        },
      ];
}

type DescribedForm = Extract<
  DeclarationForm,
  { kind: "typedProcess" | "legacyProcess" | "workflow" }
>;

function formOf(
  state: EditState,
  file: ScriptSourceFile,
  d: Declaration,
): DescribedForm {
  if (d.kind === "Workflow") return workflowForm(file, d as WorkflowDef);
  return (d as TypedProcess).typed
    ? processForm(file, d as TypedProcess, state.catalogue)
    : legacyProcessForm(file, d as LegacyProcess, state.catalogue);
}

/** The name an output row is tagged by; "" for an unnamed one, null for a line kept as code. */
const outputName = (row: {
  kind?: string;
  name?: string;
  emit?: string;
}): string | null =>
  row.kind === "code" ? null : (row.emit ?? row.name ?? "");

/** The form with the unnamed `@return` spaced as the comment has it, not as the form collapses it. */
function exactForm(form: DescribedForm, comment: string): DescribedForm {
  if (form.kind === "workflow") return form;
  const doc = parseDocComment(comment);
  const names = form.outputs.map((o) => outputName(o) ?? "");
  const text = unnamedText(doc, names);
  return {
    ...form,
    outputs: form.outputs.map((o) =>
      outputName(o) === "" ? { ...o, description: text } : o,
    ),
  } as DescribedForm;
}

/** A `@param` tag the form keeps as written (a tuple component), replaced, added or removed. */
function keptParam(
  kept: readonly string[],
  name: string,
  text: string,
): string[] {
  const tag = new RegExp(`^@param\\s+${name}(?=\\s|$)`);
  const line = text === "" ? [] : [`@param ${name} ${text}`];
  const at = kept.findIndex((k) => tag.test(k));
  if (at < 0) return [...kept, ...line];
  return [...kept.slice(0, at), ...line, ...kept.slice(at + 1)];
}

function changedWorkflow(
  form: WorkflowForm,
  field: DeclarationTarget["field"],
  text: string,
): WorkflowForm {
  if (field.kind === "description") return { ...form, description: text };
  if (field.kind === "param")
    return {
      ...form,
      takes: form.takes.map((t) =>
        t.name === field.name ? { ...t, description: text } : t,
      ),
    };
  return {
    ...form,
    emits: form.emits.map((e) =>
      e.kind === "named" && e.name === field.name
        ? { ...e, description: text }
        : e,
    ),
  };
}

/** The form with the one description changed. */
function changedForm(
  form: DescribedForm,
  field: DeclarationTarget["field"],
  text: string,
): DescribedForm {
  if (form.kind === "workflow") return changedWorkflow(form, field, text);
  // nf-docs has one unnamed `@return`, so only the first unnamed output writes it
  let unnamed = 0;
  const once = form.outputs.map((o) =>
    outputName(o) === "" && unnamed++ > 0 ? { ...o, description: "" } : o,
  );
  const base = { ...form, outputs: once } as typeof form;
  if (field.kind === "description") return { ...base, description: text };
  if (field.kind === "return") {
    let done = false;
    return {
      ...base,
      outputs: base.outputs.map((o) => {
        if (outputName(o) !== (field.name ?? "") || done) return o;
        done = field.name === null;
        return { ...o, description: text };
      }),
    } as typeof form;
  }
  const { name } = field;
  if (base.kind === "typedProcess") {
    let found = false;
    const inputs = base.inputs.map((row) => {
      if (row.kind === "named" && row.name === name) {
        found = true;
        return { ...row, description: text };
      }
      if (row.kind !== "record") return row;
      return {
        ...row,
        fields: row.fields.map((f) => {
          if (f.name !== name) return f;
          found = true;
          return { ...f, description: text };
        }),
      };
    });
    return found
      ? { ...base, inputs }
      : { ...base, docKept: keptParam(base.docKept, name, text) };
  }
  let found = false;
  const inputs = base.inputs.map((row) => {
    if (row.kind !== "qualified" || legacyInputName(row) !== name) return row;
    found = true;
    return { ...row, description: text };
  });
  return found
    ? { ...base, inputs }
    : { ...base, docKept: keptParam(base.docKept, name, text) };
}

/** A function's comment with the one entry changed; every other entry and tag is kept. */
function functionDoc(
  comment: string,
  d: FunctionDef,
  field: DeclarationTarget["field"],
  text: string,
): string | null {
  const doc = parseDocComment(comment);
  const kept: string[] = [];
  const params: { name: string; text: string }[] = [];
  const returns: { name: string | null; text: string }[] = [];
  // an entry with no text would be dropped by the printer
  for (const e of doc.params)
    if (e.name !== null && e.text !== "")
      params.push({ name: e.name, text: e.text });
    else kept.push(e.lines.join("\n"));
  const unnamed = unnamedReturn(doc, [""]);
  for (const e of doc.returns)
    if (e === unnamed)
      // first, so that it is still the one the field reads when another line reads as a second
      returns.unshift({ name: null, text: unnamedText(doc, [""]) });
    else if (e.text !== "") returns.push({ name: e.name, text: e.text });
    else kept.push(e.lines.join("\n"));
  let description = doc.description;
  if (field.kind === "description") description = text;
  else if (field.kind === "return") {
    const at = returns.findIndex((r) => r.name === null);
    if (at < 0) returns.unshift({ name: null, text });
    else returns[at] = { name: null, text };
  } else {
    const at = params.findIndex((p) => p.name === field.name);
    if (at >= 0) params[at] = { name: field.name, text };
    else {
      // before the first tag of a parameter that comes later in the signature
      const order = d.params.map((p) => p.name.name);
      const rank = order.indexOf(field.name);
      const next = params.findIndex((p) => order.indexOf(p.name) > rank);
      params.splice(next < 0 ? params.length : next, 0, {
        name: field.name,
        text,
      });
    }
  }
  const content: DocContent = {
    description,
    params,
    returns,
    kept: [...kept, ...doc.other],
  };
  return printDocComment(content);
}

/** An edit of a comment's text as an edit of its file. */
const within = ({ range }: Comment, edit: TextEdit | null): TextEdit | null =>
  edit && {
    start: range.start + edit.start,
    end: range.start + edit.end,
    text: edit.text,
  };

/** The edit that puts `next` where the doc comment of `d` is, or above `d` when it has none. */
function commentEdit(
  file: ScriptSourceFile,
  d: Declaration,
  next: string | null,
): TextEdit | null {
  const { text } = file;
  const comment = docComment(d);
  const at = comment ? comment.range.start : d.range.start;
  const lineStart = text.lastIndexOf("\n", at - 1) + 1;
  const before = text.slice(lineStart, at);
  const indent = /^[ \t]*/.exec(before)?.[0] ?? "";
  const ownLine = before === indent;
  if (next === null) {
    if (!comment) return null;
    const after = /^[ \t]*\r?\n/.exec(text.slice(comment.range.end))?.[0];
    return ownLine && after !== undefined
      ? {
          start: lineStart,
          end: comment.range.end + after.length,
          text: "",
        }
      : { start: comment.range.start, end: comment.range.end, text: "" };
  }
  const printed = next.split("\n").join(`\n${indent}`);
  if (comment)
    return within(comment, diffText(comment.text, withEndings(file, printed)));
  return ownLine
    ? {
        start: lineStart,
        end: lineStart,
        text: withEndings(file, `${indent}${printed}\n`),
      }
    : { start: at, end: at, text: withEndings(file, `\n${printed}\n`) };
}

function declarationPatches(
  state: EditState,
  target: DeclarationTarget,
  given: string,
): TextPatch[] {
  const { path, field, name } = target;
  const source = state.model.file(path)?.source;
  const file = parsedScript(source);
  // not `not-found`: the declaration may well still be there, and the text typed for it has to be kept
  if (source && !file)
    throw new EditRefusal(
      "does-not-parse",
      "Fix the code in the Code view. Nothing was changed.",
      path,
    );
  const all = file ? documented(file) : [];
  const d = all.find(
    (i) => kindOf(i) === target.declaration && nameOf(i) === name,
  );
  const label = name ?? "the entry workflow";
  if (!file || !d) throw gone(`${target.declaration} ${label}`, path);
  if (all.filter((i) => nameOf(i) === name).length > 1)
    throw new EditRefusal("invalid", twiceLock(name), path);
  const markdown = field.kind === "description";
  const text = normaliseDocText(given, markdown ? "description" : "tag");
  const problem = docTextProblem(text, markdown);
  if (problem) throw new EditRefusal("invalid", problem, path);

  const read = readDeclaration(file, d, state.catalogue, recordNames(state));
  let now: string | undefined = read.doc.description;
  if (field.kind !== "description")
    now = [...read.inputs, ...read.outputs].find(
      (row) => row.tag?.kind === field.kind && row.tag.name === field.name,
    )?.text;
  if (now === undefined) throw gone(`such tag for ${label}`, path);
  if (now === text) return [];
  if (field.kind === "return" && field.name === null) {
    const first = /^(\w+)\s/.exec(text)?.[1];
    if (first && read.outputs.some((o) => o.name === first))
      throw new EditRefusal(
        "invalid",
        `nf-docs would describe the output ${first} with this text, so start it with another word.`,
        path,
      );
  }

  const comment = docComment(d);
  if (comment && hasUnplacedText(read.doc)) {
    const names = read.outputs.map((o) =>
      o.tag?.kind === "return" ? (o.tag.name ?? "") : "",
    );
    const placed = editDocText(comment.text, field, text, names);
    if (placed === undefined)
      throw new EditRefusal("invalid", UNPLACED_LOCK, path);
    const edit =
      placed === null
        ? commentEdit(file, d, null)
        : within(
            comment,
            diffText(
              comment.text,
              // a one-line comment has no line ending of its own to keep
              comment.text.includes("\n") ? placed : withEndings(file, placed),
            ),
          );
    return edit ? [{ kind: "edit", path, edits: [edit] }] : [];
  }
  let next: string | null;
  if (d.kind === "Function")
    next = functionDoc(comment?.text ?? "", d as FunctionDef, field, text);
  else {
    const original = exactForm(formOf(state, file, d), comment?.text ?? "");
    next = nextDoc(comment, original, changedForm(original, field, text), path);
  }
  const edit = commentEdit(file, d, next);
  return edit ? [{ kind: "edit", path, edits: [edit] }] : [];
}

export function editDocs(state: EditState, command: EditDocs): TextPatch[] {
  const { target, text } = command;
  return target.kind === "declaration"
    ? declarationPatches(state, target, text)
    : schemaPatches(state, target, text);
}
