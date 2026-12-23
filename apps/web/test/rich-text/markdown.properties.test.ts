// F-726: the Markdown source is kept; only what was edited is printed.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import fc from "fast-check";
import { history, undo } from "prosemirror-history";
import type { Node } from "prosemirror-model";
import { EditorState } from "prosemirror-state";
import { describe, expect, it } from "vitest";
import { parseMarkdown } from "../../src/rich-text/parse";
import { printMarkdown } from "../../src/rich-text/print";
import { docSchema } from "../../src/rich-text/schema";
import { documents, texts, writtenParagraphs } from "./arbitraries";
import {
  autolinks,
  expectBytesKept,
  expectOnlyBlockChanges,
  expectReadsBack,
  typeAtEnd,
} from "./support";

const ROOT = join(import.meta.dirname, "../../../..");

function markdownFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".md"))
    .map((name) => join(ROOT, dir, name));
}

/** Parses, prints unedited, and checks that nothing but blank space lies between blocks. */
function expectIdentity(text: string) {
  const { doc, source } = parseMarkdown(text);
  expect(printMarkdown(doc, source, "\n")).toBe(text);
  let at = 0;
  for (const block of source.blocks) {
    expect(source.body.slice(at, block.start).trim()).toBe("");
    at = block.end;
  }
  expect(source.body.slice(at).trim()).toBe("");
}

describe("F-726 source-preserving Markdown", () => {
  it("F-726 FI-46: parse then print is byte-identical for any lines and line endings", () => {
    fc.assert(fc.property(texts, expectIdentity), {
      seed: 726,
      numRuns: 2000,
    });
  });

  it("F-726 FI-46: parse then print is byte-identical for every Markdown file in docs/ and the templates", () => {
    const files = [
      ...markdownFiles("docs"),
      ...markdownFiles("packages/lang-2610/templates"),
      ...markdownFiles("packages/lang-2610/docs-publishing"),
    ];
    expect(files.length).toBeGreaterThan(100);
    for (const file of files) expectIdentity(readFileSync(file, "utf8"));
  });

  it("F-726 FI-46: editing block i changes only block i's bytes", () => {
    let edits = 0;
    const printed = documents.map((doc) =>
      printMarkdown(doc, parseMarkdown("").source, "\n"),
    );
    fc.assert(
      fc.property(
        fc.oneof(
          fc.record({ text: texts, generated: fc.constant(false) }),
          fc.record({ text: printed, generated: fc.constant(true) }),
        ),
        fc.nat(),
        ({ text, generated }, pick) => {
          const { doc, source } = parseMarkdown(text);
          const blocks = doc.children;
          const i = pick % blocks.length;
          const block = blocks[i];
          const edited = block && typeAtEnd(block);
          // an empty document has no block to keep the others apart from
          if (!edited || source.blocks.length === 0) return;
          // Hand-written lines can indent a later block so that it joins an edited list: its bytes
          // stay, so only generated documents are also read back.
          const check = generated ? expectOnlyBlockChanges : expectBytesKept;
          expect(check(text, i, edited)).toContain("zebra");
          edits += 1;
        },
      ),
      { seed: 727, numRuns: 400 },
    );
    expect(edits).toBeGreaterThan(100);
  }, 30_000);

  it("F-726 FI-46: editing block i and inserting a new block after it keeps every other byte and block i's untouched prefix", () => {
    fc.assert(
      fc.property(
        fc.array(writtenParagraphs, { minLength: 1, maxLength: 4 }),
        fc.nat(),
        (paragraphs, pick) => {
          const text = `${paragraphs.join("\n\n")}\n`;
          const { doc, source } = parseMarkdown(text);
          const blocks = doc.children;
          const i = pick % blocks.length;
          const original = source.blocks[i];
          if (!original) throw new Error("no block");
          const added = docSchema.node("paragraph", null, [
            docSchema.text("quokka"),
          ]);
          const next = docSchema.nodes.doc.create(null, [
            ...blocks.slice(0, i),
            typeAtEnd(blocks[i] as Node) as Node,
            added,
            ...blocks.slice(i + 1),
          ]);
          const out = expectReadsBack(next, source);
          const head = source.body.slice(0, original.end);
          const tail = source.body.slice(original.end);
          expect(out).toBe(`${head} zebra\n\nquokka${tail}`);
        },
      ),
      { seed: 730, numRuns: 400 },
    );
  });

  it("F-726 FI-46: print then parse gives the same document", () => {
    fc.assert(
      fc.property(documents, (doc) => {
        expectReadsBack(doc, parseMarkdown("").source);
      }),
      { seed: 728, numRuns: 300 },
    );
  }, 30_000);

  it("F-726 FI-46: an edit that needs escaping leaves the same bare URLs linked", () => {
    let links = 0;
    fc.assert(
      fc.property(documents, fc.nat(), (generated, pick) => {
        const text = printMarkdown(generated, parseMarkdown("").source, "\n");
        const { doc, source } = parseMarkdown(text);
        const i = pick % doc.childCount;
        const block = doc.children[i];
        const edited = block && typeAtEnd(block, " <zebra>");
        if (!edited) return;
        const out = expectOnlyBlockChanges(text, i, edited);
        expect(autolinks(out), out).toEqual(autolinks(text));
        links += autolinks(text).length;
      }),
      { seed: 731, numRuns: Number(process.env.MD_RUNS ?? 600) },
    );
    expect(links).toBeGreaterThan(100);
  }, 30_000);

  it("F-726 FI-46: undoing back to the start gives the original bytes", () => {
    let undone = 0;
    const edit = fc.record({
      at: fc.nat(),
      length: fc.nat(8),
      insert: fc.constantFrom("", "x", " ", "*", "# ", "| "),
    });
    fc.assert(
      fc.property(
        texts,
        fc.array(edit, { minLength: 1, maxLength: 6 }),
        (text, edits) => {
          const { doc, source } = parseMarkdown(text);
          let state = EditorState.create({ doc, plugins: [history()] });
          for (const { at, length, insert } of edits) {
            const spots: [number, number][] = [];
            state.doc.descendants((node, pos) => {
              if (node.isTextblock) spots.push([pos + 1, node.content.size]);
            });
            const spot = spots[at % Math.max(1, spots.length)];
            if (!spot) return;
            const [start, size] = spot;
            const from = start + (at % (size + 1));
            const to = Math.min(start + size, from + length);
            state = state.apply(state.tr.insertText(insert, from, to));
            // every step in between prints
            printMarkdown(state.doc, source, "\n");
          }
          while (
            undo(state, (tr) => {
              state = state.apply(tr);
              undone += 1;
            })
          );
          expect(printMarkdown(state.doc, source, "\n")).toBe(text);
        },
      ),
      { seed: 729, numRuns: 200 },
    );
    expect(undone).toBeGreaterThan(50);
  });
});
