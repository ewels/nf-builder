// MigrateProcess (F-322, UX-45, LA-10, LA-14, LA-13, AR-21): a legacy process becomes a typed one, in one patch set: its
// `input:` and `output:` lines are rewritten (the user's types), the file gains `nextflow.enable.types = true`, and the
// readers of its outputs follow. Two or more `emit:` outputs become one `record(...)` output, read as
// `x.map { r -> r.name }`; a sole output is read as the call itself. Nothing else changes: the doc comment, directives,
// script and stub keep their bytes.
import type {
  Declaration,
  Expression,
  LegacyProcess,
  MethodCall,
  MigrateProcess,
  PropertyExpr,
  ScriptSourceFile,
  TextEdit,
  TextPatch,
  WorkflowDef,
} from "@nf-builder/lang-core";
import { parseDeclarationText } from "../../form/declaration-text";
import {
  applyToDeclaration,
  migrationBlock,
  migrationEdits,
  migrationInputs,
} from "../../form/migrate";
import { legacyProcessForm } from "../../form/read-legacy";
import { docComment } from "../../form/read-process";
import type { EditState } from "../apply";
import {
  declarationCalls,
  outputReads,
  rewriteReads,
  sitesByItem,
} from "../call-sites";
import { replaceNode } from "../nodes";
import { EditRefusal } from "../refusal";
import { reprintDeclaration, withEndings } from "../splice";
import { detach, mergePatches, problem, refuse } from "./update-common";

const TYPES_FLAG = "nextflow.enable.types = true";

/** What a migration would do: the patches, the typed declaration text and the readers it rewrites per file. */
export interface MigrationPlan {
  readonly patches: TextPatch[];
  readonly typed: string;
  readonly files: readonly { path: string; reads: number }[];
}

/**
 * The migration of `command`. With `lenient` an input without a type or text that doesn't parse as typed is let
 * through (for the dialog's preview, while the user is still typing); the command itself refuses both.
 */
export function planMigration(
  state: EditState,
  command: MigrateProcess,
  lenient = false,
): MigrationPlan {
  const { path, name } = command;
  const model = state.model.file(path);
  if (model?.source.language !== "nextflow")
    throw new EditRefusal("not-found", `There is no script ${path}.`, path);
  const found = model.declarations.get(name);
  if (found?.declaration.kind !== "Process")
    throw new EditRefusal(
      "not-found",
      `${path} doesn't declare a process ${name}.`,
      path,
    );
  const process = found.declaration;
  if (process.typed)
    throw new EditRefusal("invalid", `${name} is already typed.`, path);
  const blocked = migrationBlock(state.model, path, process, state.catalogue);
  if (blocked)
    throw new EditRefusal(
      "invalid",
      `${blocked.message} Nothing was changed.`,
      path,
    );
  const file = model.source as ScriptSourceFile;
  const form = legacyProcessForm(file, process, state.catalogue);
  const types = new Map(command.types.map((t) => [t.name, t.type.trim()]));
  if (!lenient) {
    const missing = migrationInputs(form).find(
      (i) => (types.get(i.name) ?? "") === "",
    );
    if (missing)
      refuse(
        [problem("inputs", null, null, `Enter a type for ${missing.name}.`)],
        path,
      );
  }
  const migrated = migrationEdits(file, process, form, types);
  const typed = applyToDeclaration(file, process, migrated);
  if (!lenient) {
    const parsed = parseDeclarationText(state.parser, TYPES_FLAG, typed, {
      kind: "Process",
      typed: true,
    });
    if (!parsed.ok)
      throw new EditRefusal(
        "invalid",
        `The typed process doesn't parse: ${parsed.message}. Nothing was changed.`,
        path,
        parsed.problems,
      );
  }
  const flag = flagEdit(file, process);
  const edits: TextEdit[] = flag ? [...migrated, flag] : migrated;
  const readers = followReaders(state, path, process, form.outputs);
  return {
    patches: mergePatches([
      ...edits.map((edit) => ({ path, edit })),
      ...readers.edits,
    ]),
    typed,
    files: readers.files,
  };
}

