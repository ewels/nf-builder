// ReplaceDeclaration (F-304, F-305, UX-43, UX-44, AR-21): the Code tab's text for one item, applied as written. It must
// parse alone as one item of the same kind, style and name: a declaration, the params or output block, an include, or
// the expression of a chain or channel factory. Calls follow changed inputs and takes by name (ADR 0039); the reads of
// renamed params and published outputs follow too, when the names change in place (ADR 0084).
import type {
  Expression,
  LegacyInputRow,
  LegacyProcessForm,
  ParseProblem,
  ProcessDef,
  ReplaceDeclaration,
  ScriptSourceFile,
  TextEdit,
  TextPatch,
  TypedProcessForm,
  WorkflowDef,
  WorkflowForm,
} from "@nf-builder/lang-core";
import {
  declarationSource,
  expectedOf,
  flagPrefix,
  itemName,
  parseDeclarationText,
  parseStatementText,
} from "../../form/declaration-text";
import { outputBlockOf, paramsBlockOf } from "../../form/read-blocks";
import { declarationFormOf } from "../../form/read-form";
import { legacyInputName } from "../../form/read-legacy";
import { statementKind, unwrapped } from "../../form/read-statement";
import type { EditState } from "../apply";
import { findByRange } from "../nodes";
import { EditRefusal } from "../refusal";
import { itemSpan, withEndings } from "../splice";
import { graphNode, locateWorkflow } from "../workflow";
import { followParamRenames } from "./params-follow";
import { renamePublishEntries } from "./params-outputs";
import { renameParamReads } from "./params-reads";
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
        : row.kind === "record"
          ? b.kind === "record" &&
            b.fields.map((f) => f.name).join() ===
              row.fields.map((f) => f.name).join()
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
  // a sole output is read without its name, so there is nothing to follow
  return was.length < 2 ? new Map() : renamesInPlace(was, now);
}

/** The parse problems of a text that sat at `start` in `file`, on the file's lines. */
function inFile(
  file: ScriptSourceFile,
  start: number,
  problems: readonly ParseProblem[],
): ParseProblem[] {
  const offset = file.text.slice(0, start).split("\n").length - 1;
  return problems.map((p) => ({
    ...p,
    line: p.line + offset,
    endLine: p.endLine + offset,
  }));
}

/** Names that change in place between two lists of the same length: the old name to the new; nothing for a swap or a different count. */
function renamesInPlace(
  before: readonly string[],
  after: readonly string[],
): Map<string, string> {
  const out = new Map<string, string>();
  if (before.length !== after.length) return out;
  after.forEach((name, i) => {
    const old = before[i] ?? "";
    if (old !== "" && name !== "" && old !== name) out.set(old, name);
  });
  const olds = new Set(before);
  return [...out.values()].some((n) => olds.has(n)) ? new Map() : out;
}

const KIND_LABEL: Record<string, string> = {
  Process: "process",
  Workflow: "workflow",
  Record: "record",
  Enum: "enum",
  Function: "function",
  Agent: "agent",
};

/** Replaces `span` of `file` with `text`, as written; nothing when it is the same. */
const replaceSpan = (
  file: ScriptSourceFile,
  span: { start: number; end: number; text: string },
  text: string,
): { path: string; edit: TextEdit }[] => {
  const kept = withEndings(file, text);
  return kept === span.text
    ? []
    : [
        {
          path: file.path,
          edit: { start: span.start, end: span.end, text: kept },
        },
      ];
};

/** A block or an include: one item at `item`, replaced by text that parses as one item of the same kind. */
function replaceItem(
  state: EditState,
  file: ScriptSourceFile,
  item: Parameters<typeof itemSpan>[0],
  text: string,
  label: string,
): {
  edits: { path: string; edit: TextEdit }[];
  item: Extract<ReturnType<typeof parseDeclarationText>, { ok: true }>["item"];
} {
  const path = file.path;
  const { start, end } = itemSpan(item);
  const expected = expectedOf(item);
  if (expected === null)
    throw new EditRefusal(
      "invalid",
      `The Code tab can't replace ${label}.`,
      path,
    );
  const parsed = parseDeclarationText(
    state.parser,
    flagPrefix(file, item),
    text,
    expected,
  );
  if (!parsed.ok)
    throw new EditRefusal(
      "invalid",
      `${parsed.message}. Nothing was changed.`,
      path,
      inFile(file, start, parsed.problems),
    );
  return {
    edits: replaceSpan(
      file,
      { start, end, text: file.text.slice(start, end) },
      text,
    ),
    item: parsed.item,
  };
}

