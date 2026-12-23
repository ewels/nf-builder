// F-726, UX-85: two editors of one file, each with one edit, give a text with both.
import { describe, expect, it } from "vitest";
import { mergeText } from "../../src/code/merge-text";

describe("F-726 mergeText", () => {
  it.each([
    ["apart, mine first", "a b c", "A b c", "a b C", "A b C"],
    ["apart, theirs first", "a b c", "a b C", "A b c", "A b C"],
    ["only theirs", "a", "a", "b", "b"],
    ["only mine", "a", "b", "a", "b"],
    ["the same edit", "a", "ab", "ab", "ab"],
    ["the same place", "a b", "a x", "a y", null],
    ["typed on from theirs", "x", "xab", "xa", null],
  ])("F-726 UX-85: %s", (_, base, mine, theirs, want) => {
    expect(mergeText(base, mine, theirs)).toBe(want);
  });
});
