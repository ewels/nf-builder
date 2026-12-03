// Migrate to typed (F-322, UX-45, LA-10, LA-14): when a legacy process can be migrated, what the user chooses, and the typed
// text. The rule is narrow on purpose: only lines that map to typed code without a judgement call are accepted, and the
// types of the inputs are the user's. Several `emit:` outputs become one `record(...)` output (LA-37).

import type {
  LegacyInputRow,
  LegacyOutputRow,
  LegacyProcess,
  LegacyProcessForm,
  MethodCall,
  QualifiedItem,
  ScriptCatalogue,
  ScriptSourceFile,
  TextEdit,
} from "@nf-builder/lang-core";
import {
  type AstNode,
  type ExpressionStatement,
  walk,
} from "@nf-builder/lang-core";
import { declarationCalls, outputReads, sitesByItem } from "../edit/call-sites";
import { definitionStyles } from "../edit/guards";
import { attachedComments } from "../edit/nodes";
import { itemSpan } from "../edit/splice";
import type { ProjectModel } from "../model/project";
import {
  componentNames,
  legacyInputName,
  legacyProcessForm,
} from "./read-legacy";

export type MigrationBlock =
  | "input-qualifier"
  | "input-unnamed"
  | "input-options"
  | "output-qualifier"
  | "output-unnamed"
  | "output-options"
  | "output-glob"
  | "when"
  | "code-row"
  | "file-mixed"
  | "piped-call"
  | "whole-read";

/** An input the user types: the name it declares, its qualifier and the type offered (`Path` for a `path`, none for a `val`). */
export interface MigrationInput {
  readonly name: string;
  readonly qualifier: "val" | "path";
  readonly type: string;
}

const PLAIN = new Set(["val", "path"]);

/** The qualifier items of a line: its components for a `tuple`, else itself. */
const itemsOf = (
  row: Extract<LegacyInputRow | LegacyOutputRow, { kind: "qualified" }>,
): readonly QualifiedItem[] =>
  row.qualifier === "tuple" ? row.components : [row];

/** Why `process` of `path` can't be migrated, with a message for the user; null when it can. */
export function migrationBlock(
  model: ProjectModel,
  path: string,
  process: LegacyProcess,
  catalogue: ScriptCatalogue,
): { reason: MigrationBlock; message: string } | null {
  const file = model.file(path)?.source;
  if (file?.language !== "nextflow") return null;
  const block = (reason: MigrationBlock, message: string) => ({
    reason,
    message,
  });
  const name = process.name.name;
  const others = file.ast
    ? definitionStyles(file.ast)
    : { typed: [], legacy: [], tagged: [] };
  if (others.legacy.length > 1 || others.typed.length > 0)
    return block(
      "file-mixed",
      `${path} declares other processes or workflows. A script can't mix typed and legacy definitions: move ${name} to its own file first.`,
    );
  if (process.when)
    return block(
      "when",
      `${name} has a when: section, which typed processes don't have. Move the condition to the caller first.`,
    );
  const form = legacyProcessForm(file, process, catalogue);
  if (form.script.label === "shell")
    return block(
      "code-row",
      `${name} uses a shell: section, which typed processes don't have.`,
    );
  for (const [i, row] of form.inputs.entries()) {
    if (row.kind === "code")
      return block(
        "code-row",
        `Input line ${i + 1} of ${name} is code the form can't read: ${row.text}`,
      );
    for (const item of itemsOf(row)) {
      if (!PLAIN.has(item.qualifier))
        return block(
          "input-qualifier",
          `${name} has an ${item.qualifier} input. Only val and path inputs can be migrated.`,
        );
      if (item.options !== "")
        return block(
          "input-options",
          `An input of ${name} has options (${item.options}). Migrate it by hand in the Code tab.`,
        );
    }
    if (
      legacyDeclared(row).some((n) => n === "") ||
      (row.qualifier === "tuple" && row.components.length === 0)
    )
      return block(
        "input-unnamed",
        `An input of ${name} doesn't declare a name. A typed input needs one.`,
      );
    if (hasInnerComments(process.inputs?.items[i]))
      return block(
        "code-row",
        `An input line of ${name} has a comment inside it, which migrating would lose.`,
      );
  }
  const outputs = form.outputs;
  for (const [i, row] of outputs.entries()) {
    if (row.kind === "code")
      return block(
        "code-row",
        `Output line ${i + 1} of ${name} is code the form can't read: ${row.text}`,
      );
    for (const item of itemsOf(row)) {
      if (!PLAIN.has(item.qualifier))
        return block(
          "output-qualifier",
          `${name} has a ${item.qualifier} output. Only val and path outputs can be migrated.`,
        );
      if (item.options !== "")
        return block(
          "output-options",
          `An output of ${name} has options (${item.options}). Migrate it by hand in the Code tab.`,
        );
    }
    const glob = itemsOf(row).find(
      (item) => item.qualifier === "path" && isGlob(item.arg),
    );
    if (glob)
      return block(
        "output-glob",
        `An output of ${name} is a glob (${glob.arg}). A typed output needs files(...), a judgement the migration doesn't make: migrate it by hand in the Code tab.`,
      );
    if (row.options !== "" || row.optional || row.topic !== "")
      return block(
        "output-options",
        `An output of ${name} has options other than emit. Migrate it by hand in the Code tab.`,
      );
    if (outputs.length > 1 && row.emit === "")
      return block(
        "output-unnamed",
        `Output line ${i + 1} of ${name} has no emit name. With several outputs, each needs one to become a field.`,
      );
    if (hasInnerComments(process.outputs?.items[i]))
      return block(
        "code-row",
        `An output line of ${name} has a comment inside it, which migrating would lose.`,
      );
  }
  const sites = declarationCalls(model, path, name);
  const piped = sites.find((s) => s.call === null);
  if (piped)
    return block(
      "piped-call",
      `${name} is called with a pipe in ${piped.path}. Change that to a plain call first.`,
    );
  // several outputs become one record: readers other than `.<emit>` can't follow
  if (outputs.length >= 2) {
    const emits = new Set(
      outputs.flatMap((o) => (o.kind === "qualified" ? [o.emit] : [])),
    );
    for (const [item, { path: callerPath, calls }] of sitesByItem(sites)) {
      const locals = new Set(
        sites.filter((s) => s.path === callerPath).map((s) => s.localName),
      );
      if (usesWhole(item, calls, locals, emits))
        return block(
          "whole-read",
          `${callerPath} uses ${name}'s result other than through one output name (${name}.out, ${name}.out[0] or a whole result), which a record output changes. Change that code first.`,
        );
    }
  }
  return null;
}

