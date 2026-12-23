// UpdateDeclaration for a named workflow (F-316, UX-41, UX-46, UX-51, AR-21): the form's takes and emits become the
// workflow's `take:` and `emit:` sections. Call sites follow: a removed or moved take drops or moves the argument, a
// renamed emit renames its reads, and a removed emit that a caller reads by name refuses (ADR 0068).
import {
  type AstNode,
  docTextProblem,
  type EmitRow,
  type ExpressionStatement,
  type FieldProblem,
  type NamedOutput,
  NO_RANGE,
  type ScriptSourceFile,
  type Section,
  type TakeRow,
  type TextPatch,
  type TypedName,
  type WorkflowDef,
  type WorkflowForm,
} from "@nf-builder/lang-core";
import { nextDoc } from "../../form/doc";
import { formChanged } from "../../form/form-diff";
import { docComment } from "../../form/read-process";
import { workflowForm } from "../../form/read-workflow";
import type { EditState } from "../apply";
import { declarationCalls, resultUsed } from "../call-sites";
import { builtinNames, isIdentifier, namesInWorkflow } from "../names";
import { identifier, nullLiteral, variable } from "../nodes";
import { EditRefusal } from "../refusal";
import { reprintDeclaration } from "../splice";
import { parseType } from "./take-emit";
import {
  callSiteEdits,
  carry,
  detach,
  holder,
  invalidName,
  legacyOutReaders,
  mergePatches,
  outputReaders,
  problem,
  refuse,
  renameUses,
  usesOf,
} from "./update-common";

