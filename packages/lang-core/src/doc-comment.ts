// Doc comments in the format nf-docs reads (ADR 0013, ADR 0072; LA-50 to LA-52). Pure and version-independent: the
// engine reads and writes the Configure form's descriptions through it. The reading rules follow nf-docs 0.4.0
// `_parse_groovydoc_comment` (MIT), apart from keeping the text of the description as written and keeping unknown tags.
import type { DocsTarget } from "./edit.ts";

/** One `@param`, `@return` or list bullet: the name, its text (continuation lines joined by a space) and where it is. */
export interface DocEntry {
  /** Null for an unnamed `@return <text>`. */
  readonly name: string | null;
  readonly text: string;
  /** The raw line (of the comment text split at newlines) where the entry starts, and its last continuation line. */
  readonly first: number;
  readonly last: number;
  /** The entry as tag lines, without the comment's `*` prefix: as written for a tag, one synthesised `@param name text` line for a bullet. */
  readonly lines: readonly string[];
}

export interface ParsedDoc {
  /** `lists` when the comment has `Inputs:` or `Outputs:` sections, else `tags` when it has `@param` or `@return` tags. */
  readonly style: "tags" | "lists" | null;
  /** The Markdown text before the first tag or section line. */
  readonly description: string;
  /** The first and last raw lines that hold it, as in `DocEntry`; null when there is none. */
  readonly descriptionLines: {
    readonly first: number;
    readonly last: number;
  } | null;
  readonly params: readonly DocEntry[];
  readonly returns: readonly DocEntry[];
  /** Unknown tags, each with its continuation lines joined by a newline, in order. */
  readonly other: readonly string[];
  /** Lines with text that the reading leaves out: in a list section, anything but a `- name: text` bullet. */
  readonly unread: readonly string[];
  /** Entries after the first of their kind and name, with another text: only the first one is read. */
  readonly duplicates: readonly DocEntry[];
}

/** What `printDocComment` writes. Each `kept` entry is a tag (it may span lines, joined by a newline). */
export interface DocContent {
  readonly description: string;
  readonly params: readonly { name: string; text: string }[];
  readonly returns: readonly { name: string | null; text: string }[];
  readonly kept: readonly string[];
}

const PARAM = /^@param\s+(\w+)\s*(.*)$/;
const RETURN_NAMED = /^@returns?\s+(\w+)\s+(.*)$/;
const RETURN_UNNAMED = /^@returns?\s*(.*)$/;
const INPUTS = /^Inputs?:/i;
const OUTPUTS = /^Outputs?:/i;
const BULLET = /^-\s*-?\s*(\w+)\s*:\s*(.*)$/;

/** The text between `/**` and `*` + `/`, if the text has them. */
const body = (text: string): string => {
  const start = text.startsWith("/**") ? 3 : 0;
  const end = text.endsWith("*/") ? text.length - 2 : text.length;
  return text.slice(start, Math.max(start, end));
};

/** A comment line without its `*` prefix and one space after it; indentation inside the text stays. */
const unprefixed = (raw: string): string =>
  raw.replace(/^\s*\*?[ \t]?/, "").trimEnd();

