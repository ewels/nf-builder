import { describe, expect, it } from "vitest";
import {
  describeNames,
  docTextProblem,
  parseDocComment,
  printDocComment,
  removeDocEntry,
  renameDocEntry,
  returnFor,
  unnamedReturn,
} from "../src/doc-comment";

const tags = `/**
 * Writes a greeting to a file.
 *
 * @param name Who to greet
 * @param times How often,
 *   as a number
 * @return text The greeting file
 * @see https://example.org
 */`;

const lists = `/**
 * Counts numbers.
 *
 * Inputs:
 *   - numbers: the numbers to count
 *   - - extra: more,
 *       continued
 * Outputs:
 *   - count: the count file
 */`;

describe("doc comments", () => {
  it("F-726 UX-85: says which lines hold the description", () => {
    expect(
      parseDocComment("/**\n * One.\n *\n * Two.\n *\n * @param a A\n */")
        .descriptionLines,
    ).toEqual({ first: 1, last: 3 });
    expect(parseDocComment("/** One. */").descriptionLines).toEqual({
      first: 0,
      last: 0,
    });
    expect(parseDocComment("/** @param a A */").descriptionLines).toBeNull();
  });

  it("F-311 LA-50 ADR-0013: printDocComment writes text, a blank line, @param per input and @return name per named output, @return text for an unnamed one, no tag for an empty text, and null for empty content", () => {
    expect(
      printDocComment({
        description: "Writes a greeting.",
        params: [
          { name: "name", text: "Who to greet" },
          { name: "quiet", text: "" },
        ],
        returns: [
          { name: "text", text: "The file" },
          { name: "log", text: "" },
        ],
        kept: ["@see x"],
      }),
    ).toBe(
      "/**\n * Writes a greeting.\n *\n * @param name Who to greet\n * @return text The file\n * @see x\n */",
    );
    expect(
      printDocComment({
        description: "",
        params: [],
        returns: [{ name: null, text: "The result" }],
        kept: [],
      }),
    ).toBe("/**\n * @return The result\n */");
    expect(
      printDocComment({
        description: "One.\n\nTwo.",
        params: [],
        returns: [],
        kept: [],
      }),
    ).toBe("/**\n * One.\n *\n * Two.\n */");
    expect(
      printDocComment({ description: "", params: [], returns: [], kept: [] }),
    ).toBeNull();
    expect(
      printDocComment({
        description: "",
        params: [{ name: "a", text: "" }],
        returns: [],
        kept: [],
      }),
    ).toBeNull();
  });

  it("F-311 LA-50: kept @param and @return tags sit with their kind, and other kept lines come last", () => {
    expect(
      printDocComment({
        description: "d",
        params: [{ name: "a", text: "A" }],
        returns: [{ name: "r", text: "R" }],
        kept: ["@see x", "@return z Z", "@param b B"],
      }),
    ).toBe(
      "/**\n * d\n *\n * @param a A\n * @param b B\n * @return r R\n * @return z Z\n * @see x\n */",
    );
  });

  it("F-311 LA-51: tag style is read, with continuation lines joined by a space, as nf-docs 0.4.0 does", () => {
    const doc = parseDocComment(tags);
    expect(doc.style).toBe("tags");
    expect(doc.description).toBe("Writes a greeting to a file.");
    expect(doc.params.map((p) => [p.name, p.text])).toEqual([
      ["name", "Who to greet"],
      ["times", "How often, as a number"],
    ]);
    expect(doc.returns.map((p) => [p.name, p.text])).toEqual([
      ["text", "The greeting file"],
    ]);
    expect(
      parseDocComment("/** @return The file */").returns.map((r) => r.name),
    ).toEqual(["The"]);
    expect(parseDocComment("/**\n * @return\n */").returns).toEqual([
      expect.objectContaining({ name: null, text: "" }),
    ]);
    expect(parseDocComment("/** just text */").style).toBeNull();
  });

  it("F-311 LA-51: the Inputs: / Outputs: lists are read (- name: text and - - name: text) and style is lists", () => {
    const doc = parseDocComment(lists);
    expect(doc.style).toBe("lists");
    expect(doc.description).toBe("Counts numbers.");
    expect(doc.params.map((p) => [p.name, p.text])).toEqual([
      ["numbers", "the numbers to count"],
      ["extra", "more, continued"],
    ]);
    expect(doc.returns.map((p) => [p.name, p.text])).toEqual([
      ["count", "the count file"],
    ]);
  });

  it("F-311 LA-51: unknown tags are kept verbatim and in order", () => {
    const doc = parseDocComment(
      "/**\n * Text.\n *\n * @since 1.0\n * @param a A\n * @see one\n *   two\n */",
    );
    expect(doc.other).toEqual(["@since 1.0", "@see one\n  two"]);
    expect(doc.params[0]?.lines).toEqual(["@param a A"]);
  });

  it("F-311 LA-52: renameDocEntry renames one @param or @return, or one list bullet, and every other byte is unchanged", () => {
    expect(renameDocEntry(tags, "param", "name", "who")).toBe(
      tags.replace("@param name ", "@param who "),
    );
    expect(renameDocEntry(tags, "return", "text", "file")).toBe(
      tags.replace("@return text ", "@return file "),
    );
    expect(renameDocEntry(lists, "param", "numbers", "values")).toBe(
      lists.replace("- numbers:", "- values:"),
    );
    expect(renameDocEntry(lists, "param", "extra", "more")).toBe(
      lists.replace("- - extra:", "- - more:"),
    );
    expect(renameDocEntry(lists, "return", "count", "total")).toBe(
      lists.replace("- count:", "- total:"),
    );
    expect(renameDocEntry(tags, "param", "nope", "x")).toBe(tags);
    expect(renameDocEntry("/** @param a A */", "param", "a", "b")).toBe(
      "/** @param b A */",
    );
  });

  it("F-311 LA-52: removeDocEntry removes the tag and its continuation lines", () => {
    expect(removeDocEntry(tags, "param", "times")).toBe(
      tags.replace(" * @param times How often,\n *   as a number\n", ""),
    );
    expect(removeDocEntry(tags, "return", "text")).toBe(
      tags.replace(" * @return text The greeting file\n", ""),
    );
    expect(removeDocEntry(lists, "param", "extra")).toBe(
      lists.replace(" *   - - extra: more,\n *       continued\n", ""),
    );
    expect(removeDocEntry(tags, "param", "nope")).toBe(tags);
  });

  it("F-311 LA-50: describeNames joins a tuple's components as nf-docs does", () => {
    const doc = parseDocComment(
      "/**\n * @param meta Sample\n * @param reads The reads\n */",
    );
    expect(describeNames(doc, "param", ["meta", "reads"])).toBe(
      "`meta`: Sample; `reads`: The reads",
    );
    expect(describeNames(doc, "param", ["reads", "other"])).toBe(
      "`reads`: The reads",
    );
    expect(describeNames(doc, "param", ["other"])).toBeNull();
  });

  it("F-311 LA-50: docTextProblem flags */, and in Markdown a line starting with @, Inputs: or Outputs:", () => {
    expect(docTextProblem("fine", false)).toBeNull();
    expect(docTextProblem("ends */ here", false)).toMatch(/\*\//);
    expect(docTextProblem("@param x", false)).toBeNull();
    expect(docTextProblem("a\n@param x", true)).toMatch(/@/);
    expect(docTextProblem("a\n  inputs: x", true)).toMatch(/Inputs:/);
    expect(docTextProblem("Outputs: x", true)).toMatch(/Outputs:/);
    expect(docTextProblem("email me@example.org\n/* no", true)).toBeNull();
    expect(docTextProblem("a */", true)).toMatch(/\*\//);
  });

  it("F-311 LA-50 UX-46: returnFor reads an unnamed multi-word @return, which parses as a name, as the text of a sole unnamed output", () => {
    const doc = parseDocComment("/**\n * @return The greeting file\n */");
    expect(returnFor(doc, "", [""])).toBe("The greeting file");
    expect(unnamedReturn(doc, [""])?.name).toBe("The");
    // a named output, or no unnamed output, leaves it a named tag
    expect(returnFor(doc, "The", ["The"])).toBe("greeting file");
    expect(returnFor(doc, "text", ["text"])).toBe("");
    expect(unnamedReturn(doc, ["text"])).toBeNull();
    // a tag naming a real output is that output's, not the unnamed one's
    const named = parseDocComment("/**\n * @return text The file\n */");
    expect(returnFor(named, "text", ["text"])).toBe("The file");
    expect(unnamedReturn(named, [""])?.name).toBe("text");
    // an unnamed one-word return, and the unnamed text on a named output
    const one = parseDocComment("/** @return Done */");
    expect(returnFor(one, "", [""])).toBe("Done");
    expect(returnFor(one, "a", ["a", "b"])).toBe("Done");
  });

  it("F-311 LA-52: removeDocEntry keeps the comment's opening and closing when the tag shares a line with them, and gives null when nothing is left", () => {
    expect(
      removeDocEntry("/**\n * @param name Who */", "param", "name"),
    ).toBeNull();
    expect(removeDocEntry("/** @param a A */", "param", "a")).toBeNull();
    expect(
      removeDocEntry("/** @param a A\n * @param b B\n */", "param", "a"),
    ).toBe("/**\n * @param b B\n */");
    expect(
      removeDocEntry("/**\n * Text.\n * @param b B */", "param", "b"),
    ).toBe("/**\n * Text.\n */");
    expect(removeDocEntry("/**\n * @param a A\n */", "param", "a")).toBeNull();
    expect(removeDocEntry("/** @return Done */", "return", null)).toBeNull();
    expect(
      removeDocEntry("/**\n * T.\n * @return The file\n */", "return", "The"),
    ).toBe("/**\n * T.\n */");
  });
});

describe("doc comments with text that has no place", () => {
  it("F-726 LA-51: reports the lines it can't read and later entries with other text, and reads the rest as before", () => {
    const doc = parseDocComment(
      "/**\n * Align reads.\n *\n * Input: FASTQ files, paired\n *   * b: B\n * stray\n * Outputs:\n * - out: O\n *\n * @return out A\n * @returns out B\n * @param a A\n * @param a A\n */",
    );
    expect(doc.unread).toEqual([
      "Input: FASTQ files, paired",
      "* b: B",
      "stray",
    ]);
    expect(doc.duplicates.map((e) => e.text)).toEqual(["A", "B"]);
    expect(doc.description).toBe("Align reads.");
    expect(doc.returns.map((e) => e.text)).toEqual(["O", "A", "B"]);
    expect(parseDocComment(lists).unread).toEqual([]);
    expect(parseDocComment(tags).duplicates).toEqual([]);
  });

  it("F-726 LA-52: removing the only tag keeps a comment with unread text", () => {
    expect(
      removeDocEntry("/**\n * Input: reads\n * @param a A\n */", "param", "a"),
    ).toBe("/**\n * Input: reads\n */");
  });
});
