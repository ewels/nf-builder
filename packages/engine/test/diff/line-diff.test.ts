import { describe, expect, it } from "vitest";
import { lineDiff } from "../../src/diff/line-diff";

const kinds = (before: string, after: string) =>
  lineDiff(before, after).map((l) => `${l.kind}:${l.text}`);

describe("lineDiff", () => {
  it("F-712 step 4 FI-21 FI-52: lineDiff gives same, add and del rows with old and new line numbers", () => {
    expect(lineDiff("a\nb\nc\n", "a\nx\nc\n")).toEqual([
      { kind: "same", text: "a", oldLine: 1, newLine: 1 },
      { kind: "del", text: "b", oldLine: 2, newLine: null },
      { kind: "add", text: "x", oldLine: null, newLine: 2 },
      { kind: "same", text: "c", oldLine: 3, newLine: 3 },
    ]);
    expect(kinds("a\nb\n", "a\nb\nc\nd\n")).toEqual([
      "same:a",
      "same:b",
      "add:c",
      "add:d",
    ]);
    expect(kinds("a\nb\nc\n", "b\n")).toEqual(["del:a", "same:b", "del:c"]);
  });

  it("F-712 step 4 FI-21 FI-52: lineDiff of equal texts is all same rows", () => {
    expect(kinds("a\nb\n", "a\nb\n")).toEqual(["same:a", "same:b"]);
  });

  it("F-712 step 4 FI-21 FI-52: lineDiff handles empty texts, CRLF and a final newline without a phantom row", () => {
    expect(lineDiff("", "")).toEqual([]);
    expect(kinds("", "a\n")).toEqual(["add:a"]);
    expect(kinds("a\n", "")).toEqual(["del:a"]);
    expect(kinds("a\r\nb\r\n", "a\nb\n")).toEqual(["same:a", "same:b"]);
    expect(kinds("a\nb", "a\nb\n")).toEqual(["same:a", "same:b"]);
    expect(kinds("a\n\n", "a\n")).toEqual(["same:a", "del:"]);
  });
});