export function parseDocComment(text: string): ParsedDoc {
  const rawLines = body(text).split("\n");
  const doc: string[] = [];
  const params: Mutable[] = [];
  const returns: Mutable[] = [];
  const other: string[][] = [];
  const unread: string[] = [];
  let section: "description" | "param" | "return" | "in" | "out" | "other" =
    "description";
  let current: Mutable | null = null;
  let lists = false;
  let tagged = false;
  let described: { first: number; last: number } | null = null;

  rawLines.forEach((raw, index) => {
    const at = index;
    const stripped = unprefixed(raw);
    const line = stripped.trim();
    if (line === "") {
      if (section === "description" && doc.length > 0) doc.push("");
      return;
    }
    const begin = (
      into: Mutable[],
      name: string | null,
      value: string,
      bullet: boolean,
    ): Mutable => {
      const entry: Mutable = {
        name,
        text: value,
        first: at,
        last: at,
        bullet,
        lines: [line],
      };
      into.push(entry);
      return entry;
    };
    let m = PARAM.exec(line);
    if (m) {
      section = "param";
      tagged = true;
      current = begin(params, m[1] ?? "", (m[2] ?? "").trim(), false);
      return;
    }
    m = RETURN_NAMED.exec(line);
    if (m) {
      section = "return";
      tagged = true;
      current = begin(returns, m[1] ?? "", (m[2] ?? "").trim(), false);
      return;
    }
    m = RETURN_UNNAMED.exec(line);
    if (m && line.startsWith("@return")) {
      section = "return";
      tagged = true;
      current = begin(returns, null, (m[1] ?? "").trim(), false);
      return;
    }
    if (line.startsWith("@")) {
      section = "other";
      current = null;
      other.push([stripped]);
      return;
    }
    const header = INPUTS.exec(line) ?? OUTPUTS.exec(line);
    if (header) {
      section = INPUTS.test(line) ? "in" : "out";
      lists = true;
      current = null;
      if (line.slice(header[0].length).trim() !== "") unread.push(line);
      return;
    }
    m = BULLET.exec(line);
    if (m && (section === "in" || section === "out")) {
      current = begin(
        section === "in" ? params : returns,
        m[1] ?? "",
        (m[2] ?? "").trim(),
        true,
      );
      return;
    }
    if (section === "description") {
      doc.push(stripped);
      described = { first: described?.first ?? at, last: at };
    } else if (section === "other") {
      other.at(-1)?.push(stripped);
    } else if (current !== null) {
      const c: Mutable = current;
      c.text = c.text === "" ? line : `${c.text} ${line}`;
      c.last = at;
      c.lines = [...c.lines, ...(c.bullet ? [] : [stripped])];
    } else {
      unread.push(line);
    }
  });

  const done = (entries: Mutable[], kind: "@param" | "@return"): DocEntry[] =>
    entries.map(({ name, text: value, first, last, bullet, lines }) => ({
      name,
      text: value,
      first,
      last,
      lines: bullet
        ? [`${kind}${name === null ? "" : ` ${name}`} ${value}`.trimEnd()]
        : lines,
    }));
  while (doc[0] === "") doc.shift();
  while (doc.at(-1) === "") doc.pop();
  const read = [done(params, "@param"), done(returns, "@return")] as const;
  const duplicates = read.flatMap((entries) =>
    entries.filter((e, i) => {
      const first = entries.findIndex((o) => o.name === e.name);
      return first < i && e.text !== "" && e.text !== entries[first]?.text;
    }),
  );
  return {
    style: lists ? "lists" : tagged ? "tags" : null,
    description: doc.join("\n"),
    descriptionLines: described,
    params: read[0],
    returns: read[1],
    other: other.map((lines) => lines.join("\n")),
    unread,
    duplicates,
  };
}

interface Mutable {
  name: string | null;
  text: string;
  first: number;
  last: number;
  bullet: boolean;
  lines: string[];
}

const commentLine = (line: string): string =>
  line === "" ? " *" : ` * ${line}`;

/** Tag style: text, a blank line, `@param` per input, `@return` per output, then kept tags. Null when there is nothing to write. */
export function printDocComment(content: DocContent): string | null {
  const flat = (text: string): string => text.replace(/\s*\n\s*/g, " ").trim();
  const kind = (kept: string, tag: string): boolean =>
    new RegExp(`^${tag}(?=\\s|$)`).test(kept);
  const lines: string[] = [];
  const tagLines: string[] = [
    ...content.params
      .filter((p) => flat(p.text) !== "")
      .map((p) => `@param ${p.name} ${flat(p.text)}`),
    ...content.kept.filter((k) => kind(k, "@param")),
    ...content.returns
      .filter((r) => flat(r.text) !== "")
      .map((r) =>
        r.name === null
          ? `@return ${flat(r.text)}`
          : `@return ${r.name} ${flat(r.text)}`,
      ),
    ...content.kept.filter((k) => kind(k, "@return")),
    ...content.kept.filter((k) => !kind(k, "@param") && !kind(k, "@return")),
  ].flatMap((tag) => tag.split("\n"));
  if (content.description !== "")
    lines.push(...content.description.split("\n"));
  if (lines.length > 0 && tagLines.length > 0) lines.push("");
  lines.push(...tagLines);
  if (lines.length === 0) return null;
  return `/**\n${lines.map(commentLine).join("\n")}\n */`;
}

