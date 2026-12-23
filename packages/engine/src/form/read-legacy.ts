// Reading a legacy process into the Configure form (F-306, UX-41, LA-10, LA-21): each `input:` and `output:` line is a
// qualifier with its argument and named options, or a `tuple` of such components. What the form can't model (a
// deprecated or unknown qualifier, a closure argument) stays a code row and is kept as written.
import type {
  Argument,
  CatalogueEntry,
  Expression,
  ExpressionStatement,
  LegacyInputRow,
  LegacyOutputRow,
  LegacyProcess,
  LegacyProcessForm,
  NamedArgument,
  ParsedDoc,
  QualifiedItem,
  ScriptCatalogue,
  ScriptSourceFile,
} from "@nf-builder/lang-core";
import { parseDocComment, returnFor } from "@nf-builder/lang-core";
import {
  directiveRows,
  docComment,
  keptDocTags,
  sectionText,
} from "./read-process";

const slice = (
  file: ScriptSourceFile,
  node: { range: { start: number; end: number } },
): string => file.text.slice(node.range.start, node.range.end);

const IDENTIFIER = /^[A-Za-z_]\w*$/;

/** A qualifier call split into its positional and named arguments: `path x, stageAs: 'y'`, `tuple val(a), path(b)`, a bare `stdin`. */
interface QualifierCall {
  readonly name: string;
  readonly positional: readonly Expression[];
  readonly named: readonly NamedArgument[];
}

function callOf(e: Expression): QualifierCall | null {
  if (e.kind === "Variable") return { name: e.name, positional: [], named: [] };
  if (
    e.kind !== "MethodCall" ||
    e.receiver !== null ||
    e.method.kind !== "Identifier" ||
    e.closures.length > 0
  )
    return null;
  const args: readonly Argument[] = e.args;
  return {
    name: e.method.name,
    positional: args.filter((a): a is Expression => a.kind !== "NamedArgument"),
    named: args.filter((a): a is NamedArgument => a.kind === "NamedArgument"),
  };
}

/** The identifier a line declares, which names its `@param` tag and the variable the script reads; "" for a line that declares none. */
export function legacyInputName(row: {
  readonly qualifier: string;
  readonly arg: string;
  readonly components: readonly QualifiedItem[];
}): string {
  if (row.qualifier === "tuple" || row.components.length > 0) return "";
  // `env 'FOO'` names an environment variable the script reads as $FOO, not an input name to describe or rename
  if (row.qualifier === "env") return "";
  if (row.qualifier === "each") {
    // `each path(x)` declares x through the inner qualifier
    const inner = /^\w+\(\s*([A-Za-z_]\w*)\s*(?:,[^)]*)?\)$/.exec(row.arg);
    if (inner) return inner[1] as string;
  }
  return IDENTIFIER.test(row.arg) ? row.arg : "";
}

/** The identifiers a `tuple` line's components declare ("" for a component that declares none). */
export const componentNames = (row: {
  readonly components: readonly QualifiedItem[];
}): string[] =>
  row.components.map((c) => legacyInputName({ ...c, components: [] }));

/** The identifiers an input line declares: its own, or one per component of a tuple ("" where it declares none). */
export const legacyDeclared = (row: {
  readonly qualifier: string;
  readonly arg: string;
  readonly components: readonly QualifiedItem[];
}): string[] =>
  row.qualifier === "tuple" ? componentNames(row) : [legacyInputName(row)];

type Spanned = {
  readonly range: { readonly start: number; readonly end: number };
};

const joined = (file: ScriptSourceFile, nodes: readonly Spanned[]): string =>
  nodes.map((n) => slice(file, n)).join(", ");

/** The line as a qualifier item and, for a `tuple`, its components; null when the form can't model it. */
function qualified(
  file: ScriptSourceFile,
  call: QualifierCall,
  allowed: ReadonlySet<string>,
): { item: QualifiedItem; components: QualifiedItem[] } | null {
  if (!allowed.has(call.name)) return null;
  if (call.name === "tuple") {
    const components: QualifiedItem[] = [];
    for (const arg of call.positional) {
      const inner = callOf(arg);
      // a component is a plain qualifier: not another tuple or an each, and not a bare variable
      if (
        inner === null ||
        arg.kind === "Variable" ||
        !allowed.has(inner.name) ||
        inner.name === "tuple" ||
        inner.name === "each"
      )
        return null;
      components.push({
        qualifier: inner.name,
        arg: joined(file, inner.positional),
        options: joined(file, inner.named),
      });
    }
    return {
      item: {
        qualifier: "tuple",
        arg: "",
        options: joined(file, call.named),
      },
      components,
    };
  }
  const arg = joined(file, call.positional);
  // `each` over a tuple is kept as written
  if (call.name === "each" && /^tuple\b/.test(arg)) return null;
  return {
    item: {
      qualifier: call.name,
      arg,
      options: joined(file, call.named),
    },
    components: [],
  };
}

