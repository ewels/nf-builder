// F-726, ADR 0139: what the documentation editor can hold. Everything else stays raw Markdown, so it is never lost.
import { Schema } from "prosemirror-model";

export const docSchema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: { group: "block", content: "inline*" },
    heading: {
      group: "block",
      content: "inline*",
      attrs: { level: { default: 1 } },
    },
    code_block: {
      group: "block",
      content: "text*",
      marks: "",
      code: true,
      attrs: { lang: { default: "" } },
    },
    blockquote: { group: "block", content: "block+" },
    bullet_list: {
      group: "block",
      content: "list_item+",
      attrs: { tight: { default: true } },
    },
    ordered_list: {
      group: "block",
      content: "list_item+",
      attrs: { start: { default: 1 }, tight: { default: true } },
    },
    list_item: { content: "paragraph block*" },
    table: {
      group: "block",
      content: "table_row+",
      isolating: true,
      attrs: { align: { default: [] } },
    },
    table_row: { content: "table_cell+" },
    // a GFM cell is one line, so it holds no blocks
    table_cell: { content: "inline*", isolating: true },
    horizontal_rule: { group: "block" },
    raw_block: { group: "block", atom: true, attrs: { raw: {} } },
    text: { group: "inline" },
    hard_break: { group: "inline", inline: true },
    raw_inline: {
      group: "inline",
      inline: true,
      atom: true,
      attrs: { raw: {} },
    },
  },
  marks: {
    link: { attrs: { href: {}, title: { default: null } }, inclusive: false },
    strong: {},
    em: {},
    del: {},
    code: {},
  },
});
