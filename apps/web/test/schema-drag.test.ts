import type { SchemaForm } from "@nf-builder/engine";
import { describe, expect, it } from "vitest";
import {
  insertionIndex,
  moveGroup,
  moveParam,
} from "../src/schema/schema-drag";
import { newRow } from "../src/schema/schema-ops";

const r = (name: string) => ({ ...newRow(name), origin: name });
const form: SchemaForm = {
  groups: [
    {
      origin: "g",
      key: "g",
      title: "G",
      description: "",
      params: [r("a"), r("b"), r("c")],
    },
    { origin: "h", key: "h", title: "H", description: "", params: [r("d")] },
    { origin: "i", key: "i", title: "I", description: "", params: [] },
  ],
  ungrouped: [r("u")],
};
const names = (f: SchemaForm, key: string | null) =>
  (key === null
    ? f.ungrouped
    : (f.groups.find((g) => g.key === key)?.params ?? [])
  ).map((p) => p.name);

describe("F-602 FI-10 schema drag", () => {
  it("moveParam reorders within a group: the index is where the row ends up", () => {
    expect(
      names(
        moveParam(form, { group: "g", index: 0 }, { group: "g", index: 2 }),
        "g",
      ),
    ).toEqual(["b", "c", "a"]);
    expect(
      names(
        moveParam(form, { group: "g", index: 2 }, { group: "g", index: 0 }),
        "g",
      ),
    ).toEqual(["c", "a", "b"]);
    expect(
      moveParam(form, { group: "g", index: 1 }, { group: "g", index: 1 }),
    ).toBe(form);
  });

  it("moveParam regroups, into an empty group and into the ungrouped rows", () => {
    const into = moveParam(
      form,
      { group: "g", index: 1 },
      { group: "h", index: 0 },
    );
    expect(names(into, "g")).toEqual(["a", "c"]);
    expect(names(into, "h")).toEqual(["b", "d"]);
    expect(
      names(
        moveParam(form, { group: "h", index: 0 }, { group: "i", index: 0 }),
        "i",
      ),
    ).toEqual(["d"]);
    const out = moveParam(
      form,
      { group: "g", index: 0 },
      { group: null, index: 1 },
    );
    expect(names(out, null)).toEqual(["u", "a"]);
    expect(
      names(
        moveParam(form, { group: null, index: 0 }, { group: "g", index: 3 }),
        "g",
      ),
    ).toEqual(["a", "b", "c", "u"]);
  });

  it("moveParam leaves the form alone for a source that isn't there", () => {
    expect(
      moveParam(form, { group: "g", index: 9 }, { group: "h", index: 0 }),
    ).toBe(form);
    expect(
      moveParam(form, { group: "zz", index: 0 }, { group: "h", index: 0 }),
    ).toBe(form);
  });

  it("moveGroup reorders groups, and a no-op returns the same form", () => {
    expect(moveGroup(form, 0, 2).groups.map((g) => g.key)).toEqual([
      "h",
      "i",
      "g",
    ]);
    expect(moveGroup(form, 2, 0).groups.map((g) => g.key)).toEqual([
      "i",
      "g",
      "h",
    ]);
    expect(moveGroup(form, 1, 1)).toBe(form);
    expect(moveGroup(form, 0, 5)).toBe(form);
  });

  it("insertionIndex turns 'drop before row i' into where the row ends up", () => {
    // from the same list, above the target: the removal shifts the target up
    expect(insertionIndex(0, 2)).toBe(1);
    expect(insertionIndex(3, 1)).toBe(1);
    expect(insertionIndex(null, 2)).toBe(2);
    expect(insertionIndex(2, 2)).toBe(2);
  });
});
