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
import { parseDocComment } from "@nf-builder/lang-core";
import { firstParagraph, plainText } from "../palette-view";
import { readValueMode } from "./value-mode";

const slice = (file: ScriptSourceFile, node: AstNode): string =>
  file.text.slice(node.range.start, node.range.end);

/** The doc comment of a declaration: the last doc comment before it. */
export function docComment(process: TypedProcess): Comment | null {
  const docs = (process.leadingComments ?? []).filter((c) => c.kind === "doc");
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

/** The component names of a record or tuple input: their `@param` tags are kept as written. */
const componentNames = (item: ProcessInput): string[] =>
  item.kind === "RecordInput"
    ? item.fields.map((f) => f.name.name)
    : item.kind === "TupleInput"
      ? item.components.map((c) => c.name.name)
      : [];

/** An output's `@return` text: the tag naming it, else the unnamed one (nf-docs applies it to every output). */
const returnText = (doc: ParsedDoc, name: string): string =>
  (name === "" ? undefined : doc.returns.find((e) => e.name === name))?.text ??
  doc.returns.find((e) => e.name === null)?.text ??
  "";

/**
 * The tags the form has no row for, as written: those of record and tuple inputs, tags that name no input or
 * output, and unknown tags (ADR 0072). A bullet is kept as the tag that says the same.
 */
function keptTags(
  doc: ParsedDoc,
  inputs: readonly ProcessInput[],
  outputNames: ReadonlySet<string>,
): string[] {
  const owned = new Set<string>();
  for (const item of inputs)
    if (item.kind === "TypedName") owned.add(item.name.name);
  const components = new Set(inputs.flatMap(componentNames));
  const params = doc.params.filter(
    (e) => e.name !== null && !owned.has(e.name),
  );
  return [
    // tags of record and tuple inputs first, in input order
    ...params.filter((e) => components.has(e.name as string)),
    ...params.filter((e) => !components.has(e.name as string)),
    ...doc.returns.filter((e) =>
      e.name === null ? outputNames.size === 0 : !outputNames.has(e.name),
    ),
  ]
    .map((e) => e.lines.join("\n"))
    .concat(doc.other);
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
  const outputs = (process.outputs?.items ?? []).map(
    (item, origin): OutputRow => {
      if (item.kind === "NamedOutput") {
        const read = item.value
          ? readValueMode(item.value, file, true)
          : { mode: "expression" as const, text: "" };
        return {
          origin,
          name: item.name.name,
          type: item.type ? slice(file, item.type) : "",
          mode: read.mode,
          value: read.text,
          description: returnText(doc, item.name.name),
        };
      }
      const read = readValueMode(item.expression, file, true);
      return {
        origin,
        name: "",
        type: "",
        mode: read.mode,
        value: read.text,
        description: returnText(doc, ""),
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
  const directives = (process.directives?.items ?? []).map(
    (statement, origin): DirectiveRow => {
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
    },
  );
  const label = process.exec?.label;
  return {
    kind: "typedProcess",
    name: process.name.name,
    description: doc.description,
    docKept: keptTags(
      doc,
      process.inputs?.items ?? [],
      new Set(outputs.map((o) => o.name)),
    ),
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
  return { directives, stage, types: [...types].sort() };
}