const PREFIX = String.raw`^(\s*(?:/\*\*)?\s*\*?\s*`;

/** Renames one entry in place, in either style; every other byte of the comment stays. A text without the entry is returned as it is. */
export function renameDocEntry(
  text: string,
  kind: "param" | "return",
  from: string,
  to: string,
): string {
  const doc = parseDocComment(text);
  const entry = (kind === "param" ? doc.params : doc.returns).find(
    (e) => e.name === from,
  );
  if (!entry || from === to) return text;
  const lines = text.split("\n");
  const raw = lines[entry.first] ?? "";
  const tag = kind === "param" ? "@param" : "@returns?";
  const name = from.replace(/\W/g, "");
  const patterns = [
    new RegExp(`${PREFIX}${tag}\\s+)${name}(?=\\s|$)`),
    new RegExp(`${PREFIX}-\\s*-?\\s*)${name}(?=\\s*:)`),
  ];
  for (const pattern of patterns) {
    if (pattern.test(raw)) {
      lines[entry.first] = raw.replace(pattern, `$1${to}`);
      return lines.join("\n");
    }
  }
  return text;
}

const isEmpty = (doc: ParsedDoc): boolean =>
  doc.description === "" &&
  doc.params.length === 0 &&
  doc.returns.length === 0 &&
  doc.other.length === 0 &&
  doc.unread.length === 0;

/**
 * Removes one entry and its continuation lines, keeping the comment's `/**` and `*` + `/` when the entry shares a line
 * with them. Null when nothing is left to say; a text without the entry is returned as it is. `null` as the name is the
 * unnamed `@return`.
 */
export function removeDocEntry(
  text: string,
  kind: "param" | "return",
  name: string | null,
): string | null {
  const doc = parseDocComment(text);
  const entry = (kind === "param" ? doc.params : doc.returns).find(
    (e) => e.name === name,
  );
  if (!entry) return text;
  const lines = text.split("\n");
  const open =
    entry.first === 0 ? (/^\s*\/\*\*/.exec(lines[0] ?? "")?.[0] ?? null) : null;
  const lastRaw = lines[entry.last] ?? "";
  const close =
    entry.last === lines.length - 1 && /\*\/\s*$/.test(lastRaw)
      ? `${/^\s*/.exec(lastRaw)?.[0] ?? ""}*/`
      : null;
  const kept =
    open !== null && close !== null && entry.first === entry.last
      ? [`${open} */`]
      : [open, close].filter((l): l is string => l !== null);
  lines.splice(entry.first, entry.last - entry.first + 1, ...kept);
  // a blank separator that now sits right before the closing line has nothing to separate
  const at = entry.first + kept.length;
  const blankBefore = /^\s*\*?\s*$/.test(lines[at - 1] ?? "x");
  if (
    kept.length === 0 &&
    at > 1 &&
    blankBefore &&
    /^\s*\*\/\s*$/.test(lines[at] ?? "")
  )
    lines.splice(at - 1, 1);
  const result = lines.join("\n");
  return isEmpty(parseDocComment(result)) ? null : result;
}

/** The text of an `@return` entry as the output's description: an unnamed one's text, or a misread name and its text. */
const returnText = (e: DocEntry): string =>
  e.name === null ? e.text : `${e.name} ${e.text}`.trim();

