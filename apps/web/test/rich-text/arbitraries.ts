// Generators for the Markdown model's property tests (F-726).
import fc from "fast-check";
import type { Mark, Node } from "prosemirror-model";
import { docSchema } from "../../src/rich-text/schema";

const { nodes, marks } = docSchema;

export const URLS = [
  "https://nf-co.re/x",
  "https://a.b/x_y*z*w?q=1&r=2#s",
  "www.nf-co.re/a_b",
  "help@nf-co.re",
];

const word = fc.oneof(
  { weight: 6, arbitrary: fc.stringMatching(/^[a-z]{1,6}$/) },
  {
    weight: 2,
    arbitrary: fc.constantFrom(
      ...["*", "_x_", "`", "[a]", "<b>", "&amp;", "1.", "-", "#", ">", "|"],
      ...["\\", "http://a.b", "~~", "x_y_z", "a*b", "!", "+", "---"],
      ...["a@b.co", "www.a.b", "[x]", "***", "](", "a](b"],
    ),
  },
  { weight: 2, arbitrary: fc.constantFrom(...URLS) },
);

const wordMarks: fc.Arbitrary<Mark[]> = fc
  .uniqueArray(fc.constantFrom("strong", "em", "del", "code"), { maxLength: 3 })
  .chain((names) =>
    fc
      .option(fc.constantFrom("https://a.b/c", "x%20y", "a(b)"), {
        nil: null,
        freq: 4,
      })
      .map((href) => [
        ...names.map((name) => docSchema.mark(name)),
        ...(href === null ? [] : [marks.link.create({ href })]),
      ]),
  );

/** marked 18.2.1 can't read either of these back, however they are printed; nothing else is left out. */
function unreadable(text: string, set: readonly Mark[]): boolean {
  if (!set.some((m) => m.type === marks.link)) return false;
  // 1. a link whose text contains `](`
  if (text.includes("](")) return true;
  // 2. a lone backtick in code inside a link
  return text === "`" && set.some((m) => m.type === marks.code);
}

const inline: fc.Arbitrary<Node[]> = fc
  .array(
    fc.tuple(word, wordMarks).filter(([w, m]) => !unreadable(w, m)),
    { minLength: 1, maxLength: 6 },
  )
  .map((words) =>
    words.flatMap(([w, m], i) => [
      ...(i > 0 ? [docSchema.text(" ")] : []),
      docSchema.text(w, m),
    ]),
  );

const paragraph = inline.map((c) => nodes.paragraph.create(null, c));
const heading = fc
  .tuple(fc.integer({ min: 1, max: 6 }), inline)
  .map(([level, c]) => nodes.heading.create({ level }, c));
const codeBlock = fc
  .tuple(
    fc.constantFrom("", "groovy"),
    fc.array(fc.constantFrom("a", "", "```", "  b", "~~~"), {
      minLength: 1,
      maxLength: 4,
    }),
  )
  .map(([lang, lines]) => {
    const text = lines.join("\n");
    return nodes.code_block.create(
      { lang },
      text ? docSchema.text(text) : null,
    );
  });
const rule = fc.constant(nodes.horizontal_rule.create());
const table = fc.integer({ min: 1, max: 3 }).chain((width) =>
  fc
    .array(fc.array(inline, { minLength: width, maxLength: width }), {
      minLength: 1,
      maxLength: 3,
    })
    .map((rows) =>
      nodes.table.create(
        { align: Array(width).fill(null) },
        rows.map((row) =>
          nodes.table_row.create(
            null,
            row.map((cell) => nodes.table_cell.create(null, cell)),
          ),
        ),
      ),
    ),
);
const leaf = fc.oneof(paragraph, paragraph, heading, codeBlock);

const list = (inner: fc.Arbitrary<Node>): fc.Arbitrary<Node> =>
  fc
    .tuple(
      fc.boolean(),
      fc.boolean(),
      fc.integer({ min: 1, max: 12 }),
      fc.array(fc.tuple(paragraph, fc.array(inner, { maxLength: 2 })), {
        minLength: 1,
        maxLength: 4,
      }),
    )
    .map(([ordered, wantTight, start, entries]) => {
      // a tight item holds its text and at most one list
      const items = entries.map(([p, rest]) =>
        nodes.list_item.create(null, [
          p,
          ...(wantTight
            ? rest.filter((x) => /list/.test(x.type.name)).slice(0, 1)
            : rest),
        ]),
      );
      // Markdown can't say that a single item with a single block is loose
      const several =
        items.length > 1 || ((items[0]?.childCount ?? 0) > 1 && !wantTight);
      const tight = wantTight || !several;
      return ordered
        ? nodes.ordered_list.create({ start, tight }, items)
        : nodes.bullet_list.create({ tight }, items);
    });

const block = fc.oneof(
  paragraph,
  heading,
  codeBlock,
  rule,
  table,
  list(fc.oneof(leaf, list(paragraph))),
  fc
    .array(leaf, { minLength: 1, maxLength: 3 })
    .map((k) => nodes.blockquote.create(null, k)),
);

export const documents: fc.Arbitrary<Node> = fc
  .array(block, { minLength: 1, maxLength: 5 })
  .map((blocks) => nodes.doc.create(null, blocks));

/** Lines that start, end and break Markdown constructs, joined with any line ending. */
export const texts: fc.Arbitrary<string> = fc
  .tuple(
    fc.boolean(),
    fc.array(
      fc.constantFrom(
        ...["# a", "- x", "  - y", "1. z", "", "", "\r\n", "text *b*", "> q"],
        ...["```", "| a | b |", "|---|---|", "<div>", "</div>", "[a]: b"],
        ...["\t", "  ", "===", "---", "*  *"],
      ),
      { maxLength: 14 },
    ),
    fc.constantFrom("\n", "\r\n", "\r"),
  )
  .map(([bom, lines, eol]) => (bom ? "\uFEFF" : "") + lines.join(eol));

/** A paragraph as someone writes it: one delimiter style, hard wraps between words. */
export const writtenParagraphs: fc.Arbitrary<string> = fc
  .tuple(
    fc.constantFrom(["**", "*"], ["__", "_"], ["**", "_"], ["__", "*"]),
    fc.array(
      fc.tuple(
        fc.stringMatching(/^[a-z]{2,6}$/),
        fc.constantFrom("", "", "strong", "em"),
        fc.constantFrom(" ", " ", "\n"),
      ),
      { minLength: 2, maxLength: 8 },
    ),
  )
  .map(([[strong = "", em = ""], words]) =>
    words
      .map(([w, mark, gap], i) => {
        const d = mark === "strong" ? strong : mark === "em" ? em : "";
        return (i > 0 ? gap : "") + d + w + d;
      })
      .join(""),
  );
