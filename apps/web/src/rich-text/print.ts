// F-726: a document back to Markdown, printing only what changed over the original bytes.
// Every printed candidate is read back, so a style that would change the meaning is never used.
import { Lexer, type Token, type Tokens } from "marked";
import type { Mark, Node } from "prosemirror-model";
import { changedSpan } from "../code/merge-text";
import { align, partners } from "./align";
import {
  isUnwritten,
  needsBlankLine,
  normaliseDoc,
  normaliseInline,
} from "./normalise";
import { lexMarkdown, type MarkdownSource, parseMarkdown } from "./parse";
import { docSchema } from "./schema";

const { nodes, marks } = docSchema;

// ---------- reading a candidate back

/** The file's reference definitions, without which `[a][b]` in a candidate reads as text. */
interface Reader {
  readonly defs: string;
  /** How many blocks the definitions are. */
  readonly count: number;
}

function readerFor(defs: string): Reader {
  const count = defs === "" ? 0 : parseMarkdown(defs).source.blocks.length;
  return { defs, count };
}

/** The candidate's only block, or `null` if it reads as none or several. */
function readBlock(reader: Reader, markdown: string): Node | null {
  const { doc, source } = parseMarkdown(
    reader.defs === "" ? markdown : `${markdown}\n\n${reader.defs}`,
  );
  return source.blocks.length === 1 + reader.count ? doc.firstChild : null;
}

// ---------- bare links

/** The URLs and email addresses in `tokens` that are links without being marked up as one. */
function bareLinks(tokens: readonly Token[]): string[] {
  return tokens.flatMap((token): string[] => {
    const t = token as Tokens.Generic;
    if (t.type === "link")
      return t.raw.startsWith("[") || t.raw.startsWith("<") ? [] : [t.raw];
    if (t.type === "list") return bareLinks((t as Tokens.List).items);
    if (t.type === "table") {
      const { header, rows } = t as Tokens.Table;
      return [header, ...rows].flatMap((row) =>
        row.flatMap((cell) => bareLinks(cell.tokens)),
      );
    }
    return bareLinks(t.tokens ?? []);
  });
}

