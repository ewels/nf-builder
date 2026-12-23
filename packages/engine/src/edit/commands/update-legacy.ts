// UpdateDeclaration for a legacy process (F-306, UX-41, UX-44, UX-45, LA-10, LA-21, AR-21): the Configure form's
// qualifier rows become the process's `input:` and `output:` lines. As for a typed process, unchanged rows keep their nodes
// and comments, and new and changed rows are written as text, parsed by the pack and detached. The process stays legacy:
// its rows are parsed under the file's own feature flags, so no edit adds `nextflow.enable.types` or a typed section.
// Calls follow the inputs (ADR 0066) and the readers of an output follow its `emit:` name (LA-21).
import {
  type AstNode,
  docTextProblem,
  type FieldProblem,
  type FormField,
  type LegacyInputRow,
  type LegacyOutputRow,
  type LegacyProcess,
  type LegacyProcessForm,
  NO_RANGE,
  type ScriptSourceFile,
  type Section,
  type TextPatch,
} from "@nf-builder/lang-core";
import { flagPrefix } from "../../form/declaration-text";
import { nextDoc } from "../../form/doc";
import { formChanged } from "../../form/form-diff";
import { legacyDeclared, legacyProcessForm } from "../../form/read-legacy";
import { docComment } from "../../form/read-process";
import {
  type LegacyRowChanges,
  legacyFormSource,
  legacyRowChanges,
} from "../../form/write-legacy";
import { FORM_PROCESS } from "../../form/write-rows";
import type { EditState } from "../apply";
import { declarationCalls, resultUsed } from "../call-sites";
import { isIdentifier } from "../names";
import { EditRefusal } from "../refusal";
import { reprintDeclaration } from "../splice";
import {
  callSiteEdits,
  holder,
  invalidName,
  legacyOutReaders,
  mergePatches,
  outputReaders,
  problem,
  rebuild,
  refuse,
  refuseParseProblems,
  renameUses,
  swap,
} from "./update-common";

type InputQualified = Extract<LegacyInputRow, { kind: "qualified" }>;
type OutputQualified = Extract<LegacyOutputRow, { kind: "qualified" }>;