function replaceStatement(
  state: EditState,
  command: Extract<ReplaceDeclaration["at"], { kind: "statement" }>,
  text: string,
): TextPatch[] {
  const { file, def, projection } = locateWorkflow(state, command.target);
  const node = graphNode(projection, command.node);
  const expression: Expression | null =
    node.kind === "chain" || node.kind === "factory"
      ? findByRange(def, node.range)
      : null;
  if (
    expression === null ||
    (node.kind !== "chain" && node.kind !== "factory") ||
    statementKind(expression) !== node.kind
  )
    throw new EditRefusal(
      "invalid",
      `${node.label} isn't an operator chain or a channel factory, so the Code tab can't replace it.`,
      file.path,
    );
  const e = unwrapped(expression);
  const parsed = parseStatementText(
    state.parser,
    flagPrefix(file),
    text,
    node.kind,
  );
  if (!parsed.ok)
    throw new EditRefusal(
      "invalid",
      `${parsed.message}. Nothing was changed.`,
      file.path,
      inFile(file, e.range.start, parsed.problems),
    );
  return mergePatches(
    replaceSpan(
      file,
      {
        start: e.range.start,
        end: e.range.end,
        text: file.text.slice(e.range.start, e.range.end),
      },
      text,
    ),
  );
}

export function replaceDeclaration(
  state: EditState,
  command: ReplaceDeclaration,
): TextPatch[] {
  const { at, text } = command;
  if (at.kind === "statement") return replaceStatement(state, at, text);
  const model = state.model.file(at.path);
  if (model?.source.language !== "nextflow")
    throw new EditRefusal(
      "not-found",
      `There is no script ${at.path}.`,
      at.path,
    );
  const file = model.source as ScriptSourceFile;
  const { path } = at;
  if (at.kind === "params") {
    const block = paramsBlockOf(file);
    if (block === null)
      throw new EditRefusal("not-found", `${path} has no params block.`, path);
    const { edits, item } = replaceItem(
      state,
      file,
      block,
      text,
      "the params block",
    );
    if (item.kind !== "ParamsBlock") return mergePatches(edits);
    const renames = renamesInPlace(
      block.params.map((p) => p.name.name),
      item.params.map((p) => p.name.name),
    );
    return mergePatches([
      ...edits,
      ...(edits.length === 0
        ? []
        : [
            ...renameParamReads(state, renames),
            ...followParamRenames(state, renames),
          ]),
    ]);
  }
  if (at.kind === "outputs") {
    const block = outputBlockOf(file);
    if (block === null)
      throw new EditRefusal("not-found", `${path} has no output block.`, path);
    const { edits, item } = replaceItem(
      state,
      file,
      block,
      text,
      "the output block",
    );
    if (item.kind !== "OutputBlock" || edits.length === 0)
      return mergePatches(edits);
    const renames = renamesInPlace(
      block.outputs.map((o) => o.name.name),
      item.outputs.map((o) => o.name.name),
    );
    const published = renamePublishEntries(state, file, renames);
    return mergePatches([
      ...edits,
      ...(published ? [{ path, edit: published }] : []),
    ]);
  }
  if (at.kind === "include") {
    const include = (file.ast?.body ?? []).filter((i) => i.kind === "Include")[
      at.index
    ];
    if (include === undefined)
      throw new EditRefusal(
        "not-found",
        `${path} has no include number ${at.index + 1}.`,
        path,
      );
    return mergePatches(
      replaceItem(state, file, include, text, "the include").edits,
    );
  }
  if (at.kind !== "declaration")
    throw new EditRefusal("invalid", "That can't be replaced here.", path);
  const { name } = at;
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
    expected.kind === "Include" ||
    expected.kind === "ParamsBlock" ||
    expected.kind === "OutputBlock"
  )
    throw new EditRefusal(
      "invalid",
      `${name} isn't a declaration the Code tab can replace.`,
      path,
    );
  const span = declarationSource(file, declaration);
  const parsed = parseDeclarationText(
    state.parser,
    flagPrefix(file, declaration),
    text,
    expected,
  );
  if (!parsed.ok)
    throw new EditRefusal(
      "invalid",
      `${parsed.message}. Nothing was changed.`,
      path,
      inFile(file, span.start, parsed.problems),
    );
  const written = itemName(parsed.item);
  const label = KIND_LABEL[expected.kind] ?? "declaration";
  if (written !== name)
    throw new EditRefusal(
      "invalid",
      `The code names the ${label} ${written}, not ${name}. Nothing was changed.`,
      path,
    );
  const kept = withEndings(file, text);
  if (kept === span.text) return [];
  const replaced = {
    path,
    edit: { start: span.start, end: span.end, text: kept },
  };
  // a record, an enum, a function or an agent has no form to follow call sites with: its text is replaced as written
  if (expected.kind !== "Process" && expected.kind !== "Workflow")
    return mergePatches([replaced]);
  const before = declarationFormOf(file, declaration, state.catalogue);
  const after = declarationFormOf(parsed.file, parsed.item, state.catalogue);
  if (before === null || after === null)
    throw new EditRefusal("internal", "The code's form wasn't found.", path);
  const inputCount =
    declaration.kind === "Workflow"
      ? ((declaration as WorkflowDef).takes?.items.length ?? 0)
      : ((declaration as ProcessDef).inputs?.items.length ?? 0);
  return mergePatches([
    replaced,
    ...callSiteEdits(state, path, name, {
      origins: inputOrigins(
        before as ProcessOrWorkflowForm,
        after as ProcessOrWorkflowForm,
      ),
      inputCount,
      outputs: outputRenames(
        before as ProcessOrWorkflowForm,
        after as ProcessOrWorkflowForm,
      ),
      unfed: declaration.kind === "Workflow",
      fix: "change that call to a plain call first",
    }),
  ]);
}