/**
 * The `@return` that documents a process's unnamed output. nf-docs reads `@return The greeting file` as an output
 * called `The`, so when the process has an unnamed output (`""` in `outputNames`), a named entry that names none of the
 * outputs is that output's text, name included (ADR 0072). Null when there is no such entry or no unnamed output.
 */
export function unnamedReturn(
  doc: ParsedDoc,
  outputNames: readonly string[],
): DocEntry | null {
  const unnamed = doc.returns.find((e) => e.name === null);
  if (unnamed) return unnamed;
  if (!outputNames.includes("")) return null;
  return (
    doc.returns.find((e) => e.name !== null && !outputNames.includes(e.name)) ??
    null
  );
}

/**
 * An output's description: the `@return` naming it, else the unnamed one's text. `outputName` is `""` for an unnamed
 * output; `outputNames` are all the process's output names (`""` for an unnamed one).
 */
export function returnFor(
  doc: ParsedDoc,
  outputName: string,
  outputNames: readonly string[],
): string {
  if (outputName !== "") {
    const named = doc.returns.find((e) => e.name === outputName);
    if (named) return named.text;
  }
  const unnamed = unnamedReturn(doc, outputNames);
  return unnamed ? returnText(unnamed) : "";
}

/**
 * The text of the unnamed `@return`, spacing kept: nf-docs' reading of `@return The file` as a tag called `The` is put
 * back together from the line.
 */
export function unnamedText(
  doc: ParsedDoc,
  outputNames: readonly string[],
): string {
  const entry = unnamedReturn(doc, outputNames);
  if (!entry) return "";
  if (entry.name === null) return entry.text;
  const [first = "", ...rest] = entry.lines;
  return [first.replace(/^@returns?\s+/, ""), ...rest.map((l) => l.trim())]
    .join(" ")
    .trim();
}

/** nf-docs' rule for a tuple input: the components' descriptions as "`a`: x; `b`: y"; null when none has one. */
export function describeNames(
  doc: ParsedDoc,
  kind: "param" | "return",
  names: readonly string[],
): string | null {
  const entries = kind === "param" ? doc.params : doc.returns;
  const parts: string[] = [];
  for (const name of names) {
    const entry = entries.find((e) => e.name === name);
    if (entry && entry.text !== "") parts.push(`\`${name}\`: ${entry.text}`);
  }
  return parts.length > 0 ? parts.join("; ") : null;
}

/** The text as a doc comment gives it back. */
export function normaliseDocText(
  text: string,
  field: "description" | "tag",
): string {
  const lines = text.split(/\r\n|[\n\r\u2028\u2029]/);
  if (field === "tag")
    return lines
      .join("\n")
      .replace(/\s*\n\s*/g, " ")
      .trim();
  const trimmed = lines.map((l) => l.trimEnd());
  while (trimmed[0] === "") trimmed.shift();
  while (trimmed.at(-1) === "") trimmed.pop();
  return trimmed.join("\n");
}

/** What is wrong with a description, or null: it can't contain the comment's end, and Markdown can't start a line nf-docs would read as a tag or section. */
export function docTextProblem(text: string, markdown: boolean): string | null {
  if (text.includes("*/"))
    return "A description can't contain */ because it would end the comment.";
  if (!markdown) return null;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("@"))
      return "A line of the description can't start with @: nf-docs reads it as a tag.";
    if (INPUTS.test(line))
      return "A line of the description can't start with Inputs:, because nf-docs reads it as a list of inputs.";
    if (OUTPUTS.test(line))
      return "A line of the description can't start with Outputs:, because nf-docs reads it as a list of outputs.";
  }
  return null;
}

/** Whether writing the whole comment again would lose text, so that only parts of it may be rewritten. */
export const hasUnplacedText = (doc: ParsedDoc): boolean =>
  doc.unread.length > 0 || doc.duplicates.length > 0;

type DocField = Extract<DocsTarget, { kind: "declaration" }>["field"];