/** What can be said about the form without parsing it. */
function checkForm(
  state: EditState,
  form: LegacyProcessForm,
  changes: LegacyRowChanges,
): FieldProblem[] {
  const out: FieldProblem[] = [];
  const docProblem = docTextProblem(form.description, true);
  if (docProblem) out.push(problem("description", null, null, docProblem));
  const sections = state.catalogue.processSections;
  const live = (list: readonly { name: string; deprecated: boolean }[]) =>
    new Set(list.filter((e) => !e.deprecated).map((e) => e.name));
  const inputQualifiers = live(sections.inputs);
  const outputQualifiers = live(sections.outputs);
  const bare = (qualifier: string) =>
    qualifier === "stdin" || qualifier === "stdout";

  /** The problems of one qualifier line, input or output. */
  const line = (
    section: "inputs" | "outputs",
    i: number,
    row: InputQualified | OutputQualified,
    qualifiers: ReadonlySet<string>,
  ) => {
    if (!qualifiers.has(row.qualifier))
      out.push(
        problem(
          section,
          i,
          "qualifier",
          `Pick ${section === "inputs" ? "an input" : "an output"} qualifier from the list.`,
        ),
      );
    if (row.qualifier === "tuple") {
      if (row.components.length === 0)
        out.push(
          problem(section, i, "components", "A tuple needs a component."),
        );
      row.components.forEach((c, j) => {
        if (
          !qualifiers.has(c.qualifier) ||
          c.qualifier === "tuple" ||
          c.qualifier === "each"
        )
          out.push(
            problem(
              section,
              i,
              `components.${j}.qualifier`,
              "Pick a qualifier for the component.",
            ),
          );
        else if (c.arg.trim() === "" && !bare(c.qualifier))
          out.push(
            problem(
              section,
              i,
              `components.${j}.arg`,
              `Enter a value for ${c.qualifier}.`,
            ),
          );
      });
    } else if (row.arg.trim() === "" && !bare(row.qualifier))
      out.push(
        problem(section, i, "arg", `Enter a value for ${row.qualifier}.`),
      );
  };

  const names = new Set<string>();
  form.inputs.forEach((row, i) => {
    if (row.kind !== "qualified") return;
    const own = legacyDeclared(row).filter((n) => n !== "");
    if (changes.rows.inputs[i]) {
      line("inputs", i, row, inputQualifiers);
      const text = docTextProblem(row.description, false);
      if (text) out.push(problem("inputs", i, "description", text));
      const clash = own.find((n) => names.has(n));
      if (clash !== undefined)
        out.push(
          problem(
            "inputs",
            i,
            "arg",
            `Another input is already called ${clash}.`,
          ),
        );
      for (const n of own)
        if (!isIdentifier(n))
          out.push(problem("inputs", i, "arg", invalidName(n)));
    }
    for (const n of own) names.add(n);
  });
  const emits = new Set<string>();
  form.outputs.forEach((row, i) => {
    if (row.kind !== "qualified") return;
    if (changes.rows.outputs[i]) {
      line("outputs", i, row, outputQualifiers);
      const text = docTextProblem(row.description, false);
      if (text) out.push(problem("outputs", i, "description", text));
      if (row.emit !== "" && !isIdentifier(row.emit))
        out.push(problem("outputs", i, "emit", invalidName(row.emit)));
      else if (row.emit !== "" && emits.has(row.emit))
        out.push(
          problem(
            "outputs",
            i,
            "emit",
            `Another output is already called ${row.emit}.`,
          ),
        );
    }
    if (row.emit !== "") emits.add(row.emit);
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
  if (changes.script && form.script.text.trim() === "")
    out.push(problem("script", null, "text", "Enter the script."));
  if (changes.stub && form.stub !== null && form.stub.trim() === "")
    out.push(problem("stub", null, "text", "Enter the stub or remove it."));
  return out;
}

/** The part of a row a parse problem is about, when the row is one line. */
function partOf(field: FormField): string | null {
  switch (field.section) {
    case "inputs":
    case "outputs":
      return "arg";
    case "directives":
      return "args";
    default:
      return null;
  }
}

/** The variables an input line declares that the form renamed, old name to new: the same line, with its identifiers in the same places. */
function inputRenames(
  original: LegacyProcessForm,
  form: LegacyProcessForm,
  changes: LegacyRowChanges,
): Map<string, string> {
  const renames = new Map<string, string>();
  form.inputs.forEach((row, i) => {
    if (
      row.kind !== "qualified" ||
      row.origin === null ||
      !changes.rows.inputs[i]
    )
      return;
    const before = original.inputs.find((r) => r.origin === row.origin);
    if (before?.kind !== "qualified") return;
    const was = legacyDeclared(before);
    const now = legacyDeclared(row);
    if (was.length !== now.length) return;
    was.forEach((w, j) => {
      const to = now[j] as string;
      if (w !== "" && to !== "" && w !== to) renames.set(w, to);
    });
  });
  return renames;
}

/** What the form does to the outputs, for the callers' readers: the `emit:` names renamed or dropped, and whether the lines moved. */
function outputChanges(original: LegacyProcessForm, form: LegacyProcessForm) {
  const kept = new Map<number, string>();
  for (const row of form.outputs)
    if (row.kind === "qualified" && row.origin !== null)
      kept.set(row.origin, row.emit);
  const renames = new Map<string, string>();
  const dropped: string[] = [];
  for (const row of original.outputs) {
    if (row.kind !== "qualified" || row.emit === "") continue;
    const now = kept.get(row.origin as number);
    if (now === undefined || now === "") dropped.push(row.emit);
    else if (now !== row.emit) renames.set(row.emit, now);
  }
  // a line in another place, or one fewer before it, shifts the positions `P.out[i]` counts
  const reshaped = original.outputs.some(
    (_, i) => form.outputs[i]?.origin !== i,
  );
  // the one emit that is left: typed callers read the call itself
  const collapse = new Set<string>();
  const left = form.outputs[0];
  if (
    original.outputs.length >= 2 &&
    form.outputs.length === 1 &&
    left?.kind === "qualified" &&
    left.origin !== null
  ) {
    const was = original.outputs[left.origin];
    if (was?.kind === "qualified" && was.emit !== "") collapse.add(was.emit);
  }
  return { renames, dropped, reshaped, collapse };
}

/** Refuses the output changes the callers' readers can't follow (ADR 0078's rules for emits, applied to `emit:`). */
function checkReaders(
  state: EditState,
  path: string,
  name: string,
  original: LegacyProcessForm,
  form: LegacyProcessForm,
  changes: ReturnType<typeof outputChanges>,
): void {
  const here = (message: string) =>
    refuse([problem("outputs", null, null, message)], path);
  if (changes.dropped.length > 0) {
    const reader = outputReaders(
      state,
      path,
      name,
      new Set(changes.dropped),
    )[0];
    if (reader)
      here(
        `${reader.path} reads ${name}'s output ${reader.name}. Change that code first.`,
      );
  }
  if (changes.reshaped) {
    const positional = legacyOutReaders(state, path, name).find(
      (r) => r.positional,
    );
    if (positional)
      here(
        `${positional.path} reads ${name}.out by position, which changing the outputs would shift. Change that code first.`,
      );
  }
  if (original.outputs.length > 0 && form.outputs.length === 0) {
    const out = legacyOutReaders(state, path, name)[0];
    const user =
      declarationCalls(state.model, path, name).find(
        (s) => s.call !== null && resultUsed(s.item, s.call),
      ) ?? (out ? { path: out.path } : undefined);
    if (user)
      here(`${user.path} uses the result of ${name}. Change that code first.`);
  }
}

export function updateLegacy(
  state: EditState,
  path: string,
  file: ScriptSourceFile,
  process: LegacyProcess,
  form: LegacyProcessForm,
): TextPatch[] {
  const name = process.name.name;
  const original = legacyProcessForm(file, process, state.catalogue);
  // the name is not applied here: a rename is its own command (RenameDeclaration)
  const wanted = { ...form, name: original.name };
  if (!formChanged(original, wanted)) return [];

  const changes = legacyRowChanges(original, wanted);
  const checked = checkForm(state, wanted, changes);
  if (checked.length > 0) refuse(checked, path);

  const { text, lines } = legacyFormSource(
    wanted,
    changes,
    flagPrefix(file, process),
  );
  const parse = state.parser.parseScript(text);
  refuseParseProblems(parse.problems, lines, partOf, path);
  const synthetic = parse.ast?.body.find(
    (i): i is LegacyProcess =>
      i.kind === "Process" && i.name.name === FORM_PROCESS && !i.typed,
  );
  if (!synthetic)
    throw new EditRefusal(
      "internal",
      "The form didn't parse as a legacy process.",
      path,
    );
  const outputs = outputChanges(original, wanted);
  checkReaders(state, path, name, original, wanted, outputs);

  // an input renamed in the form is renamed in the rows and sections the user didn't touch (F-303 point 4)
  const renames = inputRenames(original, wanted, changes);
  const untouched = <T extends AstNode>(
    node: T | null,
    kept: boolean,
  ): T | null =>
    node && kept && renames.size > 0 ? renameUses(node, renames) : node;
  const keepRows = <T extends AstNode>(
    section: Section<T> | null,
    rows: readonly { origin: number | null }[],
    changed: readonly boolean[],
  ): Section<T> | null => {
    if (!section || renames.size === 0) return section;
    const keptOrigins = new Set(
      rows.map((r) => r.origin).filter((o, i) => o !== null && !changed[i]),
    );
    return {
      ...section,
      items: section.items.map((item, i) =>
        keptOrigins.has(i) ? renameUses(item, renames) : item,
      ),
    };
  };
  const base: LegacyProcess = {
    ...process,
    directives: keepRows(
      process.directives,
      wanted.directives,
      changes.rows.directives,
    ),
    outputs: keepRows(process.outputs, wanted.outputs, changes.rows.outputs),
    when: untouched(process.when, true),
    exec: untouched(process.exec, !changes.script),
    stub: untouched(process.stub, !changes.stub),
  };
  const removed: AstNode[] = [];
  const keep = (
    rows: readonly { origin: number | null }[],
    changed: readonly boolean[],
  ) =>
    rows.map((r, i) => ({
      origin: r.origin,
      keep: r.origin !== null && !changed[i],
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

  const updated: LegacyProcess = {
    ...base,
    directives: rebuild(
      base.directives,
      synthetic.directives,
      keep(wanted.directives, changes.rows.directives),
      removed,
    ),
    inputs: rebuild(
      base.inputs,
      synthetic.inputs,
      keep(wanted.inputs, changes.rows.inputs),
      removed,
    ),
    outputs: rebuild(
      base.outputs,
      synthetic.outputs,
      keep(wanted.outputs, changes.rows.outputs),
      removed,
    ),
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
      origins: wanted.inputs.map((row) => row.origin),
      inputCount: process.inputs?.items.length ?? 0,
      outputs: outputs.renames,
      collapse: outputs.collapse,
      // a sole output is read without its name in typed code: only `.out.name` follows its rename
      legacyOnly: original.outputs.length === 1,
    }),
  ]);
}