const allowedSet = (list: readonly CatalogueEntry[]): ReadonlySet<string> =>
  new Set(list.filter((e) => !e.deprecated).map((e) => e.name));

function inputRow(
  file: ScriptSourceFile,
  statement: ExpressionStatement,
  origin: number,
  allowed: ReadonlySet<string>,
  doc: ParsedDoc,
): LegacyInputRow {
  const call = callOf(statement.expression);
  const found = call === null ? null : qualified(file, call, allowed);
  if (found === null)
    return { origin, kind: "code", text: slice(file, statement) };
  const row = {
    origin,
    kind: "qualified" as const,
    qualifier: found.item.qualifier,
    arg: found.item.arg,
    options: found.item.options,
    components: found.components,
  };
  const name = legacyInputName(row);
  return {
    ...row,
    description:
      name === "" ? "" : (doc.params.find((e) => e.name === name)?.text ?? ""),
  };
}

/** What an output line's named arguments say, apart from the rest, which stay in `options`. */
function outputOptions(
  file: ScriptSourceFile,
  named: readonly NamedArgument[],
): { emit: string; optional: boolean; topic: string; options: string } {
  let emit = "";
  let optional = false;
  let topic = "";
  const rest: NamedArgument[] = [];
  for (const arg of named) {
    const key = arg.name.kind === "Identifier" ? arg.name.name : "";
    if (key === "emit" && emit === "") emit = slice(file, arg.value);
    else if (
      key === "optional" &&
      arg.value.kind === "Boolean" &&
      arg.value.value
    )
      optional = true;
    else if (key === "topic" && topic === "") topic = slice(file, arg.value);
    else rest.push(arg);
  }
  return { emit, optional, topic, options: joined(file, rest) };
}

function outputRow(
  file: ScriptSourceFile,
  statement: ExpressionStatement,
  origin: number,
  allowed: ReadonlySet<string>,
  doc: ParsedDoc,
  names: readonly string[],
): LegacyOutputRow {
  const call = callOf(statement.expression);
  const found =
    call === null ? null : qualified(file, { ...call, named: [] }, allowed);
  if (call === null || found === null)
    return { origin, kind: "code", text: slice(file, statement) };
  const options = outputOptions(file, call.named);
  return {
    origin,
    kind: "qualified",
    qualifier: found.item.qualifier,
    arg: found.item.arg,
    options: options.options,
    components: found.components,
    emit: options.emit,
    optional: options.optional,
    topic: options.topic,
    description: returnFor(doc, options.emit, names),
  };
}

/** The `emit:` of an output line as written, "" for none: the doc comment's name for it. */
function emitName(
  file: ScriptSourceFile,
  statement: ExpressionStatement,
): string {
  const call = callOf(statement.expression);
  return call === null ? "" : outputOptions(file, call.named).emit;
}

/** The Configure form of a legacy process, rows in source order. */
export function legacyProcessForm(
  file: ScriptSourceFile,
  process: LegacyProcess,
  catalogue: ScriptCatalogue,
): LegacyProcessForm {
  const known = new Map(catalogue.directives.map((d) => [d.name, d]));
  const doc = parseDocComment(docComment(process)?.text ?? "");
  const inputAllowed = allowedSet(catalogue.processSections.inputs);
  const outputAllowed = allowedSet(catalogue.processSections.outputs);
  const inputs = (process.inputs?.items ?? []).map((statement, i) =>
    inputRow(file, statement, i, inputAllowed, doc),
  );
  const outputItems = process.outputs?.items ?? [];
  const names = outputItems.map((statement) => emitName(file, statement));
  const outputs = outputItems.map((statement, i) =>
    outputRow(file, statement, i, outputAllowed, doc, names),
  );
  const owned = new Set<string>();
  const components = new Set<string>();
  for (const row of inputs)
    if (row.kind === "qualified") {
      const name = legacyInputName(row);
      if (name !== "") owned.add(name);
      for (const c of componentNames(row)) if (c !== "") components.add(c);
    }
  const label = process.exec?.label;
  return {
    kind: "legacyProcess",
    name: process.name.name,
    description: doc.description,
    // a line kept as code has no row, so its tag is kept
    docKept: keptDocTags(
      doc,
      owned,
      components,
      new Set(
        outputs.flatMap((row) => (row.kind === "qualified" ? [row.emit] : [])),
      ),
    ),
    inputs,
    outputs,
    directives: directiveRows(file, process.directives, known),
    script: {
      label: label === "exec" || label === "shell" ? label : "script",
      text: sectionText(file, process.exec),
    },
    stub: process.stub ? sectionText(file, process.stub) : null,
    kept: process.when ? ["when: section"] : [],
  };
}