/**
 * The edit that puts the types flag before the file's first item, after the comments above it (a doc comment stays
 * attached to its process). A file that already has the flag gets no second one: a `false` becomes `true`.
 */
function flagEdit(
  file: ScriptSourceFile,
  process: LegacyProcess,
): TextEdit | null {
  const body = file.ast?.body ?? [];
  const existing = body.find(
    (i) =>
      i.kind === "FeatureFlag" &&
      /^nextflow\.enable\.types\b/.test(file.text.slice(i.range.start)),
  );
  if (existing) {
    const text = file.text.slice(existing.range.start, existing.range.end);
    return /=\s*true\s*$/.test(text)
      ? null
      : {
          start: existing.range.start,
          end: existing.range.end,
          text: TYPES_FLAG,
        };
  }
  const first = body[0] ?? process;
  const doc = first === process ? docComment(process) : null;
  const at = doc ? doc.range.start : first.range.start;
  return { start: at, end: at, text: withEndings(file, `${TYPES_FLAG}\n\n`) };
}

/** `receiver.map { r -> r.field }`, laid out freshly. */
function fieldMap(
  state: EditState,
  receiver: Expression,
  field: string,
): MethodCall {
  const parsed = state.parser.parseScript(
    `workflow {\n    x.map { r -> r.${field} }\n}\n`,
  );
  const workflow = parsed.ast?.body.find(
    (i): i is WorkflowDef => i.kind === "Workflow",
  );
  const statement = workflow?.main?.items[0];
  if (statement?.kind !== "ExpressionStatement")
    throw new EditRefusal("internal", "The reader didn't parse.");
  return {
    ...detach(statement.expression as MethodCall),
    receiver,
  };
}

/** The edits that make every caller read the migrated outputs as the typed process gives them (see the file header). */
function followReaders(
  state: EditState,
  path: string,
  process: LegacyProcess,
  outputs: ReturnType<typeof legacyProcessForm>["outputs"],
): {
  edits: { path: string; edit: TextEdit }[];
  files: { path: string; reads: number }[];
} {
  const emits = outputs.flatMap((o) =>
    o.kind === "qualified" && o.emit !== "" ? [o.emit] : [],
  );
  if (emits.length === 0) return { edits: [], files: [] };
  const record = outputs.length >= 2;
  const sites = declarationCalls(state.model, path, process.name.name);
  const edits: { path: string; edit: TextEdit }[] = [];
  const files: { path: string; reads: number }[] = [];
  for (const [item, { path: callerPath, calls }] of sitesByItem(sites)) {
    const file = state.model.file(callerPath)?.source as ScriptSourceFile;
    const locals = new Set(
      sites.filter((s) => s.path === callerPath).map((s) => s.localName),
    );
    const reads = outputReads(item, calls, locals, new Set(emits));
    let updated: Declaration = item as Declaration;
    let count = 0;
    if (record)
      for (const read of reads) {
        const node = read.node as PropertyExpr;
        updated = replaceNode(
          updated,
          node,
          fieldMap(state, node.object, read.name),
        );
        count++;
      }
    else {
      // a sole output is read as the call; a legacy `.out.name` stays as it is
      updated = rewriteReads(
        updated,
        reads,
        new Map(),
        new Set(emits),
      ) as Declaration;
      count = reads.filter((r) => !r.legacy).length;
    }
    if (updated === item) continue;
    edits.push({
      path: callerPath,
      edit: reprintDeclaration(
        file,
        item as Declaration,
        updated,
        state.parser.printer,
      ),
    });
    const entry = files.find((f) => f.path === callerPath);
    if (entry) entry.reads += count;
    else files.push({ path: callerPath, reads: count });
  }
  return { edits, files };
}
