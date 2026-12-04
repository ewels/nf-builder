// UpdateInclude (F-323, UX-41, AR-21): the Configure form of an include statement becomes its text. The source has to
// resolve and declare every entry; an alias change renames the old local name's uses in the file; an entry that is
// still used can't go. `rewriteInclude` is the pure rewrite the Code tab shares, with none of these checks.
import {
  type FieldProblem,
  type Include,
  type IncludeEntry,
  type IncludeEntryRow,
  type IncludeForm,
  NO_RANGE,
  type ScriptSourceFile,
  type TextEdit,
  type TextPatch,
  type UpdateInclude,
} from "@nf-builder/lang-core";
import { formChanged } from "../../form/form-diff";
import { includeForm } from "../../form/read-declarations";
import type { EditState } from "../apply";
import { isIdentifier } from "../names";
import { identifier, stringLiteral } from "../nodes";
import { referenceEdits } from "../references";
import { EditRefusal } from "../refusal";
import { reprintDeclaration } from "../splice";
import { carry, detach, invalidName, problem, refuse } from "./update-common";

const local = (row: { name: string; alias: string }): string =>
  row.alias === "" ? row.name : row.alias;

const unchanged = (row: IncludeEntryRow, entry: IncludeEntry | undefined) =>
  entry !== undefined &&
  entry.name.name === row.name &&
  (entry.alias?.name ?? "") === row.alias;

/** `include` with its source and entries as `form` has them: unchanged entries keep their node and comments. No checks. */
export function rewriteInclude(include: Include, form: IncludeForm): Include {
  const entries = form.entries.map((row): IncludeEntry => {
    const item = row.origin === null ? undefined : include.entries[row.origin];
    if (item && unchanged(row, item)) return item;
    const next: IncludeEntry = {
      kind: "IncludeEntry",
      name: identifier(row.name),
      alias: row.alias === "" ? null : identifier(row.alias),
      range: NO_RANGE,
    };
    return item ? carry(detach(next), item) : next;
  });
  return {
    ...include,
    entries,
    source:
      form.source === include.source.value
        ? include.source
        : stringLiteral(form.source),
  };
}

const lineOf = (file: ScriptSourceFile, offset: number): number =>
  file.text.slice(0, offset).split("\n").length;

