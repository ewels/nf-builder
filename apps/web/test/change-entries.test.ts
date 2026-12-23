import type { ChangeList } from "@nf-builder/sources";
import { describe, expect, it } from "vitest";
import {
  changeEntries,
  GROUPS,
  pickChange,
} from "../src/github/change-entries";

const list: ChangeList = {
  added: ["b.md", "a.md"],
  modified: ["main.nf"],
  deleted: ["old.txt"],
  managed: [{ path: ".nf-builder/layout.json", change: "modified" }],
};

describe("F-411 change entries", () => {
  it("F-411 UX-63: changeEntries lists added, modified, deleted in order and never the layout sidecar", () => {
    expect(GROUPS.map((g) => g.label)).toEqual([
      "Added",
      "Modified",
      "Deleted",
    ]);
    expect(changeEntries(list)).toEqual([
      { path: "b.md", change: "added" },
      { path: "a.md", change: "added" },
      { path: "main.nf", change: "modified" },
      { path: "old.txt", change: "deleted" },
    ]);
    expect(
      changeEntries({
        added: [],
        modified: [],
        deleted: [],
        managed: [{ path: "x", change: "added" }],
      }),
    ).toEqual([]);
  });

  it("F-411 UX-63: pickChange keeps the wanted path with its current kind, falls back to the first change when it is no longer changed, and is null with none", () => {
    expect(pickChange(list, "old.txt")).toEqual({
      path: "old.txt",
      change: "deleted",
    });
    expect(
      pickChange({ ...list, deleted: [], modified: ["old.txt"] }, "old.txt"),
    ).toEqual({ path: "old.txt", change: "modified" });
    expect(pickChange(list, "gone.txt")).toEqual({
      path: "b.md",
      change: "added",
    });
    expect(pickChange(list, null)).toEqual({ path: "b.md", change: "added" });
    expect(
      pickChange(
        {
          added: [],
          modified: [],
          deleted: [],
          managed: [{ path: "x", change: "added" }],
        },
        "x",
      ),
    ).toBeNull();
    expect(pickChange(null, "main.nf")).toBeNull();
  });
});
