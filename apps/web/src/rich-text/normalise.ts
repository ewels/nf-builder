// F-726: what Markdown can hold. Two documents that normalise to the same are the same document.
import type { Node } from "prosemirror-model";
import { docSchema } from "./schema";

const { nodes, marks } = docSchema;

/** A space that Markdown would drop or move; in code it is content. */
const isSpace = (n: Node) =>
  n.isText && !marks.code.isInSet(n.marks) && !/\S/.test(n.text ?? "");

const isEmptyParagraph = (n: Node) =>
  n.type === nodes.paragraph && normaliseInline(n).childCount === 0;

/** A block that Markdown would not write: an empty paragraph, or a quote of nothing else. */
export function isUnwritten(block: Node): boolean {
  if (block.type !== nodes.blockquote) return isEmptyParagraph(block);
  for (let i = 0; i < block.childCount; i++)
    if (!isUnwritten(block.child(i))) return false;
  return true;
}

/** A textblock with spaces off the edges of marks, hard breaks and the block itself. */
export function normaliseInline(parent: Node): Node {
  let children: Node[] = [];
  parent.forEach((n) => {
    children.push(n);
  });
  if (parent.type !== nodes.code_block) {
    // whitespace at a mark's edge leaves the mark
    const parts: Node[] = [];
    // a heading and a table cell are one line
    const oneLine =
      parent.type === nodes.heading || parent.type === nodes.table_cell;
    for (const child of children) {
      const n =
        oneLine && child.type === nodes.hard_break
          ? docSchema.text(" ", child.marks)
          : child;
      if (!n.isText) {
        parts.push(n);
        continue;
      }
      const s = (n.text ?? "").replace(/[\r\n]+/g, " ");
      if (marks.code.isInSet(n.marks)) {
        parts.push(docSchema.text(s, n.marks));
        continue;
      }
      const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s);
      for (const piece of m?.slice(1) ?? [])
        if (piece) parts.push(docSchema.text(piece, n.marks));
    }
    // a space or break keeps only the marks its neighbour has, seen from each side
    const forwards = parts.map((_, i) => i);
    for (const order of [forwards, [...forwards].reverse()]) {
      let previous: Node["marks"] = [];
      for (const i of order) {
        const part = parts[i] as Node;
        if (isSpace(part) || part.type === nodes.hard_break) {
          const kept = part.marks.filter((m) => m.isInSet(previous));
          parts[i] = part.mark(kept);
          previous = kept;
        } else previous = part.marks;
      }
    }
    const edge = (n: Node | undefined) =>
      n !== undefined && (isSpace(n) || n.type === nodes.hard_break);
    while (edge(parts[0])) parts.shift();
    while (edge(parts.at(-1))) parts.pop();
    // no space next to a hard break
    children = parts.filter(
      (n, i) =>
        !(
          isSpace(n) &&
          (parts[i - 1]?.type === nodes.hard_break ||
            parts[i + 1]?.type === nodes.hard_break)
        ),
    );
  }
  return parent.type.create(parent.attrs, children.length ? children : null);
}

/** Blocks that end with their own last line. */
const CLOSED = [nodes.code_block, nodes.heading, nodes.horizontal_rule];

/** Whether `block`, on the line right after `previous` in a list item, would be read as part of it. */
export function needsBlankLine(previous: Node, block: Node): boolean {
  // an item can't start with two blank lines, so nothing separates an empty first paragraph
  if (CLOSED.includes(previous.type) || isEmptyParagraph(previous))
    return false;
  if (block.type === nodes.paragraph || block.type === nodes.table) return true;
  // a second quote would continue the first
  if (block.type === nodes.blockquote) return previous.type === block.type;
  if (block.type !== nodes.bullet_list && block.type !== nodes.ordered_list)
    return false;
  // a list numbered from other than 1, or starting with an empty item, can't interrupt a paragraph,
  // and `- |` or `- :-` under one is a table's delimiter row
  if (block.type === nodes.ordered_list && block.attrs.start !== 1) return true;
  const first = block.firstChild?.firstChild;
  return first?.childCount === 0 || /^[ |:-]+$/.test(first?.textContent ?? "");
}

/** Whether a list reads as tight, given how its blocks can be written. */
function tightness(items: readonly Node[], tight: boolean): boolean {
  // one item of one block has nowhere to put the blank line that would make it loose
  const only = items.length === 1 ? items[0] : undefined;
  const unwritten = only?.firstChild && isEmptyParagraph(only.firstChild);
  if (only && only.childCount - (unwritten ? 1 : 0) <= 1) return true;
  // and a blank line inside an item makes the whole list loose
  const forced = items.some((item) => {
    for (let i = 1; i < item.childCount; i++)
      if (needsBlankLine(item.child(i - 1), item.child(i))) return true;
    return false;
  });
  return tight && !forced;
}

export function normaliseDoc(doc: Node): Node {
  if (doc.isTextblock) return normaliseInline(doc);
  if (doc.isLeaf) return doc;
  const children: Node[] = [];
  doc.forEach((child, _, i) => {
    const n = normaliseDoc(child);
    // an item's first paragraph is required by the schema, empty or not
    if (isUnwritten(n) && !(doc.type === nodes.list_item && i === 0)) return;
    children.push(n);
  });
  // an item's text that starts on its second line is its first paragraph
  if (
    doc.type === nodes.list_item &&
    children[0] &&
    isEmptyParagraph(children[0]) &&
    children[1]?.type === nodes.paragraph
  )
    children.shift();
  if (doc.type === nodes.doc && !children.length)
    children.push(nodes.paragraph.create());
  const list =
    doc.type === nodes.bullet_list || doc.type === nodes.ordered_list;
  const attrs = list
    ? { ...doc.attrs, tight: tightness(children, doc.attrs.tight as boolean) }
    : doc.attrs;
  return doc.type.create(attrs, children);
}
