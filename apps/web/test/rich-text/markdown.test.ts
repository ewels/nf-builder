// F-726: named cases of the source-preserving Markdown model.
import type { Node } from "prosemirror-model";
import { describe, expect, it } from "vitest";
import { normaliseDoc } from "../../src/rich-text/normalise";
import { parseMarkdown } from "../../src/rich-text/parse";
import { printMarkdown } from "../../src/rich-text/print";
import { docSchema } from "../../src/rich-text/schema";
import {
  autolinks,
  expectOnlyBlockChanges,
  expectReadsBack,
  typeAtEnd,
} from "./support";

const { nodes } = docSchema;
const text = (s: string, ...marks: string[]) =>
  docSchema.text(
    s,
    marks.map((m) => docSchema.mark(m)),
  );
const p = (...content: Node[]) => nodes.paragraph.create(null, content);
const item = (...content: Node[]) => nodes.list_item.create(null, content);
const bullets = (...items: Node[]) =>
  nodes.bullet_list.create({ tight: true }, items);
const doc = (...content: Node[]) => nodes.doc.create(null, content);
const fresh = (d: Node) => expectReadsBack(d, parseMarkdown("").source);
const names = (d: Node) => d.children.map((n) => n.type.name);

function blockAt(source: string, i: number): Node {
  const block = parseMarkdown(source).doc.children[i];
  if (!block) throw new Error(`no block ${i}`);
  return block;
}

/** Types at the end of block `i` and returns the printed text. */
function typed(source: string, i: number): string {
  const edited = typeAtEnd(blockAt(source, i));
  if (!edited) throw new Error(`block ${i} holds no text`);
  return expectOnlyBlockChanges(source, i, edited);
}

describe("F-726 parsing", () => {
  it("F-726 FI-46: front matter, HTML, alerts, task lists and definitions stay raw blocks", () => {
    const source =
      "---\ntitle: x\n---\n\n<div>\nhi\n</div>\n\n> [!NOTE]\n> y\n\n- [x] done\n\n[a]: https://a.b\n";
    const { doc: parsed } = parseMarkdown(source);
    expect(names(parsed)).toEqual(Array(5).fill("raw_block"));
    expect(parsed.children[2]?.attrs.raw).toBe("> [!NOTE]\n> y");
  });

  it("F-726 FI-46: images, reference links, autolinks, entities and paired inline HTML stay raw, bare URLs stay text", () => {
    const source =
      "![i](a.png) [r][a] <https://a.b> &amp; <b>x <b>y</b></b> https://c.d\nnext\n\n[a]: https://a.b\n";
    const paragraph = blockAt(source, 0);
    const raw = paragraph.children
      .filter((n) => n.type === nodes.raw_inline)
      .map((n) => n.attrs.raw);
    expect(raw).toEqual([
      "![i](a.png)",
      "[r][a]",
      "<https://a.b>",
      "&amp;",
      "<b>x <b>y</b></b>",
    ]);
    expect(paragraph.textContent).toContain("https://c.d next");
    expect(paragraph.children.some((n) => n.marks.length > 0)).toBe(false);
  });

  it("F-726 FI-46: a fence whose last line is blank keeps one line break", () => {
    expect(blockAt("```\na\n\n```\n", 0).textContent).toBe("a\n");
    fresh(doc(nodes.code_block.create({ lang: "" }, text("a\n"))));
  });
});

