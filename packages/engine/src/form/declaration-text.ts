// A declaration's own text, parsed and formatted alone (F-304, UX-43, UX-44). A typed process only parses as typed after
// the file's feature flags, so they are put in front of the text and the problem lines shifted back.
import type {
  AstNode,
  Declaration,
  Expression,
  ParseProblem,
  ProcessDef,
  ScriptItem,
  ScriptSourceFile,
  SourceParser,
  WorkflowDef,
} from "@nf-builder/lang-core";
import { itemSpan } from "../edit/splice";
import { createSourceFile } from "../source/source-file";
import { statementKind, unwrapped } from "./read-statement";

/** The text of `d` as the Code tab shows it: from its doc comment to its trailing comment, and where that sits in the file. */
export function declarationSource(
  file: ScriptSourceFile,
  d: AstNode,
): { text: string; start: number; end: number } {
  const { start, end } = itemSpan(d as ScriptItem);
  return { text: file.text.slice(start, end), start, end };
}

/** The file's feature-flag statements before `d` (all of them without `d`), one per line: what a declaration needs in front of it to parse as written. */
export function flagPrefix(file: ScriptSourceFile, d?: AstNode): string {
  return (file.ast?.body ?? [])
    .filter(
      (i) =>
        i.kind === "FeatureFlag" &&
        (d === undefined || i.range.start < d.range.start),
    )
    .map((i) => {
      const { start, end } = itemSpan(i);
      return file.text.slice(start, end);
    })
    .join("\n");
}

/** The items the Code tab can replace: a declaration, a block or an include (F-305, UX-43). */
export type ItemKind =
  | "Process"
  | "Workflow"
  | "ParamsBlock"
  | "OutputBlock"
  | "Record"
  | "Enum"
  | "Function"
  | "Include"
  | "Agent";

/** What a declaration's text has to be: one item of this kind and style (`typed` null: either; kinds with no styles). */
export interface ExpectedDeclaration {
  readonly kind: ItemKind;
  readonly typed: boolean | null;
}

const ITEM_KINDS: ReadonlySet<string> = new Set<ItemKind>([
  "Process",
  "Workflow",
  "ParamsBlock",
  "OutputBlock",
  "Record",
  "Enum",
  "Function",
  "Include",
  "Agent",
]);

/** The kind and style `d` has, for the text that replaces it; null for an item the Code tab doesn't replace. */
export function expectedOf(d: AstNode): ExpectedDeclaration | null {
  if (!ITEM_KINDS.has(d.kind)) return null;
  const typed =
    d.kind === "Process" || d.kind === "Workflow"
      ? (d as ProcessDef | WorkflowDef).typed
      : null;
  return { kind: d.kind as ItemKind, typed };
}

/** The name an item declares; empty for a block or an include. */
export const itemName = (item: AstNode): string =>
  (item as { name?: { name?: string } }).name?.name ?? "";

/** What `parseDeclarationText` gives: the one item, or why it isn't one. `P` is the kinds the caller asked for. */
type Parsed<P> =
  | {
      readonly ok: true;
      readonly item: P;
      readonly file: ScriptSourceFile;
    }
  | {
      readonly ok: false;
      readonly message: string;
      readonly problems: readonly ParseProblem[];
    };

export type ParsedDeclaration = Parsed<
  Extract<Declaration, { kind: "Process" | "Workflow" }>
>;
export type ParsedItem = Parsed<Extract<Declaration, { kind: ItemKind }>>;

type Refused = Extract<ParsedItem, { ok: false }>;

export const WRONG_KIND =
  "The Code tab can't change what kind of declaration this is.";
const ONE_ONLY =
  "The Code tab edits one declaration. Remove the other code, such as an include, a function or a second declaration.";

/** The one-file project a declaration is parsed or edited in on its own (F-304). */
export const DECLARATION_PATH = "declaration.nf";

/** `text` after the flag `prefix`, as the one-declaration file is written. */
export function withPrefix(prefix: string, text: string): string {
  return prefix === "" ? text : `${prefix}\n\n${text}`;
}

function refusal(message: string): Refused {
  return {
    ok: false,
    message,
    problems: [
      {
        source: "internal",
        message,
        line: 1,
        column: 1,
        endLine: 1,
        endColumn: 1,
      },
    ],
  };
}

/**
 * Parses `text` after `prefix` and requires exactly one item of the `expected` kind and style (a legacy declaration
 * parses as legacy when the file has no types flag). Problems come back with lines and columns relative to
 * `text`; one that falls in the prefix goes to the first line.
 */