/** A `path` argument with a glob character outside its `${...}` interpolations. */
const isGlob = (arg: string): boolean =>
  /[*?[{]/.test(arg.replace(/\$\{[^}]*\}/g, ""));

/** The name an input component or line declares. */
const nameOf = (item: QualifiedItem): string =>
  legacyInputName({ ...item, components: [] });

/**
 * Whether `item` uses the result of a call in `calls` other than as a bare statement or through `.<emit>`: a `.out` that
 * isn't followed by an emit name, a whole call result, or a variable holding one that is used whole.
 */
function usesWhole(
  item: AstNode,
  calls: readonly MethodCall[],
  locals: ReadonlySet<string>,
  emits: ReadonlySet<string>,
): boolean {
  const called = new Set<AstNode>(calls);
  const reads = outputReads(item, calls, locals, emits);
  const readObjects = new Set<AstNode>(
    reads.map((r) => (r.node as unknown as { object: AstNode }).object),
  );
  const holders = new Set<string>();
  const targets = new Set<AstNode>();
  const bare = new Set<AstNode>();
  walk(item, (n) => {
    const r = n as unknown as Record<string, unknown>;
    if (n.kind === "Assignment" && called.has(r.value as AstNode)) {
      const t = r.target as { kind: string; name?: string } & AstNode;
      if (t.kind === "Variable" && typeof t.name === "string") {
        holders.add(t.name);
        targets.add(t);
        bare.add(r.value as AstNode);
      }
    } else if (
      n.kind === "VariableDeclaration" &&
      called.has(r.initializer as AstNode)
    ) {
      for (const t of r.targets as { name: { name: string } }[])
        holders.add(t.name.name);
      bare.add(r.initializer as AstNode);
    } else if (n.kind === "ExpressionStatement")
      bare.add(r.expression as AstNode);
    return undefined;
  });
  let whole = false;
  walk(item, (n) => {
    const r = n as unknown as {
      object?: AstNode & { name?: string };
      property?: { name?: string };
      name?: string;
    };
    if (
      (called.has(n) && !bare.has(n) && !readObjects.has(n)) ||
      (n.kind === "Variable" &&
        holders.has(r.name as string) &&
        !targets.has(n) &&
        !readObjects.has(n)) ||
      (n.kind === "Property" &&
        r.property?.name === "out" &&
        r.object !== undefined &&
        (called.has(r.object) ||
          (r.object.kind === "Variable" &&
            locals.has(r.object.name as string))) &&
        !readObjects.has(n))
    )
      whole = true;
    return undefined;
  });
  return whole;
}

const legacyDeclared = (
  row: Extract<LegacyInputRow, { kind: "qualified" }>,
): string[] =>
  row.qualifier === "tuple" ? componentNames(row) : [legacyInputName(row)];

/** Whether a line has a comment inside it, one the migration would drop (those above and after it stay). */
function hasInnerComments(statement: ExpressionStatement | undefined): boolean {
  if (!statement) return false;
  const own =
    (statement.leadingComments?.length ?? 0) +
    (statement.trailingComments?.length ?? 0);
  return attachedComments(statement).length > own;
}

/** The inputs the user gives a type, in order: one per declared name. */
export function migrationInputs(form: LegacyProcessForm): MigrationInput[] {
  const out: MigrationInput[] = [];
  for (const row of form.inputs) {
    if (row.kind !== "qualified") continue;
    for (const item of itemsOf(row)) {
      const qualifier = item.qualifier === "path" ? "path" : "val";
      out.push({
        name: nameOf(item),
        qualifier,
        type: qualifier === "path" ? "Path" : "",
      });
    }
  }
  return out;
}

/** The typed value of an output component: `val(x)` is `x`, `path(p)` is `file(p)`. */
const typedValue = (item: QualifiedItem): string =>
  item.qualifier === "path" ? `file(${item.arg})` : item.arg;

/** The value an output line gives: its component or `tuple(...)` of components. */
const lineValue = (row: Extract<LegacyOutputRow, { kind: "qualified" }>) =>
  row.qualifier === "tuple"
    ? `tuple(${row.components.map(typedValue).join(", ")})`
    : typedValue(row);

/** A sole output: its value, named when it has an `emit:` so a legacy caller's `.out.name` still resolves. */
const sole = (row: Extract<LegacyOutputRow, { kind: "qualified" }>): string =>
  row.emit === "" ? lineValue(row) : `${row.emit} = ${lineValue(row)}`;

const indentAt = (text: string, offset: number): string => {
  const lineStart = text.lastIndexOf("\n", offset - 1) + 1;
  return /^[ \t]*/.exec(text.slice(lineStart, offset))?.[0] ?? "";
};

/**
 * The edits (offsets into the file) that turn the process's `input:` and `output:` lines into typed ones: everything else
 * (doc comment, directives, script, stub) stays as written. An input with no type is written `name: ` and refused by the
 * command.
 */
export function migrationEdits(
  file: ScriptSourceFile,
  process: LegacyProcess,
  form: LegacyProcessForm,
  types: ReadonlyMap<string, string>,
): TextEdit[] {
  const edits: TextEdit[] = [];
  const typeOf = (item: QualifiedItem): string => {
    const name = nameOf(item);
    return `${name}: ${(types.get(name) ?? "").trim()}`;
  };
  const section = (
    items: LegacyProcess["inputs"],
    lines: (indent: string) => string,
  ): void => {
    const first = items?.items[0];
    const last = items?.items.at(-1);
    if (!first || !last) return;
    edits.push({
      start: first.range.start,
      end: last.range.end,
      text: lines(indentAt(file.text, first.range.start)),
    });
  };
  section(process.inputs, (indent) =>
    form.inputs
      .map((row) =>
        row.kind !== "qualified"
          ? ""
          : row.qualifier === "tuple"
            ? `tuple(${row.components.map(typeOf).join(", ")})`
            : typeOf(row),
      )
      .join(`\n${indent}`),
  );
  const outputs = form.outputs.filter(
    (o): o is Extract<LegacyOutputRow, { kind: "qualified" }> =>
      o.kind === "qualified",
  );
  section(process.outputs, (indent) =>
    outputs.length === 1
      ? sole(outputs[0] as (typeof outputs)[number])
      : `record(\n${outputs
          .map((o) => `${indent}    ${o.emit}: ${lineValue(o)}`)
          .join(",\n")}\n${indent})`,
  );
  return edits;
}

/** The declaration text (doc comment to end) with `edits` of the file applied. */
export function applyToDeclaration(
  file: ScriptSourceFile,
  process: LegacyProcess,
  edits: readonly TextEdit[],
): string {
  const { start, end } = itemSpan(process);
  let text = file.text.slice(start, end);
  for (const e of [...edits].sort((a, b) => b.start - a.start))
    text = text.slice(0, e.start - start) + e.text + text.slice(e.end - start);
  return text;
}

/** The typed declaration text: the legacy text with its input and output lines migrated. */
export const typedProcessText = (
  file: ScriptSourceFile,
  process: LegacyProcess,
  form: LegacyProcessForm,
  types: ReadonlyMap<string, string>,
): string =>
  applyToDeclaration(file, process, migrationEdits(file, process, form, types));