/** The problems that need only the form and the workflow, with the row each is about. */
function checkForm(
  state: EditState,
  def: WorkflowDef,
  original: WorkflowForm,
  form: WorkflowForm,
): FieldProblem[] {
  const out: FieldProblem[] = [];
  const where = `Workflow ${form.name}`;
  const docProblem = docTextProblem(form.description, true);
  if (docProblem) out.push(problem("description", null, null, docProblem));
  const builtin = builtinNames(state.catalogue);
  const used = namesInWorkflow(def);
  const takeNames = new Set<string>();
  const emitNames = new Set<string>();
  form.emits.forEach((row, i) => {
    if (row.kind === "named" && row.name !== "") emitNames.add(row.name);
    if (row.kind !== "named") return;
    const text = docTextProblem(row.description, false);
    if (text) out.push(problem("emits", i, "description", text));
  });
  form.takes.forEach((row, i) => {
    const text = docTextProblem(row.description, false);
    if (text) out.push(problem("takes", i, "description", text));
    const was = original.takes.find((t) => t.origin === row.origin);
    const renamed = was === undefined || was.name !== row.name;
    if (renamed) {
      if (!isIdentifier(row.name))
        out.push(problem("takes", i, "name", invalidName(row.name)));
      else if (takeNames.has(row.name))
        out.push(
          problem(
            "takes",
            i,
            "name",
            `Another take is already called ${row.name}.`,
          ),
        );
      else if (builtin.has(row.name))
        out.push(
          problem(
            "takes",
            i,
            "name",
            `"${row.name}" is a built-in name in Nextflow. Pick another take name.`,
          ),
        );
      else if (used.has(row.name) || emitNames.has(row.name))
        out.push(
          problem(
            "takes",
            i,
            "name",
            `"${row.name}" is already used in ${where}. Pick another take name.`,
          ),
        );
    }
    takeNames.add(row.name);
    if (was === undefined || was.type !== row.type) {
      const type = row.type.trim();
      if (form.typed && type === "")
        out.push(
          problem(
            "takes",
            i,
            "type",
            `${where} is typed, so the take needs a type, for example Channel<Path>.`,
          ),
        );
      else if (form.typed && parseType(state, type) === null)
        out.push(
          problem(
            "takes",
            i,
            "type",
            `"${row.type}" isn't a type Nextflow accepts here.`,
          ),
        );
      else if (!form.typed && type !== "")
        out.push(
          problem(
            "takes",
            i,
            "type",
            `${where} is a legacy workflow, so its takes have no type.`,
          ),
        );
    }
  });
  const seen = new Set<string>();
  form.emits.forEach((row, i) => {
    if (row.kind !== "named") return;
    const was = original.emits.find((e) => e.origin === row.origin);
    const changed =
      was === undefined || was.kind !== "named" || was.name !== row.name;
    if (changed) {
      if (!isIdentifier(row.name))
        out.push(problem("emits", i, "name", invalidName(row.name)));
      else if (seen.has(row.name))
        out.push(
          problem(
            "emits",
            i,
            "name",
            `Another emit is already called ${row.name}.`,
          ),
        );
      // `log` passes lint but fails at run time (docs/research/upstream-bugs.md 27)
      else if (row.name === "log")
        out.push(
          problem(
            "emits",
            i,
            "name",
            `"log" clashes with the built-in log in Nextflow, and the run fails. Pick another emit name.`,
          ),
        );
      else if (builtin.has(row.name))
        out.push(
          problem(
            "emits",
            i,
            "name",
            `"${row.name}" is a built-in name in Nextflow. Pick another emit name.`,
          ),
        );
    }
    seen.add(row.name);
    const wasType = was?.kind === "named" ? was.type : undefined;
    if (wasType !== row.type) {
      const type = row.type.trim();
      if (form.typed && type === "")
        out.push(
          problem(
            "emits",
            i,
            "type",
            `${where} is typed, so the emit needs a type, for example Channel<Path>.`,
          ),
        );
      else if (form.typed && parseType(state, type) === null)
        out.push(
          problem(
            "emits",
            i,
            "type",
            `"${row.type}" isn't a type Nextflow accepts here.`,
          ),
        );
      else if (!form.typed && type !== "")
        out.push(
          problem(
            "emits",
            i,
            "type",
            `${where} is a legacy workflow, so its emits have no type.`,
          ),
        );
    }
  });
  // takes are unfed when added (ADR 0068), so they go after the ones the calls pass
  const firstNew = form.takes.findIndex((t) => t.origin === null);
  if (
    firstNew >= 0 &&
    form.takes.slice(firstNew).some((t) => t.origin !== null)
  )
    out.push(
      problem(
        "takes",
        firstNew,
        "name",
        "Add new takes after the existing ones.",
      ),
    );
  if (original.emits.length === 1 && form.emits.length > 1)
    out.push(
      problem(
        "emits",
        null,
        null,
        `${form.name}'s only emit is read directly at its call sites; adding a second one would break them.`,
      ),
    );
  // an emit row the form can't model stays: it has no name here to rename or remove it by
  for (const row of original.emits)
    if (row.kind === "code" && !form.emits.some((e) => e.origin === row.origin))
      out.push(
        problem(
          "emits",
          null,
          null,
          `${row.text} can't be removed here. Remove it in the Code tab.`,
        ),
      );
  return out;
}

/** A take row as its item: the original's node when its name and type are as they were. */
function takeItem(
  state: EditState,
  row: TakeRow,
  item: TypedName | undefined,
  was: TakeRow | undefined,
): TypedName {
  const renamed = !item || item.name.name !== row.name;
  const retyped = !was || was.type !== row.type;
  if (item && !renamed && !retyped) return item;
  const next: TypedName = {
    kind: "TypedName",
    name: renamed || !item ? identifier(row.name) : item.name,
    type:
      retyped || !item
        ? row.type.trim() === ""
          ? null
          : parseType(state, row.type)
        : item.type,
    range: NO_RANGE,
  };
  return item ? carry(detach(next), item) : next;
}

function section<T extends AstNode>(
  original: Section<T> | null,
  label: "take" | "emit",
  items: readonly T[],
  removed: AstNode[],
): Section<T> | null {
  if (items.length === 0) {
    if (original) removed.push(original);
    return null;
  }
  return original
    ? { ...original, items }
    : { kind: "Section", label, labelRange: null, items, range: NO_RANGE };
}

