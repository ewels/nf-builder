// F-726: Markdown to a document, remembering which bytes each top-level block came from.
import { Lexer, type Token, type Tokens } from "marked";
import type { Mark, Node, NodeType } from "prosemirror-model";
import { docSchema } from "./schema";

const { nodes } = docSchema;

export interface MarkdownSource {
  readonly text: string;
  readonly body: string;
  readonly bom: string;
  readonly eol: "\n" | "\r\n" | "\r";
  /** Reference definitions, joined: candidates are read back with them. */
  readonly defs: string;
  readonly blocks: readonly {
    readonly node: Node;
    readonly start: number;
    readonly end: number;
  }[];
}

export function lexMarkdown(text: string): Token[] {
  return new Lexer({ gfm: true }).lex(text);
}

// marked leaves entities as written; kept raw so they are written back as they were
const ENTITY =
  /&(?:#\d{1,7}|#[xX][0-9a-fA-F]{1,6}|[A-Za-z][A-Za-z0-9]{1,31});/g;

function inlineNodes(tokens: Token[], marks: readonly Mark[] = []): Node[] {
  const out: Node[] = [];
  const text = (value: string) => {
    const s = value.replace(/ *\n */g, " ");
    let at = 0;
    for (const m of s.matchAll(ENTITY)) {
      if (m.index > at) out.push(docSchema.text(s.slice(at, m.index), marks));
      out.push(nodes.raw_inline.create({ raw: m[0] }, null, marks));
      at = m.index + m[0].length;
    }
    if (at < s.length) out.push(docSchema.text(s.slice(at), marks));
  };
  const add = (
    type: "strong" | "em" | "del" | "code" | "link",
    attrs?: object,
  ) => docSchema.mark(type, attrs).addToSet(marks);
  const raw = (value: string) =>
    nodes.raw_inline.create({ raw: value }, null, marks);
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i] as Token;
    switch (token.type) {
      case "text": {
        const t = token as Tokens.Text;
        if (t.tokens) out.push(...inlineNodes(t.tokens, marks));
        else text(t.text);
        break;
      }
      case "escape":
        out.push(docSchema.text((token as Tokens.Escape).text, marks));
        break;
      case "strong":
      case "em":
      case "del":
        out.push(
          ...inlineNodes(
            (token as Tokens.Strong).tokens,
            add(token.type as "strong" | "em" | "del"),
          ),
        );
        break;
      case "codespan":
        out.push(docSchema.text((token as Tokens.Codespan).text, add("code")));
        break;
      case "br":
        out.push(nodes.hard_break.create(null, null, marks));
        break;
      case "link": {
        const t = token as Tokens.Link;
        const inPlace = t.raw.startsWith("[") && t.raw.endsWith(")");
        if (inPlace && t.tokens.length > 0 && t.text !== "") {
          const link = add("link", { href: t.href, title: t.title ?? null });
          out.push(...inlineNodes(t.tokens, link));
        } else if (!t.raw.startsWith("[") && !t.raw.startsWith("<")) {
          text(t.raw); // a bare URL is plain text
        } else out.push(raw(t.raw));
        break;
      }
      case "html": {
        // one atom from an opening tag to its matching closing tag, so neither half can be deleted alone
        const open = /^<([a-zA-Z][\w-]*)\b[^>]*[^/]?>$/.exec(token.raw);
        let merged = token.raw;
        if (open && !token.raw.endsWith("/>")) {
          const closing = new RegExp(`^</${open[1]}\\s*>$`, "i");
          const opening = new RegExp(`^<${open[1]}\\b`, "i");
          let depth = 1;
          let j = i + 1;
          let taken = token.raw;
          for (; j < tokens.length && depth > 0; j++) {
            const next = tokens[j] as Token;
            taken += next.raw;
            if (next.type !== "html") continue;
            if (closing.test(next.raw)) depth--;
            else if (opening.test(next.raw) && !next.raw.endsWith("/>"))
              depth++;
          }
          if (depth === 0) {
            merged = taken;
            i = j - 1;
          }
        }
        out.push(raw(merged));
        break;
      }
      default:
        out.push(raw(token.raw));
    }
  }
  return out;
}