/** The entry a tag field is written by. */
function entryFor(
  doc: ParsedDoc,
  field: Exclude<DocField, { kind: "description" }>,
  outputNames: readonly string[],
): DocEntry | null {
  if (field.name === null) return unnamedReturn(doc, outputNames);
  const entries = field.kind === "param" ? doc.params : doc.returns;
  return entries.find((e) => e.name === field.name) ?? null;
}

/** A comment's text as the field reads it. */
function fieldText(
  doc: ParsedDoc,
  field: DocField,
  outputNames: readonly string[],
): string {
  if (field.kind === "description") return doc.description;
  if (field.kind === "param")
    return entryFor(doc, field, outputNames)?.text ?? "";
  return field.name === null
    ? unnamedText(doc, outputNames)
    : returnFor(doc, field.name, outputNames);
}

const CLOSE = /[ \t]*\*\/(?=\r?$)/;

/** The raw lines of a comment, and what a line added to it starts and ends with. */
function rawLines(text: string) {
  const lines = text.split("\n");
  const margin =
    lines.slice(1).flatMap((l) => /^[ \t]*(?=\*)/.exec(l)?.[0] ?? [])[0] ?? " ";
  const cr = text.includes("\r\n") ? "\r" : "";
  return {
    lines,
    cr,
    line: (content: string) =>
      `${margin}*${content === "" ? "" : ` ${content}`}${cr}`,
    closing: `${margin}*/`,
  };
}

/** The description's lines replaced, or the description added under the opening. */
function writeDescription(text: string, doc: ParsedDoc, value: string): string {
  const { lines, cr, line } = rawLines(text);
  const values = value === "" ? [] : value.split("\n");
  const at = doc.descriptionLines;
  if (at === null) {
    if (values.length === 0) return text;
    const rest = (lines[0] ?? "").slice(3).trim();
    const added = values.map(line);
    if (rest !== "")
      lines.splice(0, 1, `/**${cr}`, ...added, line(""), line(rest));
    else {
      const next = lines[1] ?? "";
      const blank = /^\s*\*?\/?\s*$/.test(next);
      lines.splice(1, 0, ...added, ...(blank ? [] : [line("")]));
    }
    return lines.join("\n");
  }
  const first = lines[at.first] ?? "";
  const last = lines[at.last] ?? "";
  const head =
    (at.first === 0
      ? /^\/\*\*[ \t]*/.exec(first)?.[0]
      : /^[ \t]*\*?[ \t]?/.exec(first)?.[0]) ?? "";
  const close = CLOSE.exec(last)?.[0];
  const spaced = /[ \t]$/.test(head) ? head : `${head} `;
  const added = values.map((v, i) =>
    i === 0 ? `${spaced}${v}${cr}` : line(v),
  );
  const open = at.first === 0 && added.length === 0 ? [`/**${cr}`] : [];
  if (close !== undefined) {
    const end = added.pop();
    added.push(
      end === undefined
        ? `${close}`
        : `${end.replace(/\r$/, "")}${close}${last.endsWith("\r") ? "\r" : ""}`,
    );
  }
  lines.splice(at.first, at.last - at.first + 1, ...open, ...added);
  return lines.join("\n");
}

/** One entry's lines replaced by one line that keeps how it starts: the tag or bullet and its name. */
function writeEntry(
  text: string,
  field: Exclude<DocField, { kind: "description" }>,
  entry: DocEntry,
  value: string,
): string | undefined {
  const { lines } = rawLines(text);
  const name = field.name?.replace(/\W/g, "");
  const tag = field.kind === "param" ? "@param" : "@returns?";
  const lead = String.raw`^(?:\/\*\*)?[ \t]*\*?[ \t]*`;
  const patterns =
    name === undefined
      ? [`${lead}@returns?`]
      : [
          `${lead}${tag}[ \\t]+${name}(?=\\s|$)`,
          `${lead}-[ \\t]*-?[ \\t]*${name}[ \\t]*:`,
        ];
  const first = lines[entry.first] ?? "";
  const head = patterns
    .map((p) => new RegExp(p).exec(first)?.[0])
    .find((h) => h !== undefined);
  if (head === undefined) return undefined;
  const last = lines[entry.last] ?? "";
  const tail = `${CLOSE.exec(last)?.[0] ?? ""}${last.endsWith("\r") ? "\r" : ""}`;
  lines.splice(
    entry.first,
    entry.last - entry.first + 1,
    `${head} ${value}${tail}`,
  );
  return lines.join("\n");
}