describe("F-726 printing new text", () => {
  it("F-726 FI-46: neighbouring lists of one kind get different markers, at top level and inside an item", () => {
    const list = bullets(item(p(text("a"))));
    expect(fresh(doc(list, list))).toBe("- a\n\n* a\n");
    expect(fresh(doc(bullets(item(p(text("x")), list, list))))).toBe(
      "- x\n  - a\n  * a\n",
    );
  });

  it("F-726 FI-46: a rule as the first block prints *** so it opens no front matter", () => {
    const rule = nodes.horizontal_rule.create();
    expect(fresh(doc(rule, p(text("a")), rule))).toBe("***\n\na\n\n---\n");
  });

  it("F-726 FI-46: an item starting [x] or [ ] is escaped, so it is no task", () => {
    expect(fresh(doc(bullets(item(p(text("[x] a"))))))).toContain("- \\[x");
    expect(fresh(doc(bullets(item(p(text("[ ] a"))))))).toContain("- \\[ ");
  });

  it("F-726 FI-46: in a tight list only a second paragraph gets a blank line", () => {
    const code = nodes.code_block.create({ lang: "" }, text("c"));
    expect(fresh(doc(bullets(item(p(text("a")), code))))).toBe(
      "- a\n  ```\n  c\n  ```\n",
    );
  });

  it("F-726 FI-46: a paragraph after a fence in a tight item needs no blank line", () => {
    const code = nodes.code_block.create({ lang: "" }, text("c"));
    expect(fresh(doc(bullets(item(p(text("a")), code, p(text("b"))))))).toBe(
      "- a\n  ```\n  c\n  ```\n  b\n",
    );
    expect(typed("- a\n  ```\n  c\n  ```\n  b\n", 0)).toBe(
      "- a\n  ```\n  c\n  ```\n  b zebra\n",
    );
  });

  it("F-726 FI-46: an item with an empty first line takes no blank line", () => {
    const code = nodes.code_block.create({ lang: "" }, text("c"));
    fresh(doc(bullets(item(p(), code, p(text("b"))))));
    const loose = nodes.bullet_list.create({ tight: false }, [
      item(p(), code),
      item(p(text("b"))),
    ]);
    fresh(doc(loose));
  });

  it("F-726 FI-46: a list that can't interrupt a paragraph keeps its structure and loosens its list", () => {
    const from2 = nodes.ordered_list.create({ start: 2 }, [item(p(text("b")))]);
    expect(fresh(doc(bullets(item(p(text("a")), from2))))).toBe(
      "- a\n\n  2. b\n",
    );
    fresh(doc(bullets(item(p(text("a")), bullets(item(p()))))));
  });

  it("F-726 FI-46: a nested item that reads as a table's delimiter row makes no table", () => {
    for (const cell of ["|", ":-", "-|-"])
      fresh(doc(bullets(item(p(text("a")), bullets(item(p(text(cell))))))));
  });

  it("F-726 FI-46: a hard break in a heading or a table cell, which Markdown can't hold, is a space", () => {
    const broken = [text("b"), nodes.hard_break.create(), text("c")];
    const heading = nodes.heading.create({ level: 2 }, broken);
    expect(fresh(doc(heading))).toBe("## b c\n");
    const table = nodes.table.create({ align: [null] }, [
      nodes.table_row.create(null, [nodes.table_cell.create(null, broken)]),
    ]);
    expect(fresh(doc(table))).toBe("| b c |\n| --- |\n");
  });

  it("F-726 FI-46: a heading or a rule after an empty first paragraph goes on the marker's line", () => {
    const heading = nodes.heading.create({ level: 2 }, text("h"));
    expect(fresh(doc(bullets(item(p(), heading))))).toBe("- ## h\n");
    fresh(doc(bullets(item(p(), nodes.horizontal_rule.create()))));
  });

  it("F-726 FI-46: two quotes in a row inside an item stay two", () => {
    const quote = nodes.blockquote.create(null, p(text("q")));
    fresh(doc(bullets(item(p(text("a")), quote, quote))));
  });

  it("F-726 FI-46: an empty paragraph inside an item leaves the list tight", () => {
    expect(
      fresh(doc(bullets(item(p(text("a")), p()), item(p(text("b")))))),
    ).toBe("- a\n- b\n");
  });

  it("F-726 FI-46: empty paragraphs don't decide whether a list is loose", () => {
    const inner = nodes.ordered_list.create(null, item(p(), p(text("b"))));
    expect(fresh(doc(bullets(item(p(text("a")), inner))))).toBe(
      "- a\n  1. b\n",
    );
    const quote = nodes.blockquote.create(null, p(text("q")));
    fresh(doc(nodes.bullet_list.create({ tight: false }, item(p(), quote))));
  });

  it("F-726 FI-46: an emptied quote prints nothing", () => {
    const quote = nodes.blockquote.create(null, p());
    expect(fresh(doc(p(text("a")), quote))).toBe("a\n");
    fresh(doc(bullets(item(p(text("a")), quote))));
    fresh(doc(nodes.blockquote.create(null, [p(text("a")), quote])));
  });

  it("F-726 FI-46: a table with uneven rows keeps every cell", () => {
    const cell = (s: string) => nodes.table_cell.create(null, text(s));
    const table = nodes.table.create({ align: [null, "left"] }, [
      nodes.table_row.create(null, [cell("a")]),
      nodes.table_row.create(null, [cell("b"), cell("c")]),
    ]);
    expect(printMarkdown(doc(table), parseMarkdown("").source, "\n")).toBe(
      "| a |  |\n| --- | :--- |\n| b | c |\n",
    );
  });

  it("F-726 FI-46: what Markdown can't write doesn't spoil a link at the start of its paragraph", () => {
    const to = (href: string) => docSchema.mark("link", { href });
    const heading = nodes.heading.create({ level: 4 }, [
      docSchema.text("x", [to("a(b)")]),
      text(" "),
      // marked can't read a backtick in code inside a link
      docSchema.text("rx`o", [
        to("x%20y"),
        docSchema.mark("em"),
        docSchema.mark("code"),
      ]),
    ]);
    const out = printMarkdown(doc(heading), parseMarkdown("").source, "\n");
    expect(out.startsWith("#### [x](<a(b)>) ")).toBe(true);
  });

  it("F-726 FI-46: two hard breaks in a row stay two", () => {
    const br = nodes.hard_break.create();
    expect(fresh(doc(p(text("a"), br, br, text("b"))))).toBe("a  \n\\\nb\n");
  });

  it("F-726 FI-46: an empty first paragraph before another paragraph is nothing", () => {
    expect(fresh(doc(bullets(item(p(), p(text("a"))))))).toBe("- a\n");
  });

  it("F-726 FI-46: a loose list of one block is tight, the only way Markdown writes it", () => {
    const loose = nodes.bullet_list.create({ tight: false }, [
      item(p(text("a"))),
    ]);
    expect(fresh(doc(loose))).toBe("- a\n");
    expect(normaliseDoc(doc(loose)).firstChild?.attrs.tight).toBe(true);
  });

  it("F-726 FI-46: a rule inside an item prints ___, so it makes no heading", () => {
    fresh(doc(bullets(item(p(text("a")), nodes.horizontal_rule.create()))));
  });

  it("F-726 FI-46: a table cell with | is escaped", () => {
    const source = "| a | b |\n|---|---|\n| 1   | 2 |\n";
    const table = blockAt(source, 0);
    const cell = nodes.table_cell.create(null, text("x|y"));
    const row = table
      .child(1)
      .copy(table.child(1).content.replaceChild(1, cell));
    const edited = table.copy(table.content.replaceChild(1, row));
    expect(expectOnlyBlockChanges(source, 0, edited)).toBe(
      "| a | b |\n|---|---|\n| 1   | x\\|y |\n",
    );
  });

  it("F-726 FI-46: new text uses the file's main line ending and the BOM stays", () => {
    const source = "\uFEFFone\r\n\r\ntwo\r\n";
    const { doc: parsed, source: original } = parseMarkdown(source);
    const added = parsed.copy(parsed.content.addToEnd(p(text("three"))));
    expect(printMarkdown(added, original, "\n")).toBe(
      "\uFEFFone\r\n\r\ntwo\r\n\r\nthree\r\n",
    );
    expect(typed(source, 0)).toBe("\uFEFFone zebra\r\n\r\ntwo\r\n");
  });

  it("F-726 FI-46: `final` ends a file that had no blocks, and a field gets none", () => {
    const { source } = parseMarkdown("");
    expect(printMarkdown(doc(p(text("a"))), source, "\n")).toBe("a\n");
    expect(printMarkdown(doc(p(text("a"))), source, "")).toBe("a");
  });

  it("F-726 FI-46: deleting everything leaves only the BOM", () => {
    const { source } = parseMarkdown("\uFEFFa\n\nb\n");
    expect(printMarkdown(doc(p()), source, "\n")).toBe("\uFEFF");
  });
});

