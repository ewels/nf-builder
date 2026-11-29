// ReplaceDeclaration (F-304, UX-43, UX-44, AR-21): the Code tab's text for one declaration, applied as written. It must
// parse alone as one declaration of the same kind, style and name (a process or a named workflow); calls follow changed
// inputs and takes by name (ADR 0039).
import type {
  LegacyInputRow,
  LegacyProcessForm,
  ParseProblem,
  ProcessDef,
  ReplaceDeclaration,
  ScriptSourceFile,
  TextPatch,
  TypedProcessForm,
  WorkflowDef,
  WorkflowForm,
} from "@nf-builder/lang-core";
import {
  declarationSource,
  expectedOf,
  flagPrefix,
  parseDeclarationText,
} from "../../form/declaration-text";
import { declarationFormOf } from "../../form/read-form";
import { legacyInputName } from "../../form/read-legacy";
import type { EditState } from "../apply";
import { EditRefusal } from "../refusal";
import { withEndings } from "../splice";
import { callSiteEdits, mergePatches } from "./update-common";

type ProcessOrWorkflowForm =
  | TypedProcessForm
  | LegacyProcessForm
  | WorkflowForm;

/**
 * The line a legacy input is: the identifier it declares, else its qualifier and arguments, so a reordered line is the
 * same line. A line the form keeps as code is its text.
 */
const legacyKey = (row: LegacyInputRow): string =>
  row.kind === "code"
    ? `code:${row.text}`
    : legacyInputName(row) !== ""
      ? `name:${legacyInputName(row)}`
      : `line:${JSON.stringify([row.qualifier, row.arg, row.components])}`;

/** Where each input or take of `after` was in `before`: the one of the same name (a code row: the same text), else null. */
function inputOrigins(
  before: ProcessOrWorkflowForm,
  after: ProcessOrWorkflowForm,
): (number | null)[] {
  if (before.kind === "workflow" || after.kind === "workflow") {
    const was = before.kind === "workflow" ? before.takes : [];
    const now = after.kind === "workflow" ? after.takes : [];
    return now.map((t) => {
      const at = was.findIndex((b) => b.name === t.name);
      return at < 0 ? null : at;
    });
  }
  if (before.kind === "legacyProcess" || after.kind === "legacyProcess") {
    const was = before.kind === "legacyProcess" ? before.inputs : [];
    const now = after.kind === "legacyProcess" ? after.inputs : [];
    const keys = was.map(legacyKey);
    const found = now.map((row) => {
      const at = keys.indexOf(legacyKey(row));
      return at < 0 ? null : at;
    });
    // a line that matches nothing is the same line edited in place (a renamed component) only when it sits at the same
    // position with the same shape; any other new line is new, and gets `null` as for a typed process
    const shape = (row: LegacyInputRow): string =>
      row.kind === "code"
        ? `code:${row.text}`
        : JSON.stringify([
            row.qualifier,
            row.components.map((c) => c.qualifier),
          ]);
    const used = new Set(found.filter((o): o is number => o !== null));
    now.forEach((row, i) => {
      const at = was[i];
      if (
        found[i] === null &&
        at !== undefined &&
        !used.has(i) &&
        shape(row) === shape(at)
      ) {
        found[i] = i;
        used.add(i);
      }
    });
    return found;
  }
  return after.inputs.map((row) => {
    const at = before.inputs.findIndex((b) =>
      row.kind === "named"
        ? b.kind === "named" && b.name === row.name
        : b.kind === "code" && b.text === row.text,
    );
    return at < 0 ? null : at;
  });
}

/**
 * The outputs whose name changed, old to new, when the code keeps the same number (two or more) in the same places: a
 * name at the same position is the same output renamed (as in F-303). Otherwise reads are left, since a moved, added
 * or removed output can't be matched with certainty. A swap of names is left too.
 */
function outputRenames(
  before: ProcessOrWorkflowForm,
  after: ProcessOrWorkflowForm,
): Map<string, string> {
  const names = (f: ProcessOrWorkflowForm): string[] =>
    f.kind === "workflow"
      ? f.emits.map((e) => (e.kind === "named" ? e.name : ""))
      : f.kind === "legacyProcess"
        ? f.outputs.map((o) => (o.kind === "qualified" ? o.emit : ""))
        : f.outputs.map((o) => o.name);
  const was = names(before);
  const now = names(after);
  const out = new Map<string, string>();
  if (was.length < 2 || was.length !== now.length) return out;
  now.forEach((name, i) => {
    const old = was[i] ?? "";
    if (old !== "" && name !== "" && old !== name) out.set(old, name);
  });
  const olds = new Set(was);
  return [...out.values()].some((n) => olds.has(n)) ? new Map() : out;
}

export function replaceDeclaration(
  state: EditState,
  command: ReplaceDeclaration,
): TextPatch[] {
  const { at, text } = command;
  if (at.kind !== "declaration")
    throw new EditRefusal("invalid", "That has no Code tab yet.");
  const { path, name } = at;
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
  const expected = expectedOf(declaration);
  if (
    expected === null ||
    declarationFormOf(model.source, declaration, state.catalogue) === null
  )
    throw new EditRefusal(
      "invalid",
      `${name} isn't a process or a named workflow, so the Code tab can't replace it.`,
      path,
    );
  const file = model.source as ScriptSourceFile;
  const span = declarationSource(file, declaration);
  const parsed = parseDeclarationText(
    state.parser,
    flagPrefix(file, declaration),
    text,
    expected,
  );
  if (!parsed.ok) {
    // the problems are in the declaration's lines; put them in the file's
    const offset = file.text.slice(0, span.start).split("\n").length - 1;
    const problems: ParseProblem[] = parsed.problems.map((p) => ({
      ...p,
      line: p.line + offset,
      endLine: p.endLine + offset,
    }));
    throw new EditRefusal(
      "invalid",
      `${parsed.message}. Nothing was changed.`,
      path,
      problems,
    );
  }
  const written = parsed.item.name?.name ?? "";
  if (written !== name)
    throw new EditRefusal(
      "invalid",
      `The code names the ${expected.kind === "Process" ? "process" : "workflow"} ${written}, not ${name}. Nothing was changed.`,
      path,
    );

  const kept = withEndings(file, text);
  if (kept === span.text) return [];
  const before = declarationFormOf(file, declaration, state.catalogue);
  const after = declarationFormOf(parsed.file, parsed.item, state.catalogue);
  if (before === null || after === null)
    throw new EditRefusal("internal", "The code's form wasn't found.", path);
  const inputCount =
    declaration.kind === "Workflow"
      ? ((declaration as WorkflowDef).takes?.items.length ?? 0)
      : ((declaration as ProcessDef).inputs?.items.length ?? 0);
  return mergePatches([
    { path, edit: { start: span.start, end: span.end, text: kept } },
    ...callSiteEdits(state, path, name, {
      origins: inputOrigins(before, after),
      inputCount,
      outputs: outputRenames(before, after),
      unfed: declaration.kind === "Workflow",
      fix: "change that call to a plain call first",
    }),
  ]);
}
