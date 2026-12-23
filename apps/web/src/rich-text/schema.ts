// F-726, ADR 0139: what the documentation editor can hold. Everything else stays raw Markdown, so it is never lost.
// The DOM rules are all a paste can produce (QA-31): no images, no styles, no raw HTML.
import {
  type DOMOutputSpec,
  type Node,
  Schema,
  type TagParseRule,
} from "prosemirror-model";
import { classifyLink } from "../markdown/markdown-policy";

// raw atoms copied from an editor, by the random id the clipboard carries instead of their source
const copiedRaw = new Map<string, string>();
const copyId = new Map<string, string>();

function rawDOM(tag: "div" | "span", node: Node): DOMOutputSpec {
  const raw = node.attrs.raw as string;
  let id = copyId.get(raw);
  if (id === undefined) {
    id = crypto.randomUUID();
    copyId.set(raw, id);
    copiedRaw.set(id, raw);
  }
  return [tag, { "data-rt-raw": id }];
}

const rawRule = (tag: "div" | "span"): TagParseRule => ({
  tag: `${tag}[data-rt-raw]`,
  getAttrs: (dom) => {
    const raw = copiedRaw.get(dom.getAttribute("data-rt-raw") ?? "");
    return raw === undefined ? false : { raw };
  },
});

const linkRule = (attribute: "href" | "data-href"): TagParseRule => ({
  tag: `a[${attribute}]`,
  getAttrs: (dom) => {
    const href = dom.getAttribute(attribute) ?? "";
    const target = classifyLink(href, "README.md");
    if (
      target.kind === "inert" &&
      (target.reason === "scheme" || target.reason === "empty")
    )
      return false;
    return { href, title: dom.getAttribute("title") };
  },
});

export const docSchema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: {
      group: "block",
      content: "inline*",
      parseDOM: [{ tag: "p" }],
      toDOM: () => ["p", 0],
    },
    heading: {
      group: "block",
      content: "inline*",
      attrs: { level: { default: 1 } },
      defining: true,
      parseDOM: [1, 2, 3, 4, 5, 6].map((level) => ({
        tag: `h${level}`,
        attrs: { level },
      })),
      toDOM: (node) => [`h${node.attrs.level as number}`, 0],
    },
    code_block: {
      group: "block",
      content: "text*",
      marks: "",
      code: true,
      defining: true,
      attrs: { lang: { default: "" } },
      parseDOM: [
        {
          tag: "pre",
          preserveWhitespace: "full",
          getAttrs: (dom) => ({ lang: dom.getAttribute("data-lang") ?? "" }),
        },
      ],
      toDOM: (node) => [
        "pre",
        { "data-lang": node.attrs.lang as string },
        ["code", 0],
      ],
    },
    blockquote: {
      group: "block",
      content: "block+",
      defining: true,
      parseDOM: [{ tag: "blockquote" }],
      toDOM: () => ["blockquote", 0],
    },
    bullet_list: {
      group: "block",
      content: "list_item+",
      attrs: { tight: { default: true } },
      parseDOM: [{ tag: "ul" }],
      toDOM: (node) => [
        "ul",
        node.attrs.tight ? { "data-tight": "true" } : {},
        0,
      ],
    },
    ordered_list: {
      group: "block",
      content: "list_item+",
      attrs: { start: { default: 1 }, tight: { default: true } },
      parseDOM: [
        {
          tag: "ol",
          getAttrs: (dom) => ({
            start: Number(dom.getAttribute("start") ?? 1),
          }),
        },
      ],
      toDOM: (node) => [
        "ol",
        {
          start: node.attrs.start as number,
          ...(node.attrs.tight ? { "data-tight": "true" } : {}),
        },
        0,
      ],
    },
    list_item: {
      content: "paragraph block*",
      defining: true,
      parseDOM: [{ tag: "li" }],
      toDOM: () => ["li", 0],
    },
    table: {
      group: "block",
      content: "table_row+",
      isolating: true,
      attrs: { align: { default: [] } },
      parseDOM: [{ tag: "table" }],
      toDOM: () => ["table", ["tbody", 0]],
    },
    table_row: {
      content: "table_cell+",
      parseDOM: [{ tag: "tr" }],
      toDOM: () => ["tr", 0],
    },
    // a GFM cell is one line, so it holds no blocks
    table_cell: {
      content: "inline*",
      isolating: true,
      parseDOM: [
        { tag: "td" },
        { tag: "th" },
        // a block inside a pasted cell would otherwise split the table
        { tag: "td p, th p, td div, th div", skip: true, priority: 60 },
      ],
      toDOM: () => ["td", 0],
    },
    horizontal_rule: {
      group: "block",
      parseDOM: [{ tag: "hr" }],
      toDOM: () => ["hr"],
    },
    raw_block: {
      group: "block",
      atom: true,
      attrs: { raw: {} },
      parseDOM: [rawRule("div")],
      toDOM: (node) => rawDOM("div", node),
    },
    text: { group: "inline" },
    hard_break: {
      group: "inline",
      inline: true,
      selectable: false,
      parseDOM: [{ tag: "br" }],
      toDOM: () => ["br"],
    },
    raw_inline: {
      group: "inline",
      inline: true,
      atom: true,
      attrs: { raw: {} },
      parseDOM: [rawRule("span")],
      toDOM: (node) => rawDOM("span", node),
    },
  },
  marks: {
    link: {
      attrs: { href: {}, title: { default: null } },
      inclusive: false,
      parseDOM: [linkRule("data-href"), linkRule("href")],
      // no `href`: a link never opens while it is being edited (UX-84)
      toDOM: (mark) => [
        "a",
        {
          class: "rt-link",
          "data-href": mark.attrs.href as string,
          title: mark.attrs.title as string | null,
        },
        0,
      ],
    },
    strong: {
      parseDOM: [
        { tag: "strong" },
        // Google Docs wraps a whole copy in a `b` that says it isn't bold
        {
          tag: "b",
          getAttrs: (dom) => dom.style.fontWeight !== "normal" && null,
        },
      ],
      toDOM: () => ["strong", 0],
    },
    em: {
      parseDOM: [{ tag: "em" }, { tag: "i" }],
      toDOM: () => ["em", 0],
    },
    del: {
      parseDOM: [{ tag: "del" }, { tag: "s" }, { tag: "strike" }],
      toDOM: () => ["del", 0],
    },
    code: { parseDOM: [{ tag: "code" }], toDOM: () => ["code", 0] },
  },
});
