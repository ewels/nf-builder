// Reading a typed process into the Configure form (F-303, UX-41) and the choices the form offers (UX-41, LA-34).
import type {
  AstNode,
  CatalogueEntry,
  Comment,
  ConfigRules,
  ConfigValueKind,
  DirectiveChoice,
  DirectiveRow,
  Expression,
  ExpressionStatement,
  FormChoices,
  InputRow,
  OutputRow,
  ParsedDoc,
  ProcessInput,
  RecordOutputField,
  ScriptCatalogue,
  ScriptSourceFile,
  Section,
  StageChoice,
  StageRow,
  TopicRow,
  TypedName,
  TypedProcess,
  TypedProcessForm,
  ValueMode,
} from "@nf-builder/lang-core";
import {
  parseDocComment,
  returnFor,
  unnamedReturn,
} from "@nf-builder/lang-core";
import { firstParagraph, plainText } from "../palette-view";
import { readValueMode } from "./value-mode";

const slice = (file: ScriptSourceFile, node: AstNode): string =>
  file.text.slice(node.range.start, node.range.end);

/** The doc comment of a declaration: the last doc comment before it. */
export function docComment(declaration: AstNode): Comment | null {
  const docs = (declaration.leadingComments ?? []).filter(
    (c) => c.kind === "doc",
  );
  return docs.at(-1) ?? null;
}

/** `name args` of a statement that is a plain directive-style call (`only`: its one plain argument, if it has just one); null for anything else. */
export function callParts(
  file: ScriptSourceFile,
  statement: ExpressionStatement,
): { name: string; args: string; only: Expression | null } | null {
  const e = statement.expression;
  if (e.kind !== "MethodCall" || e.receiver !== null) return null;
  if (e.method.kind !== "Identifier") return null;
  let args = file.text.slice(e.method.range.end, e.range.end).trim();
  if (e.parens) {
    if (e.closures.length > 0) return null;
    args = args.slice(1, -1).trim();
  }
  const [first] = e.args;
  const only =
    e.args.length === 1 && first !== undefined && first.kind !== "NamedArgument"
      ? first
      : null;
  return { name: e.method.name, args, only };
}

/** The `value >> 'topic'` parts of a topic statement; null for anything else. */
export function emitParts(
  statement: ExpressionStatement,
): { topic: string; left: Expression } | null {
  const e = statement.expression;
  if (e.kind !== "Binary" || e.operator !== ">>" || e.right.kind !== "String")
    return null;
  return { topic: e.right.value, left: e.left };
}

const noQuestion = (text: string): string => text.replace(/\?$/, "");

const inputRow = (
  file: ScriptSourceFile,
  item: ProcessInput,
  origin: number,
  doc: ParsedDoc,
): InputRow => {
  if (item.kind === "RecordInput")
    return {
      origin,
      kind: "record",
      fields: item.fields.map((f, i) => ({
        origin: i,
        name: f.name.name,
        type: f.type ? noQuestion(slice(file, f.type)) : "",
        nullable: f.type?.nullable ?? false,
        description: doc.params.find((e) => e.name === f.name.name)?.text ?? "",
      })),
      description: "",
    };
  if (item.kind !== "TypedName")
    return { origin, kind: "code", text: slice(file, item) };
  const typed = item as TypedName;
  return {
    origin,
    kind: "named",
    name: typed.name.name,
    type: typed.type ? noQuestion(slice(file, typed.type)) : "",
    nullable: typed.type?.nullable ?? false,
    description: doc.params.find((e) => e.name === typed.name.name)?.text ?? "",
  };
};

/** The fields of `record(a: x, b: y)` written as a plain call of named arguments; null for anything else. */
export function recordFields(
  expr: Expression,
  file: ScriptSourceFile,
): RecordOutputField[] | null {
  if (
    expr.kind !== "MethodCall" ||
    expr.receiver !== null ||
    expr.method.kind !== "Identifier" ||
    expr.method.name !== "record" ||
    !expr.parens ||
    expr.closures.length > 0 ||
    expr.args.length === 0
  )
    return null;
  const fields: RecordOutputField[] = [];
  for (const arg of expr.args) {
    if (arg.kind !== "NamedArgument" || arg.name.kind !== "Identifier")
      return null;
    const read = readValueMode(arg.value, file, true);
    fields.push({ name: arg.name.name, mode: read.mode, value: read.text });
  }
  return fields;
}