/** The node for a block token, or `null` when only the raw text can hold it. */
function blockNode(token: Token): Node | null {
  switch (token.type) {
    case "paragraph":
    case "text":
      return nodes.paragraph.create(
        null,
        inlineNodes((token as Tokens.Paragraph).tokens ?? []),
      );
    case "heading": {
      const t = token as Tokens.Heading;
      return nodes.heading.create({ level: t.depth }, inlineNodes(t.tokens));
    }
    case "hr":
      return nodes.horizontal_rule.create();
    case "code": {
      const t = token as Tokens.Code;
      // marked 18.2.1 adds a line break to a fence whose last line is blank
      const s =
        t.codeBlockStyle !== "indented" && t.text.endsWith("\n")
          ? t.text.slice(0, -1)
          : t.text;
      return nodes.code_block.create(
        { lang: t.lang ?? "" },
        s ? docSchema.text(s) : null,
      );
    }
    case "blockquote": {
      if (/^\s*>\s*\[!\w+\]/.test(token.raw)) return null; // a GitHub alert
      const children = blockNodes((token as Tokens.Blockquote).tokens);
      return children?.length ? nodes.blockquote.create(null, children) : null;
    }
    case "list":
      return listNode(token as Tokens.List);
    case "table": {
      const t = token as Tokens.Table;
      const row = (cells: Tokens.TableCell[]) =>
        nodes.table_row.create(
          null,
          cells.map((c) =>
            nodes.table_cell.create(null, inlineNodes(c.tokens)),
          ),
        );
      return nodes.table.create({ align: t.align }, [
        row(t.header),
        ...t.rows.map(row),
      ]);
    }
    default:
      return null;
  }
}

function listNode(list: Tokens.List): Node | null {
  const items: Node[] = [];
  let tight = true;
  for (const item of list.items) {
    if (item.task) return null;
    if (item.loose) tight = false;
    const children = blockNodes(item.tokens);
    if (!children) return null;
    if (children[0]?.type !== nodes.paragraph)
      children.unshift(nodes.paragraph.create());
    items.push(nodes.list_item.create(null, children));
  }
  const type: NodeType = list.ordered ? nodes.ordered_list : nodes.bullet_list;
  const start = list.start === "" ? 1 : list.start;
  return type.create(list.ordered ? { start, tight } : { tight }, items);
}

/** The blocks inside a quote or item; `null` if a definition is among them, which only raw text can hold. */
function blockNodes(tokens: Token[]): Node[] | null {
  const out: Node[] = [];
  for (const token of tokens) {
    if (token.type === "space") continue;
    const node = blockNode(token);
    if (node) out.push(node);
    else if (token.type === "def") return null;
    else
      out.push(nodes.raw_block.create({ raw: token.raw.replace(/\n+$/, "") }));
  }
  return out;
}

export function parseMarkdown(text: string): {
  readonly doc: Node;
  readonly source: MarkdownSource;
} {
  const bom = text.startsWith("\uFEFF") ? "\uFEFF" : "";
  const body = text.slice(bom.length);
  // marked reads `\n` text; `map` leads each of its offsets back to the original
  const map: number[] = [];
  let lf = "";
  for (let i = 0; i < body.length; i++) {
    map.push(i);
    if (body[i] === "\r") {
      if (body[i + 1] === "\n") i++;
      lf += "\n";
    } else lf += body[i];
  }
  map.push(body.length);
  const crlf = body.match(/\r\n/g)?.length ?? 0;
  const cr = body.match(/\r(?!\n)/g)?.length ?? 0;
  const nl = body.match(/(?<!\r)\n/g)?.length ?? 0;
  const eol = crlf > nl && crlf >= cr ? "\r\n" : cr > nl ? "\r" : "\n";

  const blocks: { node: Node; start: number; end: number }[] = [];
  const push = (node: Node, start: number, end: number) =>
    blocks.push({ node, start: map[start] as number, end: map[end] as number });
  let at = 0;
  const frontMatter = /^---\n[\s\S]*?\n---(?=\n|$)/.exec(lf)?.[0];
  if (frontMatter) {
    push(nodes.raw_block.create({ raw: frontMatter }), 0, frontMatter.length);
    at = frontMatter.length;
  }
  const tokens = lexMarkdown(lf.slice(at));
  if (tokens.map((t) => t.raw).join("") !== lf.slice(at)) {
    // the offsets can't be trusted, so the whole text is one raw block
    blocks.length = 0;
    const inner = /^\n*([\s\S]*?)\n*$/.exec(lf)?.[1];
    if (inner) {
      const start = lf.indexOf(inner);
      push(nodes.raw_block.create({ raw: inner }), start, start + inner.length);
    }
  } else {
    for (const token of tokens) {
      const { raw } = token;
      // blank lines around a block belong to the gap, not to the block
      const lead = /^\n*/.exec(raw)?.[0].length ?? 0;
      const trail = /\n*$/.exec(raw)?.[0].length ?? 0;
      if (token.type !== "space" && lead < raw.length) {
        const inner = raw.slice(lead, raw.length - trail);
        push(
          blockNode(token) ?? nodes.raw_block.create({ raw: inner }),
          at + lead,
          at + raw.length - trail,
        );
      }
      at += raw.length;
    }
  }
  const defs = tokens
    .filter((t) => t.type === "def")
    .map((t) => t.raw.replace(/\n+$/, ""))
    .join("\n");
  const children = blocks.map((b) => b.node);
  return {
    doc: nodes.doc.create(
      null,
      children.length ? children : [nodes.paragraph.create()],
    ),
    source: { text, body, bom, eol, blocks, defs },
  };
}