/** Where typed text `s` holds what Markdown links by itself, as `[start, end]` pairs. */
function linkSpans(s: string): [number, number][] {
  const spans: [number, number][] = [];
  for (const word of s.matchAll(/\S+/g)) {
    // what is typed as markup is printed escaped, so it doesn't hide the link inside it
    const tokens = Lexer.lexInline(word[0].replace(/\]\(|[`<>]/g, " "), {
      gfm: true,
    });
    let at = 0;
    for (const link of bareLinks(tokens)) {
      const start = word[0].indexOf(link, at);
      if (start < 0) continue;
      at = start + link.length;
      spans.push([word.index + start, word.index + at]);
    }
  }
  return spans;
}

/** `s` with `change` applied to everything but its bare links, and `inLink` to those. */
function outsideLinks(
  s: string,
  change: (part: string) => string,
  inLink: (link: string) => string = (link) => link,
): string {
  let out = "";
  let at = 0;
  for (const [start, end] of linkSpans(s)) {
    out += change(s.slice(at, start)) + inLink(s.slice(start, end));
    at = end;
  }
  return out + change(s.slice(at));
}

/** The bare links that a textblock or cell shows: none in code or in a link's own text. */
function expectedLinks(node: Node): string[] {
  const out: string[] = [];
  node.forEach((n) => {
    const text = n.text;
    if (!text || marks.code.isInSet(n.marks) || marks.link.isInSet(n.marks))
      return;
    for (const [start, end] of linkSpans(text))
      out.push(text.slice(start, end));
  });
  return out;
}

const sameLinks = (markdown: string, links: readonly string[]) =>
  JSON.stringify(bareLinks(lexMarkdown(markdown))) === JSON.stringify(links);

// ---------- inline

type Style = "a" | "b" | "c" | "d";
const STYLES: readonly Style[] = ["a", "c", "b", "d"];
const DELIMITERS: Record<Style, Record<string, string>> = {
  a: { strong: "**", em: "*", del: "~~" },
  b: { strong: "__", em: "_", del: "~~" },
  c: { strong: "**", em: "_", del: "~~" },
  d: { strong: "__", em: "*", del: "~~" },
};
const MARK_ORDER = ["link", "strong", "em", "del", "code"];

const escapeAll = (s: string) =>
  s
    .replace(/[\\`*_[\]<>~&|]/g, "\\$&")
    .replace(/!(?=\\?\[)/g, "\\!")
    .replace(/(https?|ftp):(?=\/\/)/gi, "$1\\:")
    .replace(/\bwww\.(?=\w)/gi, "www\\.")
    .replace(/@(?=\w)/g, "\\@");

/** Escapes what Markdown would read as markup; with `links`, what it links by itself is left as typed. */
const escapeText = (s: string, links: boolean, cell: boolean) =>
  links
    ? outsideLinks(
        s,
        escapeAll,
        // a `|` ends a table cell even in a link
        cell ? (link) => link.replace(/\|/g, "\\|") : undefined,
      )
    : escapeAll(s);

const escapeUrl = (url: string) =>
  /[\s()<>]/.test(url) || url === ""
    ? // between `<` and `>` a space is written as it is, so that it reads back the same
      `<${url.replace(/[<>]/g, (c) => encodeURIComponent(c)).replace(/[\r\n]/g, "%20")}>`
    : url;

function codeSpan(s: string, cell: boolean): string {
  const runs = (s.match(/`+/g) ?? []).map((r) => r.length);
  let n = 1;
  while (runs.includes(n)) n++;
  const fence = "`".repeat(n);
  const pad =
    /^`|`$/.test(s) || (/^ .* $/.test(s) && s.trim() !== "") ? " " : "";
  return fence + pad + (cell ? s.replace(/\|/g, "\\|") : s) + pad + fence;
}

interface InlineOptions {
  readonly style?: Style;
  readonly escaped?: boolean;
  /** Bare links are not escaped. */
  readonly links?: boolean;
  /** In a table cell every `|` must be escaped. */
  readonly cell?: boolean;
}

function printInline(
  parent: Node,
  {
    style = "a",
    escaped = false,
    links = true,
    cell = false,
  }: InlineOptions = {},
): string {
  let out = "";
  const stack: Mark[] = [];
  const open = (m: Mark) =>
    m.type === marks.link ? "[" : (DELIMITERS[style][m.type.name] ?? "");
  const close = (m: Mark) => {
    if (m.type !== marks.link) return open(m);
    const { href, title } = m.attrs as { href: string; title: string | null };
    const quoted = title ? ` "${title.replace(/["\\]/g, "\\$&")}"` : "";
    return `](${escapeUrl(href)}${quoted})`;
  };
  const { children } = parent;
  /** How many nodes from `i` carry the mark: the longest run opens first. */
  const run = (i: number, m: Mark) => {
    let k = i;
    while (k < children.length && m.isInSet((children[k] as Node).marks)) k++;
    return k - i;
  };
  children.forEach((n, i) => {
    const want = n.marks.filter((m) => m.type !== marks.code);
    let keep = 0;
    while (keep < stack.length && (stack[keep] as Mark).isInSet(want)) keep++;
    while (stack.length > keep) out += close(stack.pop() as Mark);
    const opening = want
      .filter((m) => !m.isInSet(stack))
      .sort(
        (x, y) =>
          run(i, y) - run(i, x) ||
          MARK_ORDER.indexOf(x.type.name) - MARK_ORDER.indexOf(y.type.name),
      );
    for (const m of opening) {
      out += open(m);
      stack.push(m);
    }
    const text = n.text ?? "";
    // two spaces alone on a line would end the paragraph, so a second break in a row is a backslash
    if (n.type === nodes.hard_break)
      out += children[i - 1]?.type === nodes.hard_break ? "\\\n" : "  \n";
    else if (n.type === nodes.raw_inline) out += n.attrs.raw as string;
    else if (marks.code.isInSet(n.marks)) out += codeSpan(text, cell);
    else if (escaped) out += escapeText(text, links, cell);
    else out += cell ? text.replace(/\|/g, "\\|") : text;
  });
  while (stack.length) out += close(stack.pop() as Mark);
  return out;
}

const sameInline = (a: Node, b: Node) =>
  normaliseInline(a).eq(normaliseInline(b));

/** The plainest inline text that `ok` accepts: without escapes first, then with. */
function bestInline(
  parent: Node,
  ok: (candidate: string) => boolean,
  options: Pick<InlineOptions, "links" | "cell">,
): string {
  for (const escaped of [false, true])
    for (const style of STYLES) {
      const s = printInline(parent, { ...options, escaped, style });
      if (ok(s)) return s;
    }
  return printInline(parent, { ...options, escaped: true });
}

function printCell(reader: Reader, cell: Node): string {
  const node = normaliseInline(cell);
  const wanted = expectedLinks(node);
  const ok = (candidate: string, links: boolean) => {
    const markdown = `| ${candidate} |\n| --- |`;
    const table = readBlock(reader, markdown);
    const read = table?.type === nodes.table && table.firstChild?.firstChild;
    return (
      !!read &&
      sameInline(read, cell) &&
      (!links || sameLinks(markdown, wanted))
    );
  };
  // first keeping the bare links; a text that can't be kept so loses them rather than changes
  const linked = bestInline(node, (s) => ok(s, true), {
    links: true,
    cell: true,
  });
  return ok(linked, true)
    ? linked
    : bestInline(node, (s) => ok(s, false), { links: false, cell: true });
}

// ---------- blocks

// what would turn a paragraph's line into another kind of block
const BLOCK_START =
  /^(?:(#{1,6})(?=\s|$)|([-+*])(?=\s|$)|(\d{1,9})([.)])(?=\s|$)|(>)|(=+|-+)\s*$|(```|~~~)|(\|)|(\[)|(<)|( {4}|\t))/;

const escapeStarts = (s: string) =>
  s
    .split("\n")
    .map((line) =>
      line.replace(BLOCK_START, (m) => {
        if (/^\d/.test(m)) return `${m.slice(0, -1)}\\${m.slice(-1)}`;
        return /^\s/.test(m) ? "&nbsp;" : `\\${m}`;
      }),
    )
    .join("\n");

/** A paragraph or heading. */
function printTextblock(reader: Reader, block: Node, prefix = ""): string {
  const node = normaliseInline(block);
  const wanted = expectedLinks(node);
  const hashes = (s: string) => s.replace(/#/g, "\\#");
  // first keeping the bare links; a text that can't be kept so loses them rather than changes
  for (const links of [true, false]) {
    const ok = (s: string) => {
      const read = readBlock(reader, prefix + s);
      return (
        !!read &&
        read.hasMarkup(node.type, node.attrs) &&
        sameInline(read, node) &&
        (!links || sameLinks(prefix + s, wanted))
      );
    };
    const fixes = [
      (s: string) => s,
      escapeStarts,
      links ? (s: string) => outsideLinks(s, hashes) : hashes,
    ];
    for (const fix of fixes) {
      const s = bestInline(node, (candidate) => ok(fix(candidate)), { links });
      if (ok(fix(s))) return prefix + fix(s);
    }
  }
  // Nothing reads back. Escape, but not the `[` of a link, which would turn it into text.
  const escaped = printInline(node, { escaped: true, links: false });
  const linked = marks.link.isInSet(node.firstChild?.marks ?? []);
  return prefix + (linked ? escaped : escapeStarts(escaped));
}

/** How neighbours are told apart and how the original wrote its blocks. */
interface BlockStyle {
  readonly bullet?: string | undefined;
  readonly delim?: string | undefined;
  readonly fence?: string | undefined;
}

const isList = (n: Node) =>
  n.type === nodes.bullet_list || n.type === nodes.ordered_list;
/** Two neighbouring lists of one kind become one unless their markers differ. */
const sameList = (a: Node | null | undefined, b: Node | null | undefined) =>
  !!a && !!b && a.type === b.type && isList(a);
const OTHER_MARKERS: BlockStyle = { bullet: "*", delim: ")" };

const numberAt = (list: Node, i: number) =>
  ((list.attrs.start as number | undefined) ?? 1) + i;

const indent = (s: string, first: string, rest: string) =>
  s
    .split("\n")
    .map((line, i) => (i === 0 ? first + line : line === "" ? "" : rest + line))
    .join("\n");

function printItem(
  reader: Reader,
  list: Node,
  item: Node,
  number: number,
  style: BlockStyle,
): string {
  const marker =
    list.type === nodes.ordered_list
      ? `${number}${style.delim ?? "."}`
      : (style.bullet ?? "-");
  let body = "";
  // what writes nothing is left out, except the text of an item, which may be empty
  const blocks = item.children.filter(
    (child, i) => i === 0 || !isUnwritten(child),
  );
  if (blocks[1]?.type === nodes.paragraph && blocks[0]?.childCount === 0)
    blocks.shift();
  let previous: Node | null = null;
  let other = false;
  blocks.forEach((child, k) => {
    const previousBlock = previous;
    other = sameList(previous, child) ? !other : false;
    previous = child;
    // `---` under a paragraph would make it a heading, and `* ***` is a rule, not an item
    const s =
      child.type === nodes.horizontal_rule
        ? "___"
        : printBlock(reader, child, {
            fence: style.fence,
            ...(other ? OTHER_MARKERS : {}),
          });
    if (k === 0) {
      body = s.replace(/^\[(?=[ xX]\](?:\s|$))/, "\\["); // or it becomes a task
      return;
    }
    // a blank line makes a tight list loose, so it goes only where the blocks would run together
    const blank = previousBlock
      ? needsBlankLine(normaliseDoc(previousBlock), normaliseDoc(child)) ||
        (!list.attrs.tight && body !== "")
      : false;
    // marked misreads a block under an empty marker line, so it goes on the line; a list can't
    if (k === 1 && body === "" && !isList(child)) body = s;
    else body += (blank ? "\n\n" : "\n") + s;
  });
  if (body === "") return marker;
  return indent(body, `${marker} `, " ".repeat(marker.length + 1));
}

function printBlock(
  reader: Reader,
  node: Node,
  style: BlockStyle = {},
): string {
  switch (node.type) {
    case nodes.paragraph:
      return printTextblock(reader, node);
    case nodes.heading:
      return printTextblock(
        reader,
        node,
        `${"#".repeat(node.attrs.level as number)} `,
      ).trimEnd();
    case nodes.horizontal_rule:
      return "---";
    case nodes.raw_block:
      return node.attrs.raw as string;
    case nodes.code_block: {
      const s = node.textContent;
      const lang = node.attrs.lang as string;
      const wanted = style.fence ?? "`";
      let n = 3;
      for (const m of s.matchAll(wanted === "`" ? /`{3,}/g : /~{3,}/g))
        n = Math.max(n, m[0].length + 1);
      // a backtick fence can't name a language that holds a backtick
      const fence = (
        wanted === "`" && lang.includes("`") ? "~" : wanted
      ).repeat(n);
      return `${fence}${lang}\n${s}${s ? "\n" : ""}${fence}`;
    }
    case nodes.blockquote: {
      const children: string[] = [];
      let previous: Node | null = null;
      let other = false;
      node.forEach((child) => {
        if (isUnwritten(child)) return;
        other = sameList(previous, child) ? !other : false;
        previous = child;
        children.push(
          printBlock(reader, child, {
            ...style,
            ...(other ? OTHER_MARKERS : {}),
          }),
        );
      });
      return children
        .join("\n\n")
        .split("\n")
        .map((line) => (line === "" ? ">" : `> ${line}`))
        .join("\n");
    }
    case nodes.bullet_list:
    case nodes.ordered_list: {
      const items = node.children.map((item, i) =>
        printItem(reader, node, item, numberAt(node, i), style),
      );
      return items.join(node.attrs.tight ? "\n" : "\n\n");
    }
    case nodes.table: {
      const rows = node.children.map((row) =>
        row.children.map((cell) => printCell(reader, cell)),
      );
      // Markdown cuts a row at the header's width, so every row is padded to the widest
      const width = Math.max(...rows.map((cells) => cells.length));
      const line = (cells: readonly string[]) =>
        `| ${Array.from({ length: width }, (_, i) => cells[i] ?? "").join(" | ")} |`;
      const align = Array.from({ length: width }, (_, i) => {
        const a = (node.attrs.align as (string | null)[])[i];
        return a === "left"
          ? ":---"
          : a === "right"
            ? "---:"
            : a === "center"
              ? ":---:"
              : "---";
      });
      const [header = [], ...rest] = rows;
      return [line(header), line(align), ...rest.map(line)].join("\n");
    }
  }
  throw new Error(`Not a block: ${node.type.name}`);
}

// ---------- one changed block over its original bytes (all `\n`)

const bulletOf = (raw: string) => /^ *([-+*])/.exec(raw)?.[1];
const delimOf = (raw: string) => /^ *\d+([.)])/.exec(raw)?.[1];
const numberOf = (raw: string) => /^ *(\d+)/.exec(raw)?.[1];

/** A paragraph or heading with hard wraps and delimiters kept: patch the raw where the plain prints differ. */
function patchTextblock(
  node: Node,
  old: Node,
  raw: string,
  reads: (s: string) => boolean,
): string | null {
  const flat = raw.replace(/ *\n */g, (m) => (/^ {2,}\n/.test(m) ? m : " "));
  if (flat.length !== raw.length) return null;
  const prefix = (n: Node) =>
    n.type === nodes.heading ? `${"#".repeat(n.attrs.level as number)} ` : "";
  for (const style of STYLES) {
    const was = prefix(old) + printInline(old, { style });
    if (was !== flat) continue;
    for (const escaped of [false, true]) {
      const now =
        prefix(node) + printInline(normaliseInline(node), { style, escaped });
      const { start, end, text } = changedSpan(was, now);
      const out = raw.slice(0, start) + text + raw.slice(end);
      // the links of the edited text, or those the original had where it escaped one
      const kept = [
        expectedLinks(normaliseInline(node)),
        bareLinks(lexMarkdown(raw)),
      ].some((links) => sameLinks(out, links));
      if (reads(out) && kept) return out;
    }
  }
  return null;
}

/** A list with the raw text of unchanged items, and its marker and gaps. */
function patchList(
  reader: Reader,
  node: Node,
  old: Node,
  raw: string,
): string | null {
  const token = lexMarkdown(raw)[0];
  if (token?.type !== "list") return null;
  const written = (token as Tokens.List).items;
  if (written.map((item) => item.raw).join("") !== token.raw) return null;
  const current = node.children;
  const style = { bullet: bulletOf(raw), delim: delimOf(raw) };
  const pair = align(current, old.children);
  const from = partners(pair, current, old.children);
  const rawOf = (j: number) => (written[j] as Tokens.ListItem).raw;
  const parts = current.map((item, i) => {
    const j = pair[i] as number;
    let number = numberAt(node, i);
    // an original numbering such as 1. 1. 1. stays as it is while items keep their place
    if (from[i] === i && node.attrs.start === old.attrs.start)
      number = Number(numberOf(rawOf(i)) ?? number);
    if (j < 0) return printItem(reader, node, item, number, style);
    const kept = rawOf(j).replace(/\n+$/, "");
    const written = numberOf(kept);
    if (node.type !== nodes.ordered_list || Number(written) === number)
      return kept;
    // a moved item is renumbered; a wider number moves its continuation lines too
    return written?.length === String(number).length
      ? kept.replace(written, String(number))
      : printItem(reader, node, item, number, { delim: style.delim });
  });
  let out = parts[0] as string;
  for (let i = 1; i < parts.length; i++) {
    const before = from[i - 1] as number;
    const adjacent = before >= 0 && from[i] === before + 1;
    const gap = adjacent
      ? (/\n*$/.exec(rawOf(before))?.[0] as string)
      : node.attrs.tight
        ? "\n"
        : "\n\n";
    out += gap + parts[i];
  }
  return out;
}

/** A table with only the changed cells rewritten, in the original's lines. */
function patchTable(
  reader: Reader,
  node: Node,
  old: Node,
  raw: string,
): string | null {
  const lines = raw.split("\n");
  // the delimiter row is a line but not a row
  if (lines.length !== old.childCount + 1 || node.childCount !== old.childCount)
    return null;
  for (let r = 0; r < node.childCount; r++) {
    const row = node.child(r);
    const oldRow = old.child(r);
    if (row.childCount !== oldRow.childCount) return null;
    if (row.eq(oldRow)) continue;
    const index = r === 0 ? 0 : r + 1;
    const line = lines[index] as string;
    // the unescaped pipes
    const bars = [...line.matchAll(/\|/g)]
      .map((m) => m.index)
      .filter((i) => {
        let n = 0;
        while (line[i - 1 - n] === "\\") n++;
        return n % 2 === 0;
      });
    const starts = /^\s*\|/.test(line) ? bars : [-1, ...bars];
    let result = "";
    let at = 0;
    for (let c = 0; c < row.childCount; c++) {
      if (row.child(c).eq(oldRow.child(c))) continue;
      const bar = starts[c];
      if (bar === undefined) return null;
      const start = bar + 1;
      const next = starts[c + 1];
      const end = next ?? line.length;
      const segment = line.slice(start, end);
      const pre = /^\s*/.exec(segment)?.[0] || " ";
      const post =
        (segment.trim() === "" ? "" : /\s*$/.exec(segment)?.[0]) ||
        (next === undefined ? "" : " ");
      result +=
        line.slice(at, start) + pre + printCell(reader, row.child(c)) + post;
      at = end;
    }
    lines[index] = result + line.slice(at);
  }
  return lines.join("\n");
}

/** A changed block that had an original in the same place, keeping as much of its bytes as reads back. */
function printOver(reader: Reader, node: Node, old: Node, raw: string): string {
  const reads = (s: string) => {
    const read = readBlock(reader, s);
    return !!read && normaliseDoc(read).eq(normaliseDoc(node));
  };
  if (
    (node.type === nodes.paragraph || node.type === nodes.heading) &&
    old.type === node.type
  ) {
    const patched = patchTextblock(node, old, raw, reads);
    if (patched !== null) return patched;
  }
  if (sameList(node, old)) {
    const patched = patchList(reader, node, old, raw);
    if (patched !== null && reads(patched)) return patched;
    const plain = printBlock(reader, node, {
      bullet: bulletOf(raw),
      delim: delimOf(raw),
    });
    if (reads(plain)) return plain;
  }
  if (node.type === nodes.table && old.type === nodes.table) {
    const patched = patchTable(reader, node, old, raw);
    if (patched !== null && reads(patched)) return patched;
  }
  if (node.type === nodes.code_block && old.type === nodes.code_block)
    return printBlock(reader, node, {
      fence: /^ *~/.test(raw) ? "~" : "`",
    });
  return printBlock(reader, node);
}

// ---------- the document

/**
 * A block cut off another (Enter inside it) is patched against that one's original too, so both halves keep their
 * bytes. `head` and `tail` say which original each block starts and ends like, for the gaps between them.
 */
function cuts(
  current: readonly Node[],
  old: readonly Node[],
  pair: readonly number[],
  from: readonly number[],
) {
  const patch = [...from];
  const head = [...from];
  const tail = [...from];
  const textOf = (n: Node) => normaliseInline(n).textContent;
  current.forEach((n, i) => {
    if ((from[i] as number) >= 0 || !n.isTextblock) return;
    const text = textOf(n);
    for (const side of [-1, 1]) {
      const k = i + side;
      const j = patch[k] ?? -1;
      const whole = old[j];
      // an unchanged neighbour is still the whole of its original
      if (j < 0 || (pair[k] as number) >= 0 || !whole?.isTextblock) continue;
      const all = textOf(whole);
      if (side < 0 ? !all.endsWith(text) : !all.startsWith(text)) continue;
      patch[i] = j;
      if (side < 0) {
        tail[i] = j;
        tail[k] = -1;
      } else {
        head[i] = j;
        head[k] = -1;
      }
      return;
    }
  });
  return { patch, head, tail };
}

const toLf = (s: string) => s.replace(/\r\n?/g, "\n");

/** `final` ends a document that had no blocks: "\n" for a file, "" for a field. */
export function printMarkdown(
  doc: Node,
  source: MarkdownSource,
  final: "\n" | "",
): string {
  const current = doc.children;
  const { blocks, body, bom, eol } = source;
  const old = blocks.map((b) => b.node);
  if (
    current.length === old.length &&
    current.every((n, i) => n.eq(old[i] as Node))
  )
    return source.text;
  const kept = current.filter((n) => !isUnwritten(n));
  if (!kept.length) return old.length ? bom : source.text;

  const reader = readerFor(source.defs);
  const pair = align(kept, old);
  const from = partners(pair, kept, old);
  const { patch, head, tail } = cuts(kept, old, pair, from);
  const range = (j: number) => blocks[j] as MarkdownSource["blocks"][number];
  const slice = (j: number) => body.slice(range(j).start, range(j).end);

  const texts: string[] = [];
  kept.forEach((n, i) => {
    const unchanged = pair[i] as number;
    if (unchanged >= 0) {
      texts.push(toLf(slice(unchanged)));
      return;
    }
    // `---` first would open front matter
    if (i === 0 && n.type === nodes.horizontal_rule) {
      texts.push("***");
      return;
    }
    const partner = patch[i] as number;
    let s =
      partner >= 0
        ? printOver(reader, n, old[partner] as Node, toLf(slice(partner)))
        : null;
    // a list next to a list of the same kind needs another marker, or the two become one
    const markerOf = (t: string) =>
      /^ *(?:([-+*])|\d+([.)]))/.exec(t)?.slice(1).find(Boolean);
    const taken = [
      sameList(kept[i - 1], n) ? markerOf(texts[i - 1] as string) : null,
      sameList(kept[i + 1], n) && (pair[i + 1] as number) >= 0
        ? markerOf(toLf(slice(pair[i + 1] as number)))
        : null,
    ];
    if (s === null || (isList(n) && taken.includes(markerOf(s))))
      s = printBlock(reader, n, {
        bullet: ["-", "*", "+"].find((m) => !taken.includes(m)),
        delim: [".", ")"].find((m) => !taken.includes(m)),
      });
    texts.push(s);
  });

  /** `safe` puts a blank line wherever a changed block meets its neighbour. */
  const join = (safe: boolean) => {
    let out = bom + (head[0] === 0 ? body.slice(0, range(0).start) : "");
    kept.forEach((_, i) => {
      const unchanged = pair[i] as number;
      if (i > 0) {
        const before = tail[i - 1] as number;
        const adjacent = before >= 0 && head[i] === before + 1;
        const changed = unchanged < 0 || (pair[i - 1] as number) < 0;
        let gap = adjacent
          ? body.slice(range(before).end, range(before + 1).start)
          : eol + eol;
        if (
          safe &&
          (changed || !adjacent) &&
          (toLf(gap).match(/\n/g)?.length ?? 0) < 2
        )
          gap = eol + eol;
        out += gap;
      }
      out +=
        unchanged >= 0
          ? slice(unchanged)
          : (texts[i] as string).replace(/\n/g, eol);
    });
    const last = blocks.at(-1);
    if (last) return out + body.slice(last.end);
    return out + (final === "\n" ? eol : "");
  };

  const out = join(false);
  const want = normaliseDoc(docSchema.nodes.doc.create(null, kept));
  return normaliseDoc(parseMarkdown(out).doc).eq(want) ? out : join(true);
}
