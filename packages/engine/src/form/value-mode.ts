// Value modes of the Configure form (F-318, UX-41): how a directive, output or topic value is written. The form holds
// the unquoted text for the literal modes and the engine writes the quotes, so a user never types `'` (AR-31).
import type {
  Expression,
  ScriptSourceFile,
  ValueMode,
} from "@nf-builder/lang-core";

/** `text` in single quotes, `\`, `'` and line breaks escaped. */
export const quote = (text: string): string =>
  `'${text
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'")
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "\\r")}'`;

/** The source of a value: `'text'`, `file('text')`, `files('text')`, or the expression as typed. */
export function valueSource(mode: ValueMode, text: string): string {
  if (mode === "string") return quote(text);
  if (mode === "file") return `file(${quote(text)})`;
  if (mode === "files") return `files(${quote(text)})`;
  return text;
}

const plainString = (e: Expression | undefined): string | null =>
  e?.kind === "String" && (e.quote === "'" || e.quote === '"') ? e.value : null;

type ReadValue = { mode: ValueMode; text: string };

/**
 * The mode a value reads as: one plain string literal is `string`, `file('…')` and `files('…')` of a plain string are
 * `file` and `files` when `withFiles` (outputs only), anything else is `expression` with its source text.
 */
export function readValueMode(
  expr: Expression,
  file: ScriptSourceFile,
  withFiles: false,
): { mode: "string" | "expression"; text: string };
export function readValueMode(
  expr: Expression,
  file: ScriptSourceFile,
  withFiles: true,
): ReadValue;
export function readValueMode(
  expr: Expression,
  file: ScriptSourceFile,
  withFiles: boolean,
): ReadValue {
  const literal = plainString(expr);
  if (literal !== null) return { mode: "string", text: literal };
  if (
    withFiles &&
    expr.kind === "MethodCall" &&
    expr.receiver === null &&
    expr.method.kind === "Identifier" &&
    (expr.method.name === "file" || expr.method.name === "files") &&
    expr.parens &&
    expr.closures.length === 0 &&
    expr.args.length === 1
  ) {
    const inner = plainString(expr.args[0] as Expression);
    if (inner !== null) return { mode: expr.method.name, text: inner };
  }
  return {
    mode: "expression",
    text: file.text.slice(expr.range.start, expr.range.end),
  };
}

/** The escapes a plain literal may hold; any other makes the text stay as written. */
const UNESCAPES: Record<string, string> = {
  n: "\n",
  r: "\r",
  t: "\t",
  "\\": "\\",
  "'": "'",
};

/** The content of a plain one-line string literal written as `text`, else null. */
function literalContent(text: string): string | null {
  const t = text.trim();
  const q = t[0];
  if ((q !== "'" && q !== '"') || t.length < 2 || t.at(-1) !== q) return null;
  const body = t.slice(1, -1);
  if (q === '"' && /\$/.test(body)) return null;
  let out = "";
  for (let i = 0; i < body.length; i++) {
    const c = body[i] as string;
    if (c === q || c === "\n") return null;
    if (c === "\\") {
      const next = body[++i];
      if (next === undefined) return null;
      const unescaped = UNESCAPES[next];
      if (unescaped === undefined) return null;
      out += unescaped;
    } else out += c;
  }
  return out;
}

/** The content of `file('…')` or `files('…')` of a plain string written as `text`, else null. */
function fileContent(text: string): string | null {
  const m = /^files?\(([\s\S]*)\)$/.exec(text.trim());
  return m ? literalContent(m[1] as string) : null;
}

/** The value after a mode switch, keeping the text: a literal becomes its source, and a plain literal is unquoted. */
export function switchMode(
  from: { mode: ValueMode; text: string },
  to: ValueMode,
): { mode: ValueMode; text: string } {
  if (from.mode === to) return from;
  if (to === "expression")
    return { mode: to, text: valueSource(from.mode, from.text) };
  if (from.mode !== "expression") return { mode: to, text: from.text };
  const call = fileContent(from.text);
  if (call !== null && to !== "string") return { mode: to, text: call };
  return { mode: to, text: literalContent(from.text) ?? from.text };
}

/** A warning for text with `$id` or `${id}` written in a literal mode, where nothing is replaced; null otherwise. */
export function stringHint(text: string): string | null {
  return /\$\{|\$[A-Za-z_]/.test(text)
    ? "Written as plain text: $ isn't replaced. Switch to Expression to insert a value."
    : null;
}

/** `files(...)` gives a set of paths: the type follows when it was the plain Path (or Set<Path>) of the other mode. */
export function retypeOutput(
  type: string,
  from: ValueMode,
  to: ValueMode,
): string {
  if (to === "files" && from !== "files" && type === "Path") return "Set<Path>";
  if (from === "files" && to !== "files" && type === "Set<Path>") return "Path";
  return type;
}
