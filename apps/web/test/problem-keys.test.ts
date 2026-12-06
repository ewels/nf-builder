import { describe, expect, it } from "vitest";
import {
  focusAfterFix,
  focusAfterRemoval,
  nextRowFocus,
} from "../src/problems/problem-keys";

const rows = [
  { key: "a", fixable: true },
  { key: "b", fixable: false },
  { key: "c", fixable: true },
];

describe("problem list keys", () => {
  it("F-309 UX-70 QA-11: ArrowUp and ArrowDown move between rows across files, Home and End go to the ends, ArrowRight and ArrowLeft move between a row's go and fix buttons", () => {
    const go = (key: string) => ({ key, part: "go" as const });
    expect(nextRowFocus(rows, go("a"), "ArrowDown")).toEqual(go("b"));
    expect(nextRowFocus(rows, go("b"), "ArrowDown")).toEqual(go("c"));
    // no wrapping at the ends
    expect(nextRowFocus(rows, go("c"), "ArrowDown")).toEqual(go("c"));
    expect(nextRowFocus(rows, go("a"), "ArrowUp")).toEqual(go("a"));
    expect(nextRowFocus(rows, go("c"), "ArrowUp")).toEqual(go("b"));
    expect(nextRowFocus(rows, go("b"), "Home")).toEqual(go("a"));
    expect(nextRowFocus(rows, go("b"), "End")).toEqual(go("c"));
    expect(nextRowFocus(rows, go("a"), "ArrowRight")).toEqual({
      key: "a",
      part: "fix",
    });
    expect(nextRowFocus(rows, { key: "a", part: "fix" }, "ArrowLeft")).toEqual(
      go("a"),
    );
    // a row without a fix has nothing to the right
    expect(nextRowFocus(rows, go("b"), "ArrowRight")).toEqual(go("b"));
    // up and down land on a row's go button
    expect(nextRowFocus(rows, { key: "a", part: "fix" }, "ArrowDown")).toEqual(
      go("b"),
    );
    // other keys are not ours; no focus yet starts at the first row
    expect(nextRowFocus(rows, go("a"), "Tab")).toBeNull();
    expect(nextRowFocus(rows, null, "ArrowDown")).toEqual(go("a"));
    expect(nextRowFocus([], null, "ArrowDown")).toBeNull();
  });

  it("F-717 UX-03 QA-11: ArrowUp from a group's first row reaches its head and ArrowDown from a head reaches its first row; Home and End go to rows; a collapsed group's rows are skipped; with no focus a movement starts at the first row", () => {
    const ha = { key: "head:a", fixable: false, head: true };
    const hb = { key: "head:b", fixable: false, head: true };
    const a = { key: "a", fixable: true };
    const b = { key: "b", fixable: false };
    const c = { key: "c", fixable: true };
    const list = [ha, a, b, hb, c];
    const go = (key: string) => ({ key, part: "go" as const });
    const head = (key: string) => ({ key, part: "head" as const });
    expect(nextRowFocus(list, go("a"), "ArrowUp")).toEqual(head("head:a"));
    expect(nextRowFocus(list, head("head:a"), "ArrowDown")).toEqual(go("a"));
    expect(nextRowFocus(list, go("b"), "ArrowDown")).toEqual(head("head:b"));
    expect(nextRowFocus(list, head("head:b"), "ArrowDown")).toEqual(go("c"));
    expect(nextRowFocus(list, head("head:a"), "ArrowUp")).toEqual(
      head("head:a"),
    );
    // Home and End go to the first and last row, not a head
    expect(nextRowFocus(list, head("head:b"), "Home")).toEqual(go("a"));
    expect(nextRowFocus(list, head("head:a"), "End")).toEqual(go("c"));
    // a head has nothing to its sides
    expect(nextRowFocus(list, head("head:a"), "ArrowRight")).toEqual(
      head("head:a"),
    );
    expect(nextRowFocus(list, head("head:a"), "ArrowLeft")).toEqual(
      head("head:a"),
    );
    // no focus yet: the first row, not the first head
    expect(nextRowFocus(list, null, "ArrowDown")).toEqual(go("a"));
    // a collapsed group lists its head only: ArrowDown skips its rows
    expect(nextRowFocus([ha, hb, c], head("head:a"), "ArrowDown")).toEqual(
      head("head:b"),
    );
    // every group collapsed: heads are all there is
    expect(nextRowFocus([ha, hb], head("head:a"), "End")).toEqual(
      head("head:b"),
    );
    expect(nextRowFocus([ha, hb], null, "ArrowDown")).toEqual(head("head:a"));
  });

  it("F-309 QA-11: after a fix removes its row, focus goes to the row in its place, else the one before, else the list", () => {
    expect(focusAfterRemoval(["a", "b", "c"], ["a", "c"], "b")).toBe("c");
    expect(focusAfterRemoval(["a", "b", "c"], ["a", "b"], "c")).toBe("b");
    expect(focusAfterRemoval(["a"], [], "a")).toBeNull();
    expect(focusAfterRemoval(["a", "b"], ["a", "b"], "z")).toBeNull();
  });

  it("F-309 QA-11: after a refused fix its row stays and gets the focus on its fix button; after an applied one focus follows the removal", () => {
    expect(focusAfterFix(["a", "b", "c"], ["a", "b", "c"], "b")).toEqual({
      key: "b",
      part: "fix",
    });
    expect(focusAfterFix(["a", "b", "c"], ["b", "d"], "b")).toEqual({
      key: "b",
      part: "fix",
    });
    expect(focusAfterFix(["a", "b", "c"], ["a", "c"], "b")).toEqual({
      key: "c",
      part: "go",
    });
    expect(focusAfterFix(["a"], [], "a")).toBeNull();
  });
});