export function updateWorkflow(
  state: EditState,
  path: string,
  file: ScriptSourceFile,
  def: WorkflowDef,
  form: WorkflowForm,
): TextPatch[] {
  const name = def.name?.name ?? "";
  const original = workflowForm(file, def);
  // the name is not applied here: a rename is its own command (RenameDeclaration)
  const wanted: WorkflowForm = { ...form, name, typed: original.typed };
  if (!formChanged(original, wanted)) return [];
  const checked = checkForm(state, def, original, wanted);
  if (checked.length > 0) refuse(checked, path);

  const removed: AstNode[] = [];
  const takes = def.takes?.items ?? [];
  const emits = def.emits?.items ?? [];
  // takes renamed in the form are renamed where the body reads them
  const renames = new Map<string, string>();
  for (const row of wanted.takes) {
    const was = original.takes.find((t) => t.origin === row.origin);
    if (was && was.name !== row.name) renames.set(was.name, row.name);
  }
  // a removed take the body still reads refuses
  const kept = new Set(wanted.takes.map((t) => t.origin));
  const gone = original.takes.filter((t) => !kept.has(t.origin));
  const body = [def.main, def.emits, def.onComplete, def.onError].filter(
    (n): n is NonNullable<typeof n> => n !== null,
  );
  for (const take of gone) {
    if (body.some((n) => usesOf(n, new Set([take.name])).length > 0))
      refuse(
        [
          problem(
            "takes",
            null,
            null,
            `${take.name} is still used in ${name}. Disconnect its uses first.`,
          ),
        ],
        path,
      );
  }
  for (const item of takes)
    if (!wanted.takes.some((t) => t.origin === takes.indexOf(item)))
      removed.push(item);

  const takeItems = wanted.takes.map((row) => {
    const item = row.origin === null ? undefined : takes[row.origin];
    return takeItem(
      state,
      row,
      item,
      original.takes.find((t) => t.origin === row.origin),
    );
  });
  const emitItems = wanted.emits.flatMap(
    (row): (NamedOutput | ExpressionStatement)[] => {
      const item = row.origin === null ? undefined : emits[row.origin];
      if (row.kind === "code") return item ? [renameUses(item, renames)] : [];
      return [
        emitItem(
          state,
          row,
          item?.kind === "NamedOutput" ? item : undefined,
          original.emits.find((e) => e.origin === row.origin),
          renames,
        ),
      ];
    },
  );
  for (const [i, item] of emits.entries())
    if (!wanted.emits.some((e) => e.origin === i)) removed.push(item);

  // emits read by name: removing one a caller reads refuses; a callee left with one is read directly
  const keptNames = new Map<number, string>();
  for (const row of wanted.emits)
    if (row.kind === "named" && row.origin !== null)
      keptNames.set(row.origin, row.name);
  const dropped = original.emits.flatMap((e) =>
    e.kind === "named" && !keptNames.has(e.origin as number) ? [e.name] : [],
  );
  if (dropped.length > 0) {
    const reader = outputReaders(state, path, name, new Set(dropped))[0];
    if (reader)
      refuse(
        [
          problem(
            "emits",
            null,
            null,
            `${reader.path} reads ${name}'s emit ${reader.name}. Change that code first.`,
          ),
        ],
        path,
      );
  }
  // a legacy caller reading `W.out[i]` by position would read another emit once one goes
  if (dropped.length > 0) {
    const positional = legacyOutReaders(state, path, name).find(
      (r) => r.positional,
    );
    if (positional)
      refuse(
        [
          problem(
            "emits",
            null,
            null,
            `${positional.path} reads ${name}.out by position, which removing an emit would change. Change that code first.`,
          ),
        ],
        path,
      );
  }
  // a workflow left with no emit has no result: a call that uses it, or reads its `.out`, refuses
  if (original.emits.length > 0 && wanted.emits.length === 0) {
    const out = legacyOutReaders(state, path, name)[0];
    const user =
      declarationCalls(state.model, path, name).find(
        (s) => s.call !== null && resultUsed(s.item, s.call),
      ) ?? (out ? { path: out.path } : undefined);
    if (user)
      refuse(
        [
          problem(
            "emits",
            null,
            null,
            `${user.path} uses the result of ${name}. Change that code first.`,
          ),
        ],
        path,
      );
  }
  const outputs = new Map<string, string>();
  for (const row of original.emits)
    if (row.kind === "named") {
      const now = keptNames.get(row.origin as number);
      if (now !== undefined && now !== row.name) outputs.set(row.name, now);
    }
  // the readers of the one emit that is left read the call itself (by the name it had)
  const collapse = new Set<string>();
  const left = wanted.emits[0];
  if (
    original.emits.length >= 2 &&
    wanted.emits.length === 1 &&
    left?.kind === "named" &&
    left.origin !== null
  ) {
    const was = original.emits[left.origin];
    if (was?.kind === "named") collapse.add(was.name);
  }

  // Nextflow needs a `main:` or an `emit:` after `take:` (checked with nextflow lint)
  if (takeItems.length > 0 && def.main === null && emitItems.length === 0)
    refuse(
      [
        problem(
          "emits",
          null,
          null,
          `${name} needs a step or an emit after its takes. Add one first.`,
        ),
      ],
      path,
    );

  let leading = def.leadingComments;
  const doc = docComment(def);
  const docNext = nextDoc(doc, original, wanted, path);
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

  const rename = <T extends AstNode>(node: T | null): T | null =>
    node && renames.size > 0 ? renameUses(node, renames) : node;
  const updated: WorkflowDef = {
    ...def,
    takes: section(def.takes, "take", takeItems, removed),
    main: rename(def.main),
    emits: section(def.emits, "emit", emitItems, removed),
    onComplete: rename(def.onComplete),
    onError: rename(def.onError),
    ...(leading ? { leadingComments: leading } : {}),
  };
  const edit = reprintDeclaration(
    file,
    def,
    updated,
    state.parser.printer,
    removed,
  );
  return mergePatches([
    { path, edit },
    ...callSiteEdits(state, path, name, {
      origins: wanted.takes.map((t) => t.origin),
      inputCount: takes.length,
      outputs,
      collapse,
      legacyOnly: original.emits.length === 1 && wanted.emits.length === 1,
      unfed: true,
      fix: "change its arguments in the Code tab",
    }),
  ]);
}