/** The comment with a tag line added after line `after`, or before its closing. */
function addLine(text: string, tag: string, after: number | null): string {
  const { lines, cr, line, closing } = rawLines(text);
  const end = lines.length - 1;
  const alone = /^[ \t]*\*\//.test(lines[end] ?? "");
  const at = after ?? (alone ? end - 1 : end);
  const raw = lines[at] ?? "";
  if (CLOSE.test(raw))
    lines.splice(
      at,
      1,
      `${raw.replace(CLOSE, "").replace(/\r$/, "")}${cr}`,
      line(tag),
      closing,
    );
  else lines.splice(at + 1, 0, line(tag));
  return lines.join("\n");
}

/** Whether `after` differs from `before` in the one field only, which reads `value`. */
function onlyFieldChanged(
  before: ParsedDoc,
  after: ParsedDoc,
  field: DocField,
  value: string,
  outputNames: readonly string[],
): boolean {
  if (fieldText(after, field, outputNames) !== value) return false;
  const rest = (doc: ParsedDoc): string => {
    const own =
      field.kind === "description" ? null : entryFor(doc, field, outputNames);
    const entries = (list: readonly DocEntry[]) =>
      list.flatMap((e) =>
        // a cleared field has no entry left, so whatever stands in for it is a change
        e === own && (doc === before || value !== "") ? [] : [[e.name, e.text]],
      );
    return JSON.stringify([
      field.kind === "description" ? "" : doc.description,
      entries(doc.params),
      entries(doc.returns),
      doc.other,
      doc.unread,
      outputNames.map((n) =>
        field.kind === "return" && n === (field.name ?? "")
          ? ""
          : n === ""
            ? unnamedText(doc, outputNames)
            : returnFor(doc, n, outputNames),
      ),
    ]);
  };
  return rest(before) === rest(after);
}

/**
 * The comment with one field's text changed where it is written, every other byte kept: for a comment with text that
 * can't be written again (`hasUnplacedText`). `value` is as `normaliseDocText` gives it, and `outputNames` are those of
 * `unnamedReturn`. Null when nothing is left to say; undefined when this can't be done without changing something else.
 */
export function editDocText(
  text: string,
  field: DocField,
  value: string,
  outputNames: readonly string[],
): string | null | undefined {
  const doc = parseDocComment(text);
  const candidates: (string | null | undefined)[] = [];
  if (field.kind === "description")
    candidates.push(writeDescription(text, doc, value));
  else {
    const entry = entryFor(doc, field, outputNames);
    const kind = field.kind;
    if (entry)
      candidates.push(
        value === ""
          ? removeDocEntry(text, kind, entry.name)
          : writeEntry(text, field, entry, value),
      );
    else if (value === "") candidates.push(text);
    else {
      const tag = `@${kind}${field.name === null ? "" : ` ${field.name}`} ${value}`;
      const same = (kind === "param" ? doc.params : doc.returns).at(-1);
      if (same) candidates.push(addLine(text, tag, same.last));
      candidates.push(addLine(text, tag, null));
    }
  }
  for (const candidate of candidates) {
    if (candidate === undefined) continue;
    const after = parseDocComment(candidate ?? "");
    if (!onlyFieldChanged(doc, after, field, value, outputNames)) continue;
    return candidate !== null && isEmpty(after) ? null : candidate;
  }
  return undefined;
}
