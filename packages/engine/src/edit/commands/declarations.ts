// CreateRecord, CreateFunction and CreateAgent's shared placement (F-314, UX-12): a declaration is written as text at a
// place that keeps Nextflow's usual order and leaves every other byte alone.
import type {
  CreateFunction,
  CreateRecord,
  ScriptSourceFile,
  TextEdit,
  TextPatch,
} from "@nf-builder/lang-core";
import type { EditState } from "../apply";
import { builtinNames, isIdentifier } from "../names";
import { EditRefusal } from "../refusal";
import { itemSpan, withEndings } from "../splice";

/** The leading items a new record, enum or function goes after (it goes before the first process, agent or workflow). */
export const TYPE_ANCHORS: ReadonlySet<string> = new Set([
  "FeatureFlag",
  "Include",
  "ParamsBlock",
  "Record",
  "Enum",
  "Function",
]);
/** The leading items a new `params` block goes after. */
export const PARAMS_ANCHORS: ReadonlySet<string> = new Set([
  "FeatureFlag",
  "Include",
]);

/**
 * The edit that adds `declaration` (ending in a newline) after the run of leading items of the `anchors` kinds: before
 * the next item with a blank line between, else at the end of the file.
 */
export function declarationInsertion(
  file: ScriptSourceFile,
  declaration: string,
  anchors: ReadonlySet<string>,
): TextEdit {
  const body = file.ast?.body ?? [];
  let index = 0;
  while (index < body.length && anchors.has(body[index]?.kind ?? ""))
    index += 1;
  const next = body[index];
  const nl = withEndings(file, "\n");
  const text = withEndings(file, declaration);
  const blankBefore = (before: string) =>
    before === "" || /(\r?\n){2}$/.test(before)
      ? ""
      : before.endsWith("\n")
        ? nl
        : nl + nl;
  if (next) {
    const at = itemSpan(next).start;
    return {
      start: at,
      end: at,
      text: blankBefore(file.text.slice(0, at)) + text + nl,
    };
  }
  const at = file.text.length;
  return { start: at, end: at, text: blankBefore(file.text) + text };
}

/** The typed script `path`, which a declaration can be added to; refuses anything else. */
export function typedScript(
  state: EditState,
  path: string,
  what: string,
): ScriptSourceFile {
  const file = state.model.file(path)?.source;
  if (!file)
    throw new EditRefusal("not-found", `There is no file ${path}.`, path);
  if (
    file.language !== "nextflow" ||
    file.ast === null ||
    (file.status !== "modelled" && file.status !== "partial")
  )
    throw new EditRefusal(
      "invalid",
      `${path} isn't a Nextflow script the builder can add ${what} to.`,
      path,
    );
  if (!file.ast.typesEnabled)
    throw new EditRefusal(
      "invalid",
      `${path} is a legacy script, and ${what} need typed code (nextflow.enable.types = true). Nothing was changed.`,
      path,
    );
  return file;
}

/** Refuses a name that isn't an identifier, is a builtin or is already bound in the script. */
export function checkNewName(
  state: EditState,
  path: string,
  name: string,
  what: string,
): void {
  if (!isIdentifier(name))
    throw new EditRefusal(
      "invalid",
      `"${name}" isn't a valid ${what} name. Use letters, digits and underscores, starting with a letter or underscore.`,
      path,
    );
  if (builtinNames(state.catalogue).has(name))
    throw new EditRefusal(
      "invalid",
      `${name} is a Nextflow builtin. Pick another ${what} name.`,
      path,
    );
  if (state.model.lookup(path, name))
    throw new EditRefusal(
      "invalid",
      `${name} is already defined or included in ${path}. Pick another ${what} name.`,
      path,
    );
}

export function createRecord(
  state: EditState,
  command: CreateRecord,
): TextPatch[] {
  const { path, name, type } = command;
  const file = typedScript(state, path, `a ${type}`);
  checkNewName(state, path, name, type);
  const text =
    type === "record"
      ? state.scaffold.record(name)
      : state.scaffold.enumType(name);
  return [
    {
      kind: "edit",
      path,
      edits: [declarationInsertion(file, text, TYPE_ANCHORS)],
    },
  ];
}

export function createFunction(
  state: EditState,
  command: CreateFunction,
): TextPatch[] {
  const { path, name } = command;
  const file = typedScript(state, path, "a function");
  checkNewName(state, path, name, "function");
  return [
    {
      kind: "edit",
      path,
      edits: [
        declarationInsertion(file, state.scaffold.func(name), TYPE_ANCHORS),
      ],
    },
  ];
}
