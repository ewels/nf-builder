import { describe, expect, it } from "vitest";
import {
  createTypeahead,
  type KeyOption,
  moveActive,
  selectKeyAction,
  typeaheadMatch,
} from "../src/ui/listbox-keys";

const opts = (...labels: string[]): KeyOption[] =>
  labels.map((label) => ({
    label: label.replace("!", ""),
    disabled: label.endsWith("!"),
  }));

describe("F-707 moveActive (QA-10)", () => {
  const o = opts("a", "b!", "c", "d", "e!");
  it("skips disabled options", () => {
    expect(moveActive(o, 0, "next")).toBe(2);
    expect(moveActive(o, 2, "previous")).toBe(0);
  });
  it("stops at the ends unless it wraps", () => {
    expect(moveActive(o, 3, "next")).toBe(3);
    expect(moveActive(o, 0, "previous")).toBe(0);
    expect(moveActive(o, 3, "next", true)).toBe(0);
    expect(moveActive(o, 0, "previous", true)).toBe(3);
  });
  it("first and last skip disabled ends", () => {
    expect(moveActive(o, 2, "first")).toBe(0);
    expect(moveActive(o, 0, "last")).toBe(3);
  });
  it("pages by ten and clamps", () => {
    const many = opts(...Array.from({ length: 25 }, (_, i) => `o${i}`));
    expect(moveActive(many, 2, "pageDown")).toBe(12);
    expect(moveActive(many, 20, "pageDown")).toBe(24);
    expect(moveActive(many, 12, "pageUp")).toBe(2);
    expect(moveActive(many, 3, "pageUp")).toBe(0);
  });
  it("starts from nothing active", () => {
    expect(moveActive(o, -1, "next")).toBe(0);
    expect(moveActive(o, -1, "previous")).toBe(3);
  });
  it("returns -1 when every option is disabled", () => {
    expect(moveActive(opts("a!", "b!"), -1, "next")).toBe(-1);
  });
});

describe("F-707 typeaheadMatch (QA-10)", () => {
  const o = opts("Apple", "Banana", "Blueberry", "Cherry", "bad!");
  it("matches a case-insensitive prefix", () => {
    expect(typeaheadMatch(o, 0, "ch")).toBe(3);
    expect(typeaheadMatch(o, 0, "BL")).toBe(2);
  });
  it("a growing prefix stays on the current match", () => {
    expect(typeaheadMatch(o, 1, "ba")).toBe(1);
  });
  it("a repeated letter cycles through the matches and skips disabled", () => {
    expect(typeaheadMatch(o, 1, "b")).toBe(2);
    expect(typeaheadMatch(o, 2, "bb")).toBe(1);
  });
  it("returns -1 for no match or an empty buffer", () => {
    expect(typeaheadMatch(o, 0, "z")).toBe(-1);
    expect(typeaheadMatch(o, 0, "")).toBe(-1);
  });
});

describe("F-707 createTypeahead (QA-10)", () => {
  it("accumulates keys and resets after 500 ms", () => {
    const t = createTypeahead();
    expect(t.push("a", 0)).toBe("a");
    expect(t.push("b", 400)).toBe("ab");
    expect(t.push("c", 901)).toBe("c");
    t.reset();
    expect(t.push("d", 902)).toBe("d");
  });
});

describe("F-707 selectKeyAction (QA-10, APG select-only combobox)", () => {
  const k = (key: string, mods: Partial<Record<string, boolean>> = {}) => ({
    key,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    ...mods,
  });
  it("closed: Enter, Space, Down and Alt+Down open on the selected", () => {
    for (const e of [
      k("Enter"),
      k(" "),
      k("ArrowDown"),
      k("ArrowDown", { altKey: true }),
    ])
      expect(selectKeyAction(e, false, false)).toEqual({
        kind: "open",
        active: "selected",
      });
  });
  it("closed: Up opens on the selected, Home on the first, End on the last", () => {
    expect(selectKeyAction(k("ArrowUp"), false, false)).toEqual({
      kind: "open",
      active: "selected",
    });
    expect(selectKeyAction(k("Home"), false, false)).toEqual({
      kind: "open",
      active: "first",
    });
    expect(selectKeyAction(k("End"), false, false)).toEqual({
      kind: "open",
      active: "last",
    });
  });
  it("closed: a printable key types", () => {
    expect(selectKeyAction(k("x"), false, false)).toEqual({
      kind: "type",
      char: "x",
    });
  });
  it("closed: Escape and Tab do nothing", () => {
    expect(selectKeyAction(k("Escape"), false, false)).toBeNull();
    expect(selectKeyAction(k("Tab"), false, false)).toBeNull();
  });
  it("open: arrows, Home, End and pages move", () => {
    expect(selectKeyAction(k("ArrowDown"), true, false)).toEqual({
      kind: "move",
      move: "next",
    });
    expect(selectKeyAction(k("ArrowUp"), true, false)).toEqual({
      kind: "move",
      move: "previous",
    });
    expect(selectKeyAction(k("Home"), true, false)).toEqual({
      kind: "move",
      move: "first",
    });
    expect(selectKeyAction(k("End"), true, false)).toEqual({
      kind: "move",
      move: "last",
    });
    expect(selectKeyAction(k("PageDown"), true, false)).toEqual({
      kind: "move",
      move: "pageDown",
    });
    expect(selectKeyAction(k("PageUp"), true, false)).toEqual({
      kind: "move",
      move: "pageUp",
    });
  });
  it("open: Enter, Alt+Up choose; Space chooses unless typing; Tab chooses then moves on", () => {
    expect(selectKeyAction(k("Enter"), true, false)).toEqual({
      kind: "choose",
    });
    expect(
      selectKeyAction(k("ArrowUp", { altKey: true }), true, false),
    ).toEqual({ kind: "choose" });
    expect(selectKeyAction(k(" "), true, false)).toEqual({ kind: "choose" });
    expect(selectKeyAction(k(" "), true, true)).toEqual({
      kind: "type",
      char: " ",
    });
    expect(selectKeyAction(k("Tab"), true, false)).toEqual({
      kind: "choose",
      thenTab: true,
    });
  });
  it("open: Escape closes and a printable key types", () => {
    expect(selectKeyAction(k("Escape"), true, false)).toEqual({
      kind: "close",
    });
    expect(selectKeyAction(k("q"), true, false)).toEqual({
      kind: "type",
      char: "q",
    });
  });
  it("ignores shortcuts with Ctrl or Meta", () => {
    expect(selectKeyAction(k("a", { ctrlKey: true }), false, false)).toBeNull();
    expect(selectKeyAction(k("a", { metaKey: true }), true, false)).toBeNull();
  });
});