/** The component names of a record or tuple input: their `@param` tags are kept as written. */
const componentNames = (item: ProcessInput): string[] =>
  item.kind === "RecordInput"
    ? item.fields.map((f) => f.name.name)
    : item.kind === "TupleInput"
      ? item.components.map((c) => c.name.name)
      : [];

/**
 * The tags the form has no row for, as written: those of record and tuple inputs (`components`), tags that name no
 * input (`owned`) or output, and unknown tags (ADR 0072). A bullet is kept as the tag that says the same.
 */
export function keptDocTags(
  doc: ParsedDoc,
  owned: ReadonlySet<string>,
  components: ReadonlySet<string>,
  outputNames: ReadonlySet<string>,
): string[] {
  const unnamed = unnamedReturn(doc, [...outputNames]);
  // the unnamed `@return` is a row's when there is an unnamed output, or a named one with no tag of its own
  const taken = [...outputNames].some(
    (n) => n === "" || !doc.returns.some((e) => e.name === n),
  );
  const params = doc.params.filter(
    (e) => e.name !== null && !owned.has(e.name),
  );
  return [
    // tags of record and tuple inputs first, in input order
    ...params.filter((e) => components.has(e.name as string)),
    ...params.filter((e) => !components.has(e.name as string)),
    ...doc.returns.filter((e) =>
      e === unnamed
        ? !taken && e.name === null
        : e.name === null || !outputNames.has(e.name),
    ),
  ]
    .map((e) => e.lines.join("\n"))
    .concat(doc.other);
}

function keptTags(
  doc: ParsedDoc,
  inputs: readonly ProcessInput[],
  outputNames: ReadonlySet<string>,
): string[] {
  const owned = new Set<string>();
  for (const item of inputs)
    if (item.kind === "TypedName") owned.add(item.name.name);
    else if (item.kind === "RecordInput")
      for (const f of item.fields) owned.add(f.name.name);
  return keptDocTags(
    doc,
    owned,
    new Set(inputs.flatMap(componentNames)),
    outputNames,
  );
}

/** The script or stub body as the form edits it: the source from its first item to its last, dedented by the first line's indent. */
export function sectionText(
  file: ScriptSourceFile,
  section: Section<AstNode> | null,
): string {
  const first = section?.items[0];
  const last = section?.items.at(-1);
  if (!first || !last) return "";
  const lineStart = file.text.lastIndexOf("\n", first.range.start - 1) + 1;
  const indent = /^[ \t]*/.exec(file.text.slice(lineStart))?.[0] ?? "";
  return file.text
    .slice(first.range.start, last.range.end)
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l, i) => (i > 0 && l.startsWith(indent) ? l.slice(indent.length) : l))
    .join("\n");
}

/** The rows of a `directives` section: a plain directive-style call is a row, anything else is kept as code. */
export function directiveRows(
  file: ScriptSourceFile,
  section: Section<ExpressionStatement> | null,
  known: ReadonlyMap<string, CatalogueEntry>,
): DirectiveRow[] {
  return (section?.items ?? []).map((statement, origin): DirectiveRow => {
    const parts = callParts(file, statement);
    if (parts === null)
      return { origin, kind: "code", text: slice(file, statement) };
    const entry = known.get(parts.name);
    const value =
      parts.only === null
        ? { mode: "expression" as const, text: parts.args }
        : readValueMode(parts.only, file, false);
    return {
      origin,
      kind: "named",
      name: parts.name,
      mode: value.mode,
      args: value.mode === "expression" ? parts.args : value.text,
      deprecated: entry?.deprecated ?? false,
      known: entry !== undefined,
    };
  });
}