/** An emit row as its item: the original's node when its name and type are as they were. */
function emitItem(
  state: EditState,
  row: Extract<EmitRow, { kind: "named" }>,
  item: NamedOutput | undefined,
  was: EmitRow | undefined,
  renames: ReadonlyMap<string, string>,
): NamedOutput {
  const type = row.type.trim() === "" ? null : parseType(state, row.type);
  if (!item)
    return {
      kind: "NamedOutput",
      name: identifier(row.name),
      type,
      value: nullLiteral(),
      range: NO_RANGE,
    };
  const base = renameUses(item, renames);
  const renamed = item.name.name !== row.name;
  const retyped = was?.kind !== "named" || was.type !== row.type;
  // `emit: reads` reads the take of its own name: when that take is renamed, the emit keeps its name and reads the new one
  const through = item.value === null ? renames.get(item.name.name) : undefined;
  if (!renamed && !retyped && through === undefined) return base;
  return carry(
    detach({
      ...base,
      name: renamed ? identifier(row.name) : base.name,
      type: retyped ? type : base.type,
      // `emit: x` reads the variable of its name: keep that after a rename
      value:
        base.value ??
        (through !== undefined
          ? variable(through)
          : renamed
            ? variable(item.name.name)
            : null),
    }),
    item,
  );
}