export function parseDeclarationText(
  parser: SourceParser,
  prefix: string,
  text: string,
  expected: ExpectedDeclaration & { readonly kind: "Process" | "Workflow" },
): ParsedDeclaration;
export function parseDeclarationText(
  parser: SourceParser,
  prefix: string,
  text: string,
  expected: ExpectedDeclaration,
): ParsedItem;
export function parseDeclarationText(
  parser: SourceParser,
  prefix: string,
  text: string,
  expected: ExpectedDeclaration,
): ParsedItem {
  const head = withPrefix(prefix, "");
  const lines = head === "" ? 0 : head.split("\n").length - 1;
  // a params or output block is only valid beside the entry workflow: a stub one follows the text (and is not counted)
  const tail =
    expected.kind === "ParamsBlock" || expected.kind === "OutputBlock"
      ? "\n\nworkflow {\n}\n"
      : "";
  const file = createSourceFile(DECLARATION_PATH, head + text + tail, parser);
  if (file.language !== "nextflow") return refusal(ONE_ONLY);
  if (file.problems.length > 0) {
    const problems = file.problems.map((p) => {
      const line = Math.max(1, p.line - lines);
      const endLine = Math.max(1, p.endLine - lines);
      return {
        ...p,
        line,
        endLine,
        column: p.line - lines < 1 ? 1 : p.column,
        endColumn: p.endLine - lines < 1 ? 1 : p.endColumn,
      };
    });
    return {
      ok: false,
      message: problems[0]?.message ?? "The code doesn't parse.",
      problems,
    };
  }
  const items = (file.ast?.body ?? []).filter(
    (i) =>
      i.range.start >= head.length && i.range.start < head.length + text.length,
  );
  const only = items[0];
  if (items.length !== 1 || !only) return refusal(ONE_ONLY);
  if (only.kind === "Unparsed") return refusal("The code doesn't parse.");
  if (only.kind !== expected.kind) return refusal(WRONG_KIND);
  if (
    expected.typed !== null &&
    (only as ProcessDef | WorkflowDef).typed !== expected.typed
  )
    return refusal(WRONG_KIND);
  return { ok: true, item: only, file };
}

/** `text` as the printer lays it out, without the final newline; the same text `nextflow lint -format` gives (ADR 0032 apart). */
export function formatDeclarationText(
  parser: SourceParser,
  prefix: string,
  text: string,
  expected: ExpectedDeclaration,
): { ok: true; text: string } | Refused {
  const parsed = parseDeclarationText(parser, prefix, text, expected);
  if (!parsed.ok) return parsed;
  const printed = parser.printer.printDeclaration(parsed.item, {
    layout: parser.printer.createLayout(parsed.file.text),
  });
  return { ok: true, text: printed.text.replace(/\r?\n$/, "") };
}

export type ParsedStatement =
  | {
      readonly ok: true;
      readonly expression: Expression;
      readonly file: ScriptSourceFile;
      /** The workflow the text was parsed in. */
      readonly workflow: WorkflowDef;
    }
  | Refused;

/** The first lines of the one-workflow file a statement is parsed in. */
const STATEMENT_HEAD = "workflow {\n    main:\n";

/**
 * Parses `text` as the one expression of a chain or a channel factory node (F-305, UX-43): it is the only statement of a
 * workflow, under the file's flags. The kind it parses as must be `node`. Problems come back relative to `text`.
 */
export function parseStatementText(
  parser: SourceParser,
  prefix: string,
  text: string,
  node: "chain" | "factory",
): ParsedStatement {
  const head = withPrefix(prefix, "") + STATEMENT_HEAD;
  const lines = head.split("\n").length - 1;
  const file = createSourceFile(
    DECLARATION_PATH,
    `${head}${text}\n}\n`,
    parser,
  );
  if (file.language !== "nextflow") return refusal(ONE_STATEMENT);
  if (file.problems.length > 0) {
    const problems = file.problems.map((p) => ({
      ...p,
      line: Math.max(1, p.line - lines),
      endLine: Math.max(1, p.endLine - lines),
      column: p.line - lines < 1 ? 1 : p.column,
      endColumn: p.endLine - lines < 1 ? 1 : p.endColumn,
    }));
    return {
      ok: false,
      message: problems[0]?.message ?? "The code doesn't parse.",
      problems,
    };
  }
  // the wrapper is the only item after the flags: text that closes it and declares more is refused
  const items = (file.ast?.body ?? []).filter(
    (i) => i.range.start >= head.length - STATEMENT_HEAD.length,
  );
  const workflow = items[0];
  if (items.length !== 1 || workflow?.kind !== "Workflow")
    return refusal(ONE_STATEMENT);
  const statements = workflow.main?.items ?? [];
  const only = statements[0];
  if (statements.length !== 1 || only?.kind !== "ExpressionStatement")
    return refusal(ONE_STATEMENT);
  const expression = only.expression;
  // the expression is all of the text, so nothing else rides along
  const from = head.length + (text.length - text.trimStart().length);
  const to = head.length + text.trimEnd().length;
  if (expression.range.start !== from || expression.range.end !== to)
    return refusal(ONE_STATEMENT);
  const kind =
    unwrapped(expression).kind === "MethodCall"
      ? statementKind(expression)
      : null;
  if (kind !== node) return refusal(WRONG_KIND_STATEMENT);
  return { ok: true, expression, file, workflow };
}

const ONE_STATEMENT =
  "The Code tab edits one operator chain or channel factory. Remove the other code.";
const WRONG_KIND_STATEMENT =
  "The Code tab can't change what kind of node this is (an operator chain or a channel factory).";

/** The statement a printed one-workflow file holds, dedented: what the Code tab shows. */
export function statementTextOf(printed: string): string {
  const lines = printed.replace(/\r?\n$/, "").split(/\r?\n/);
  const body = lines.slice(1, -1);
  if (body[0]?.trim() === "main:") body.shift();
  const indent = Math.min(
    ...body
      .filter((l) => l.trim() !== "")
      .map((l) => /^ */.exec(l)?.[0].length ?? 0),
  );
  return body
    .map((l) => l.slice(Number.isFinite(indent) ? indent : 0))
    .join("\n");
}