/** The Configure form of a typed process, rows in source order. */
export function processForm(
  file: ScriptSourceFile,
  process: TypedProcess,
  catalogue: ScriptCatalogue,
): TypedProcessForm {
  const known = new Map(catalogue.directives.map((d) => [d.name, d]));
  const comment = docComment(process);
  const doc = parseDocComment(comment?.text ?? "");
  const inputs = (process.inputs?.items ?? []).map((item, i) =>
    inputRow(file, item, i, doc),
  );
  const stage = (process.stage?.items ?? []).flatMap(
    (statement, origin): StageRow[] => {
      const parts = callParts(file, statement);
      return parts ? [{ origin, directive: parts.name, args: parts.args }] : [];
    },
  );
  const outputNames = (process.outputs?.items ?? []).map((item) =>
    item.kind === "NamedOutput" ? item.name.name : "",
  );
  const outputs = (process.outputs?.items ?? []).map(
    (item, origin): OutputRow => {
      if (item.kind === "NamedOutput") {
        const read = item.value
          ? readValueMode(item.value, file, true)
          : { mode: "expression" as const, text: "" };
        const fields = item.value ? recordFields(item.value, file) : null;
        return {
          origin,
          name: item.name.name,
          type: item.type ? slice(file, item.type) : "",
          mode: read.mode,
          value: read.text,
          description: returnFor(doc, item.name.name, outputNames),
          ...(fields ? { fields } : {}),
        };
      }
      const read = readValueMode(item.expression, file, true);
      const fields = recordFields(item.expression, file);
      return {
        origin,
        name: "",
        type: "",
        mode: read.mode,
        value: read.text,
        description: returnFor(doc, "", outputNames),
        ...(fields ? { fields } : {}),
      };
    },
  );
  const topics = (process.topics?.items ?? []).map(
    (statement, origin): TopicRow => {
      const parts = emitParts(statement);
      if (!parts) return { origin, kind: "code", text: slice(file, statement) };
      const value = readValueMode(parts.left, file, false);
      return {
        origin,
        kind: "emit",
        mode: value.mode,
        value: value.text,
        topic: parts.topic,
      };
    },
  );
  const directives = directiveRows(file, process.directives, known);
  const label = process.exec?.label;
  return {
    kind: "typedProcess",
    name: process.name.name,
    description: doc.description,
    docKept: keptTags(doc, process.inputs?.items ?? [], new Set(outputNames)),
    inputs,
    stage,
    outputs,
    topics,
    directives,
    script: {
      label: label === "exec" || label === "shell" ? label : "script",
      text: sectionText(file, process.exec),
    },
    stub: process.stub ? sectionText(file, process.stub) : null,
    kept: process.when ? ["when: section"] : [],
  };
}

const DEFAULTS: Partial<Record<ConfigValueKind, string>> = {
  integer: "1",
  boolean: "true",
  memory: "1.GB",
  duration: "1.h",
};

/** `name(a: A, b: B)` of an entry's first signature. */
const signatureText = (entry: CatalogueEntry): string => {
  const params = entry.signatures[0]?.parameters ?? [];
  return `${entry.name}(${params.map((p) => `${p.name}: ${p.type}`).join(", ")})`;
};

const directiveChoice = (
  entry: CatalogueEntry,
  rules: ConfigRules,
): DirectiveChoice => {
  const types = entry.signatures
    .filter((s) => s.parameters.length === 1)
    .map((s) => s.parameters[0]?.type ?? "");
  const kind = rules.valueKind(["process", entry.name], types);
  return {
    name: entry.name,
    summary: firstParagraph(plainText(entry.description)),
    kind,
    mode: kind === "string" ? "string" : "expression",
    defaultArgs: DEFAULTS[kind] ?? "",
  };
};

/**
 * What the form offers (UX-41): non-deprecated directives with the kind and default their catalogue type gives
 * (the page can't import the pack), the stage directives, and type names for an input; `local` are the project's
 * records and enums in scope.
 */
export function formChoices(
  catalogue: ScriptCatalogue,
  rules: ConfigRules,
  local: readonly string[] = [],
  standard: readonly string[] = [],
  labels: readonly string[] = [],
): FormChoices {
  const directives = catalogue.directives
    .filter((d) => !d.deprecated)
    .map((d) => directiveChoice(d, rules))
    .sort((a, b) => a.name.localeCompare(b.name));
  const stage: StageChoice[] = catalogue.processSections.stage.map((e) => ({
    name: e.name,
    hint: signatureText(e),
  }));
  const types = new Set<string>();
  for (const { name } of catalogue.types) {
    const plain = name.replace(/^shim\./, "");
    if (plain !== "Channel" && plain !== "Value" && !plain.includes("."))
      types.add(plain);
  }
  for (const name of standard) types.add(name);
  for (const name of local) types.add(name);
  const qualifiers = (list: readonly CatalogueEntry[]): string[] =>
    list.filter((e) => !e.deprecated).map((e) => e.name);
  const names = (list: readonly CatalogueEntry[]): string[] =>
    [...new Set(list.filter((e) => !e.deprecated).map((e) => e.name))].sort();
  return {
    operators: names(catalogue.operators),
    factories: names(catalogue.factories),
    directives,
    labels,
    stage,
    types: [...types].sort(),
    qualifiers: {
      inputs: qualifiers(catalogue.processSections.inputs),
      outputs: qualifiers(catalogue.processSections.outputs),
    },
  };
}