describe("F-726 printing over the original", () => {
  it("F-726 FI-46: hard wraps stay in an edited paragraph", () => {
    expect(typed("one\ntwo\nthree\n", 0)).toBe("one\ntwo\nthree zebra\n");
  });

  it("F-726 FI-46: __bold__ and _emphasis_ keep their delimiters", () => {
    expect(typed("__a__ and _b_ c\n", 0)).toBe("__a__ and _b_ c zebra\n");
  });

  it("F-726 FI-46: 1. 1. 1. numbering stays while items keep their places", () => {
    expect(typed("1. a\n1. b\n1. c\n", 0)).toBe("1. a\n1. b\n1. c zebra\n");
  });

  it("F-726 FI-46: an inserted item renumbers the items that moved", () => {
    const source = "1. a\n2. b\n";
    const list = blockAt(source, 0);
    const edited = list.copy(list.content.addToStart(item(p(text("new")))));
    expect(expectOnlyBlockChanges(source, 0, edited)).toBe(
      "1. new\n2. a\n3. b\n",
    );
  });

  it("F-726 FI-46: unchanged list items keep their bytes, marker and gaps", () => {
    expect(typed("*   a\n    wrapped\n\n*   b\n", 0)).toBe(
      "*   a\n    wrapped\n\n* b zebra\n",
    );
  });

  it("F-726 FI-46: a reference link beside an edit stays", () => {
    const source = "see [the docs][d] here\n\n[d]: https://a.b\n";
    expect(typed(source, 0)).toBe(
      "see [the docs][d] here zebra\n\n[d]: https://a.b\n",
    );
  });

  it("F-726 FI-46: a paragraph edited before a new one is typed keeps its delimiters and wraps", () => {
    const { doc: parsed, source } = parseMarkdown(
      "_MultiQC_ collects\nthe reports.\n\nlast\n",
    );
    const [first, last] = parsed.children as readonly [Node, Node];
    const edited = typeAtEnd(first) as Node;
    expect(printMarkdown(doc(edited, p(text("new")), last), source, "\n")).toBe(
      "_MultiQC_ collects\nthe reports. zebra\n\nnew\n\nlast\n",
    );
    expect(printMarkdown(doc(p(text("new")), edited, last), source, "\n")).toBe(
      "new\n\n_MultiQC_ collects\nthe reports. zebra\n\nlast\n",
    );
  });

  it("F-726 FI-46: splitting a paragraph keeps the bytes of both halves", () => {
    const { doc: parsed, source } = parseMarkdown(
      "_One_ is\nhere. __Two__ is\nthere.\n\nlast\n",
    );
    const [, last] = parsed.children as readonly [Node, Node];
    const one = p(text("One", "em"), text(" is here."));
    const two = p(text("Two", "strong"), text(" is there."));
    expect(printMarkdown(doc(one, two, last), source, "\n")).toBe(
      "_One_ is\nhere.\n\n__Two__ is\nthere.\n\nlast\n",
    );
  });

  it("F-726 FI-46: a moved block keeps its bytes", () => {
    const { doc: parsed, source } = parseMarkdown(
      "a  *b*\n\nsecond\n\nthird\n",
    );
    const [a, b, c] = parsed.children as readonly [Node, Node, Node];
    expect(printMarkdown(doc(b, a, c), source, "\n")).toBe(
      "second\n\na  *b*\n\nthird\n",
    );
  });

  it("F-726 FI-46: normalising moves spaces out of marks and drops empty paragraphs", () => {
    const messy = doc(
      p(text(" "), text("a ", "strong"), text("b "), nodes.hard_break.create()),
      p(),
    );
    const clean = doc(p(text("a", "strong"), text(" b")));
    expect(normaliseDoc(messy).eq(clean)).toBe(true);
    expect(printMarkdown(messy, parseMarkdown("").source, "\n")).toBe(
      "**a** b\n",
    );
  });
});