export function updateInclude(
  state: EditState,
  command: UpdateInclude,
): TextPatch[] {
  const { path, index } = command;
  const model = state.model.file(path);
  if (model?.source.language !== "nextflow")
    throw new EditRefusal("not-found", `There is no script ${path}.`, path);
  const file = model.source as ScriptSourceFile;
  const resolved = model.includes[index];
  if (resolved?.kind !== "script")
    throw new EditRefusal(
      "not-found",
      `${path} has no include number ${index + 1}.`,
      path,
    );
  const { node, target } = resolved;
  const original = includeForm(node, target);
  const wanted: IncludeForm = {
    ...command.form,
    sourceReadOnly: original.sourceReadOnly,
    entriesReadOnly: original.entriesReadOnly,
  };
  if (!formChanged(original, wanted)) return [];

  const problems: FieldProblem[] = [];
  const sourceChanged = wanted.source !== original.source;
  const entriesChanged = formChanged(
    { ...original, source: "" },
    { ...wanted, source: "" },
  );
  // what the entries are checked against: the declarations of the file the source names
  let declared: ReadonlyMap<
    string,
    { declaration: { kind: string }; pipeline: boolean }
  > | null = null;
  if (original.sourceReadOnly && sourceChanged)
    problems.push(
      problem(
        "source",
        null,
        null,
        "A registry or plugin source can't be changed here. Edit it in the Code tab.",
      ),
    );
  else if (sourceChanged) {
    if (wanted.source.trim() === "" || /['"\\\r\n]/.test(wanted.source))
      problems.push(
        problem(
          "source",
          null,
          null,
          "Enter a path without quotes or backslashes.",
        ),
      );
    else {
      const next = state.model.rules.scriptInclude(
        path,
        wanted.source,
        state.model.tree,
      );
      if (next.kind !== "file")
        problems.push(
          problem(
            "source",
            null,
            null,
            next.kind === "missing"
              ? next.message
              : "That source can't be checked here. Edit it in the Code tab.",
          ),
        );
      else declared = declarationsOf(state, next.path, problems);
    }
  } else if (target.kind === "file")
    declared = declarationsOf(state, target.path, problems);
  else if (
    (target.kind === "missing" || target.kind === "external") &&
    entriesChanged
  )
    problems.push(
      problem(
        "source",
        null,
        null,
        target.kind === "missing"
          ? target.message
          : "That source can't be checked here. Edit it in the Code tab.",
      ),
    );
  // a plugin's entries can't be checked against anything
  if (original.entriesReadOnly && entriesChanged)
    problems.push(
      problem(
        "entries",
        null,
        null,
        "A plugin's entries can't be changed here. Edit them in the Code tab.",
      ),
    );

  if (wanted.entries.length === 0)
    problems.push(
      problem(
        "entries",
        null,
        null,
        "An include needs at least one entry. Delete it in the Code tab.",
      ),
    );

  // local names the file binds elsewhere: its own declarations and the other includes' entries
  const elsewhere = new Set<string>();
  for (const [name, d] of model.declarations)
    if (!d.pipeline) elsewhere.add(name);
  for (const other of model.includes)
    if (other.kind === "script" && other !== resolved)
      for (const e of other.entries)
        elsewhere.add((e.entry.alias ?? e.entry.name).name);
  const seen = new Set<string>();
  wanted.entries.forEach((row, i) => {
    const entry = node.entries[row.origin ?? -1];
    const same = row.origin !== null && unchanged(row, entry);
    if (!same || sourceChanged) {
      if (!isIdentifier(row.name))
        problems.push(problem("entries", i, "name", invalidName(row.name)));
      else if (row.alias !== "" && !isIdentifier(row.alias))
        problems.push(problem("entries", i, "alias", invalidName(row.alias)));
      else if (declared !== null) {
        const found = declared.get(row.name);
        if (!found)
          problems.push(
            problem(
              "entries",
              i,
              "name",
              `${row.name} isn't declared in ${sourceChanged ? wanted.source : original.source}.`,
            ),
          );
        else if (
          row.alias !== "" &&
          (found.declaration.kind === "Record" ||
            found.declaration.kind === "Enum")
        )
          problems.push(
            problem(
              "entries",
              i,
              "alias",
              "Records and enums are included under their own name.",
            ),
          );
        else if (row.alias === "" && found.pipeline)
          problems.push(
            problem(
              "entries",
              i,
              "alias",
              `${row.name} is included under an alias: give it a name.`,
            ),
          );
      }
    }
    const name = local(row);
    if (!same && elsewhere.has(name))
      problems.push(
        problem(
          "entries",
          i,
          "alias",
          `${name} is already defined or included in ${path}. Pick another name.`,
        ),
      );
    else if (seen.has(name))
      problems.push(
        problem("entries", i, "alias", `${name} is included twice.`),
      );
    seen.add(name);
  });
  if (problems.length > 0) refuse(problems, path);

  // an alias that changes renames its uses; a swap of two names is applied at once (the edits come from the same text)
  const edits: TextEdit[] = [];
  const kept = new Set<number>();
  for (const row of wanted.entries) {
    if (row.origin === null) continue;
    kept.add(row.origin);
    const entry = node.entries[row.origin];
    if (
      entry &&
      local({ name: entry.name.name, alias: entry.alias?.name ?? "" }) !==
        local(row)
    )
      edits.push(
        ...referenceEdits(file, (entry.alias ?? entry.name).name, local(row)),
      );
  }
  // an entry that goes can't be used
  const newLocals = new Set(wanted.entries.map(local));
  node.entries.forEach((entry, i) => {
    if (kept.has(i)) return;
    const old = (entry.alias ?? entry.name).name;
    if (newLocals.has(old)) return;
    const use = referenceEdits(file, old, old)[0];
    if (use)
      refuse(
        [
          problem(
            "entries",
            null,
            null,
            `${old} is still used on line ${lineOf(file, use.start)}. Change that code first.`,
          ),
        ],
        path,
      );
  });

  const updated = rewriteInclude(node, wanted);
  const removed = node.entries.filter((_, i) => !kept.has(i));
  const edit = reprintDeclaration(
    file,
    node,
    updated,
    state.parser.printer,
    removed,
  );
  return [
    {
      kind: "edit",
      path,
      edits: [...edits, edit].sort((a, b) => a.start - b.start),
    },
  ];
}

/** The names `path` can be included by, when it parses; a problem on `source` when it doesn't. */
function declarationsOf(
  state: EditState,
  path: string,
  problems: FieldProblem[],
) {
  const target = state.model.file(path);
  if (
    target?.source.language !== "nextflow" ||
    target.source.ast === null ||
    !target.source.problems.every((p) => p.source === "builder")
  ) {
    problems.push(
      problem("source", null, null, `${path} has code that doesn't parse.`),
    );
    return null;
  }
  return target.declarations;
}
