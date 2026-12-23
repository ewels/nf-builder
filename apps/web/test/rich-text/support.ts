// Helpers shared by the Markdown model's tests (F-726).
import { Lexer, marked, type Tokens } from "marked";
import type { Node } from "prosemirror-model";
import { expect } from "vitest";
import { normaliseDoc } from "../../src/rich-text/normalise";
import { type MarkdownSource, parseMarkdown } from "../../src/rich-text/parse";
import { printMarkdown } from "../../src/rich-text/print";
import { docSchema } from "../../src/rich-text/schema";

/** `node` with `suffix` typed at the end of its last textblock, or `null` if it has none. */
export function typeAtEnd(node: Node, suffix = " zebra"): Node | null {
  if (node.isTextblock) {
    return node.copy(
      node.content.append(
        docSchema.node("paragraph", null, [docSchema.text(suffix)]).content,
      ),
    );
  }
  const children = node.children;
  const last = children.at(-1);
  if (!last) return null;
  const edited = typeAtEnd(last, suffix);
  return (
    edited && node.copy(node.content.replaceChild(children.length - 1, edited))
  );
}

export function withBlock(doc: Node, i: number, block: Node): Node {
  return doc.copy(doc.content.replaceChild(i, block));
}

/** The printed text reads back as the document that was printed. */
export function expectReadsBack(doc: Node, source: MarkdownSource): string {
  const out = printMarkdown(doc, source, "\n");
  const got = normaliseDoc(parseMarkdown(out).doc);
  const want = normaliseDoc(doc);
  if (!got.eq(want)) {
    expect.fail(`${JSON.stringify(out)}\nwant ${want}\ngot  ${got}`);
  }
  return out;
}

/** Edits block `i` and checks that every byte outside it stays. Returns the printed text. */
export function expectBytesKept(text: string, i: number, block: Node) {
  const { doc, source } = parseMarkdown(text);
  const original = source.blocks[i];
  if (!original) throw new Error(`no block ${i}`);
  const out = printMarkdown(withBlock(doc, i, block), source, "\n");
  const before = source.bom + source.body.slice(0, original.start);
  const after = source.body.slice(original.end);
  expect(out.slice(0, before.length)).toBe(before);
  expect(out.slice(out.length - after.length)).toBe(after);
  return out;
}

/** As `expectBytesKept`, and the printed text reads back as the edited document. */
export function expectOnlyBlockChanges(text: string, i: number, block: Node) {
  const out = expectBytesKept(text, i, block);
  const { doc, source } = parseMarkdown(text);
  expect(expectReadsBack(withBlock(doc, i, block), source)).toBe(out);
  return out;
}

/** The bare URLs and email addresses that `markdown` links by itself. */
export function autolinks(markdown: string): string[] {
  const out: string[] = [];
  marked.walkTokens(new Lexer({ gfm: true }).lex(markdown), (token) => {
    const { type, raw } = token as Tokens.Generic;
    if (type === "link" && !/^[[<]/.test(raw)) out.push(raw);
  });
  return out;
}