describe("F-726 bare links survive escaping", () => {
  it.each([
    [
      "a URL",
      "See https://nf-co.re/rnaseq for the format.",
      "See https://nf-co.re/rnaseq for the format. of \\<sample\\>.csv",
    ],
    [
      "a www address",
      "See www.nf-co.re for it",
      "See www.nf-co.re for it of \\<sample\\>.csv",
    ],
    [
      "an email address",
      "Ask help@nf-co.re",
      "Ask help@nf-co.re of \\<sample\\>.csv",
    ],
    [
      "one in a list item",
      "- see https://a.b/c\n- ask help@nf-co.re",
      "- see https://a.b/c\n- ask help@nf-co.re of \\<sample\\>.csv",
    ],
    [
      "one in a table cell",
      "| a |\n| --- |\n| https://a.b/c |",
      "| a |\n| --- |\n| https://a.b/c of \\<sample\\>.csv |",
    ],
    [
      "a URL with _ and *",
      "At https://a.b/x_y*z*w now",
      "At https://a.b/x_y*z*w now of \\<sample\\>.csv",
    ],
    [
      "a URL next to bold text",
      "**Docs** https://a.b **here**",
      "**Docs** https://a.b **here** of \\<sample\\>.csv",
    ],
    [
      "a URL with # in a heading that ends with #",
      "# At https://a.b/#x \\#",
      "# At https://a.b/#x # of \\<sample\\>.csv",
    ],
  ])("F-726 FI-46: keeps %s", (_, before, after) => {
    const { doc: parsed } = parseMarkdown(`${before}\n`);
    const edited = typeAtEnd(parsed.child(0), " of <sample>.csv") as Node;
    const out = expectOnlyBlockChanges(`${before}\n`, 0, edited);
    expect(out).toBe(`${after}\n`);
    expect(autolinks(out)).toEqual(autolinks(before));
  });

  it("F-726 FI-46: typed text that would swallow an escape is still kept as typed", () => {
    for (const typed of ["<https://a.b>", "[https://a.b](x)", "https://a.b<c>"])
      fresh(doc(p(text(typed))));
  });
});

describe("F-726 link targets with spaces", () => {
  it("F-726 FI-46: a paragraph with `<my file.md>` is printed as written, not escaped", () => {
    const source = "see [a](<my file.md>) and *b*\n";
    const { doc: parsed } = parseMarkdown(source);
    const edited = typeAtEnd(parsed.child(0), " of <x>") as Node;
    expect(expectOnlyBlockChanges(source, 0, edited)).toBe(
      "see [a](<my file.md>) and *b* of \\<x\\>\n",
    );
    const link = docSchema.mark("link", { href: "my file.md" });
    expect(fresh(doc(p(docSchema.text("a_b c", [link]))))).toBe(
      "[a_b c](<my file.md>)\n",
    );
  });
});
