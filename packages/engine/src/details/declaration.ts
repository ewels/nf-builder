// The AST-derived part of a node's details (F-206, UX-30): description, directives, topics, operators and a short
// preview. Runs in the worker, where the AST lives (AR-04, AR-31); the result is plain data.

import type {
  AstNode,
  Comment,
  ExpressionStatement,
  GraphNode,
  IncludableDeclaration,
  Include,
  NamedArgument,
  ProcessDef,
  Projection,
  Range,
  ScriptCatalogue,
  Section,
  Statement,
  WorkflowDef,
} from "@nf-builder/lang-core";
import {
  describeNames,
  parseDocComment,
  returnFor,
} from "@nf-builder/lang-core";
import type { ProjectModel } from "../model/project";
import {
  factoryDescription,
  firstParagraph,
  operatorDescription,
  plainText,
} from "../palette-view";
import { dataflowLibrary } from "../projection/library";
import {
  emitName,
  legacyProcessSignature,
  legacyTupleNames,
  processSignature,
} from "../projection/signature";
import { spansWorkflow } from "./node-range";
import type {
  DeclarationDetails,
  DetailRow,
  OperatorDetail,
  PortDescriptions,
  Preview,
} from "./types";

/** The most lines a script preview shows. */
const PREVIEW_LINES = 8;
/** A preview line is cut here, so the preview stays small whatever the source (AR-30). */
const PREVIEW_LINE_CHARS = 200;
/** The most characters a directive or topic value shows. */
const VALUE_CHARS = 60;
/** A description is cut here, so the details stay small whatever the doc comment (AR-30). */
const DESCRIPTION_CHARS = 600;

export interface CalleeDeclaration {
  /** The declaration; for a pipeline the entry workflow, never the whole-file `ScriptAst`. */
  readonly declaration: IncludableDeclaration | null;
  /** The file that holds it; null when the include does not resolve to a file. */
  readonly path: string | null;
  /** The include statement that binds the name; null for a declaration in the same file. */
  readonly include: Include | null;
}

/** What `name` means in `path`: its declaration, the file it is in and the include that binds it. */
export function resolveCallee(
  model: ProjectModel,
  path: string,
  name: string,
): CalleeDeclaration | null {
  const binding = model.lookup(path, name);
  if (binding === undefined) return null;
  if (binding.kind === "declaration")
    return { declaration: binding.declaration, path, include: null };
  const { target } = binding.include;
  return {
    declaration: entryOf(binding.entry.declaration),
    path: target.kind === "file" ? target.path : null,
    include: binding.include.node,
  };
}

/** A pipeline include binds the whole script; its details are those of the entry workflow. */
function entryOf(
  declaration: IncludableDeclaration | null,
): IncludableDeclaration | null {
  if (declaration?.kind !== "Script") return declaration;
  return (
    declaration.body.find(
      (item): item is Extract<typeof item, { kind: "Workflow" }> =>
        item.kind === "Workflow" && item.name === null,
    ) ?? null
  );
}

/** The text of the last doc comment before its first tag or `Inputs:` / `Outputs:` line, as plain text; null when empty. */
export function docSummary(
  comments: readonly Comment[] | undefined,
): string | null {
  const doc = comments?.filter((c) => c.kind === "doc").at(-1);
  if (doc === undefined) return null;
  const text = plainText(parseDocComment(doc.text).description);
  if (text === "") return null;
  return text.length <= DESCRIPTION_CHARS
    ? text
    : `${text.slice(0, DESCRIPTION_CHARS - 1).trimEnd()}…`;
}

const NO_PORTS: PortDescriptions = { inputs: {}, outputs: {} };

/** A port description is cut like the process description is. */
const clip = (text: string): string =>
  text.length <= DESCRIPTION_CHARS
    ? text
    : `${text.slice(0, DESCRIPTION_CHARS - 1).trimEnd()}…`;

/**
 * The descriptions of a process's ports from its doc comment (LA-50, nf-docs' rules): an input by its name, a tuple's
 * components joined, an output by its name or else the unnamed `@return`.
 */
function portDescriptions(
  def: ProcessDef,
  catalogue: ScriptCatalogue,
): PortDescriptions {
  const comment = def.leadingComments?.filter((c) => c.kind === "doc").at(-1);
  if (comment === undefined) return NO_PORTS;
  const doc = parseDocComment(comment.text);
  const library = dataflowLibrary(catalogue);
  const signature = def.typed
    ? processSignature(def, library)
    : legacyProcessSignature(def, library);
  const inputs: Record<string, string> = {};
  const items = def.inputs?.items ?? [];
  signature.inputs.forEach((port, i) => {
    const item = items[i];
    let names: string[] | null = null;
    if (item?.kind === "TupleInput")
      names = item.components.map((c) => c.name.name);
    else if (item?.kind === "RecordInput")
      names = item.fields.map((f) => f.name.name);
    else if (item !== undefined && "expression" in item)
      names = legacyTupleNames(item);
    const text =
      names === null
        ? doc.params.find((e) => e.name === port.id)?.text
        : describeNames(doc, "param", names);
    if (text) inputs[port.id] = clip(text);
  });
  const outputs: Record<string, string> = {};
  const outputItems = def.outputs?.items ?? [];
  // an output with no name of its own: a typed expression, or a legacy one with no `emit:`
  const names = signature.outputs.map((port, i) =>
    def.typed
      ? outputItems[i]?.kind === "NamedOutput"
        ? port.id
        : ""
      : /^(out|\[\d+\])$/.test(port.id)
        ? ""
        : port.id,
  );
  signature.outputs.forEach((port, i) => {
    const text = returnFor(doc, names[i] ?? "", names);
    if (text) outputs[port.id] = clip(text);
  });
  return { inputs, outputs };
}

/** A workflow's port descriptions: a take by its `@param`, an emit by its `@return` (LA-50, UX-46). */
function workflowPortDescriptions(def: WorkflowDef): PortDescriptions {
  const comment = def.leadingComments?.filter((c) => c.kind === "doc").at(-1);
  if (comment === undefined) return NO_PORTS;
  const doc = parseDocComment(comment.text);
  const inputs: Record<string, string> = {};
  for (const take of def.takes?.items ?? []) {
    const text = doc.params.find((e) => e.name === take.name.name)?.text;
    if (text) inputs[take.name.name] = clip(text);
  }
  const outputs: Record<string, string> = {};
  const emits = def.emits?.items ?? [];
  emits.forEach((item, i) => {
    const id = emitName(item, i, emits.length);
    const text = doc.returns.find((e) => e.name === id)?.text;
    if (text) outputs[id] = clip(text);
  });
  return { inputs, outputs };
}

/** Collapses whitespace to single spaces and cuts at `max` characters, ending in "…". */
export function oneLine(text: string, max = VALUE_CHARS): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1)}…`;
}

/** The text of `range` without blank edge lines, cut to `lines` lines of at most 200 characters, dedented by the lines shown. */
export function previewText(
  text: string,
  range: Range,
  lines = PREVIEW_LINES,
): { text: string; truncated: boolean } {
  const source =
    " ".repeat(Math.max(0, range.column - 1)) +
    text.slice(range.start, range.end);
  const all = source.split("\n").map((l) => l.trimEnd());
  while (all.length > 0 && all[0] === "") all.shift();
  while (all.length > 0 && all[all.length - 1] === "") all.pop();
  const shown = all.slice(0, lines);
  const indent = Math.min(
    ...shown
      .filter((l) => l !== "")
      .map((l) => l.length - l.trimStart().length),
  );
  const cut = Number.isFinite(indent) ? indent : 0;
  return {
    text: shown
      .map((l) => l.slice(cut))
      .map((l) =>
        l.length <= PREVIEW_LINE_CHARS
          ? l
          : `${l.slice(0, PREVIEW_LINE_CHARS - 1)}…`,
      )
      .join("\n"),
    truncated: all.length > lines,
  };
}

export interface DetailsInput {
  readonly model: ProjectModel;
  readonly catalogue: ScriptCatalogue;
  readonly projection: Projection;
}

const textOf = (model: ProjectModel, path: string | null): string =>
  (path === null ? undefined : model.file(path)?.source.text) ?? "";

const slice = (text: string, node: AstNode) =>
  text.slice(node.range.start, node.range.end);

/** A preview of `range` in `text`; null when there is nothing to show. */
function preview(
  title: Preview["title"],
  text: string,
  range: Range,
): Preview | null {
  const p = previewText(text, range);
  return p.text === "" ? null : { title, ...p };
}

/** The statements of a section as a preview; a lone triple-quoted string shows what is inside the quotes. */
function sectionPreview(
  text: string,
  title: Preview["title"],
  section: Section<Statement> | null,
): Preview | null {
  const first = section?.items[0];
  const last = section?.items.at(-1);
  if (first === undefined || last === undefined) return null;
  let range: Range = {
    ...first.range,
    end: last.range.end,
    endLine: last.range.endLine,
    endColumn: last.range.endColumn,
  };
  if (section?.items.length === 1 && first.kind === "ExpressionStatement") {
    const e = first.expression;
    const quote = e.kind === "GString" || e.kind === "String" ? e.quote : null;
    if (quote === '"""' || quote === "'''")
      range = {
        ...e.range,
        start: e.range.start + 3,
        end: e.range.end - 3,
        column: 1,
      };
  }
  return preview(title, text, range);
}

const SECTION_TITLE = {
  script: "Script",
  shell: "Shell",
  exec: "Exec",
} as const;

function directiveRows(
  text: string,
  section: Section<ExpressionStatement> | null,
): DetailRow[] {
  return (section?.items ?? []).map((item) => {
    const e = item.expression;
    if (e.kind !== "MethodCall" || e.receiver !== null)
      return { name: oneLine(slice(text, item)), value: "" };
    const first = e.args[0];
    const last = e.args.at(-1);
    return {
      name: e.method.kind === "Identifier" ? e.method.name : e.method.value,
      value:
        first === undefined || last === undefined
          ? ""
          : oneLine(text.slice(first.range.start, last.range.end)),
    };
  });
}

const isTopicKey = (key: NamedArgument["name"]): boolean =>
  (key.kind === "Identifier" ? key.name : key.value) === "topic";

function typedTopics(
  text: string,
  section: Section<ExpressionStatement> | null,
): DetailRow[] {
  const rows: DetailRow[] = [];
  for (const item of section?.items ?? []) {
    const e = item.expression;
    if (e.kind !== "Binary" || e.operator !== ">>") continue;
    rows.push({
      name: oneLine(
        e.right.kind === "String" ? e.right.value : slice(text, e.right),
      ),
      value: oneLine(slice(text, e.left)),
    });
  }
  return rows;
}

function legacyTopics(
  text: string,
  section: Section<ExpressionStatement> | null,
): DetailRow[] {
  const rows: DetailRow[] = [];
  for (const item of section?.items ?? []) {
    const e = item.expression;
    if (e.kind !== "MethodCall") continue;
    for (const arg of e.args)
      if (arg.kind === "NamedArgument" && isTopicKey(arg.name))
        rows.push({
          name: oneLine(slice(text, arg.value)),
          value: oneLine(slice(text, item)),
        });
  }
  return rows;
}

const EMPTY: DeclarationDetails = {
  path: null,
  line: null,
  description: null,
  ports: { inputs: {}, outputs: {} },
  directives: [],
  topics: [],
  operators: [],
  preview: null,
};

/** The first paragraph of a catalogue description, as plain text; null when there is none. */
function catalogueSummary(markdown: string | undefined): string | null {
  const text =
    markdown === undefined ? "" : firstParagraph(plainText(markdown));
  return text === "" ? null : text;
}

function operatorsOf(
  script: ScriptCatalogue,
  steps: readonly { operator: string; known: boolean }[],
): OperatorDetail[] {
  return steps.map((step) => ({
    name: step.operator,
    description: catalogueSummary(operatorDescription(script, step.operator)),
    legacy:
      !step.known ||
      script.operators
        .filter((o) => o.name === step.operator)
        .every((o) => o.deprecated),
  }));
}

function calleeDetails(
  input: DetailsInput,
  callee: CalleeDeclaration | null,
  fallbackPath: string | null,
): DeclarationDetails {
  const declaration = callee?.declaration ?? null;
  const path = callee?.path ?? fallbackPath;
  if (declaration === null) return { ...EMPTY, path };
  const text = textOf(input.model, callee?.path ?? null);
  const base = {
    ...EMPTY,
    path,
    line: declaration.range.line,
    description: docSummary(declaration.leadingComments),
  };
  switch (declaration.kind) {
    case "Process":
      return {
        ...base,
        ports: portDescriptions(declaration, input.catalogue),
        directives: directiveRows(text, declaration.directives),
        topics: declaration.typed
          ? typedTopics(text, declaration.topics)
          : legacyTopics(text, declaration.outputs),
        preview: sectionPreview(
          text,
          SECTION_TITLE[
            declaration.exec?.label as keyof typeof SECTION_TITLE
          ] ?? "Script",
          declaration.exec,
        ),
      };
    case "Workflow":
      return { ...base, ports: workflowPortDescriptions(declaration) };
    case "Agent":
      return {
        ...base,
        directives: directiveRows(text, declaration.directives),
        preview: sectionPreview(text, "Prompt", declaration.prompt),
      };
    case "Unparsed":
      return { ...base, preview: preview("Source", text, declaration.range) };
    default:
      return base;
  }
}

/** The declaration details of `node`: `callee` is what `resolveCallee` gave for a call, null otherwise. */
export function declarationDetails(
  input: DetailsInput,
  node: GraphNode,
  callee: CalleeDeclaration | null,
): DeclarationDetails {
  const { projection, model, catalogue } = input;
  if (node.kind === "call")
    return calleeDetails(input, callee, node.callee.path);
  const path = projection.workflow.path;
  const text = textOf(model, path);
  const here = { ...EMPTY, path, line: node.range.line };
  const source = (t: string, range: Range): Preview => ({
    title: "Source",
    ...previewText(t, range),
  });
  switch (node.kind) {
    case "chain":
      return {
        ...here,
        operators: operatorsOf(catalogue, node.steps),
        preview: source(text, node.range),
      };
    case "factory":
      return {
        ...here,
        description: catalogueSummary(
          factoryDescription(catalogue, node.factory),
        ),
        preview: source(text, node.range),
      };
    case "code":
      return {
        ...here,
        preview: source(node.text, {
          ...node.range,
          start: 0,
          end: node.text.length,
        }),
      };
    case "params":
    case "output":
      return {
        ...here,
        preview: spansWorkflow(projection, node)
          ? null
          : source(text, node.range),
      };
    default:
      return here;
  }
}
