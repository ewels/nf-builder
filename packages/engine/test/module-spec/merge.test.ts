import { describe, expect, it } from "vitest";
import type { GenParam } from "../../src/module-spec/from-script";
import { type MergedParam, mergeParams } from "../../src/module-spec/merge";
import type { SpecParam } from "../../src/module-spec/types";

const gen = (
  name: string | null,
  type: string | null = null,
  components: readonly GenParam[] | null = null,
): GenParam => ({ name, type, components });

const old = (
  i: number,
  name: string | null,
  extra: Partial<SpecParam> = {},
): SpecParam => ({
  name,
  type: null,
  description: null,
  pattern: null,
  pointer: ["input", i],
  components: null,
  ...extra,
});

const view = (m: readonly MergedParam[]) =>
  m.map((p) => [p.name, p.type, p.description]);

describe("F-604 merging with the old meta.yml", () => {
  it("F-604 FI-21: a renamed input keeps its description (positional)", () => {
    const merged = mergeParams(
      [gen("meta", "map"), gen("fastq", "file")],
      [
        old(0, "meta", { type: "map", description: "Sample" }),
        old(1, "reads", {
          type: "file",
          description: "Reads",
          pattern: "*.fq",
        }),
      ],
    );
    expect(view(merged)).toEqual([
      ["meta", "map", "Sample"],
      ["fastq", "file", "Reads"],
    ]);
    expect(merged[1]?.pattern).toBe("*.fq");
    expect(merged[1]?.old?.name).toBe("reads");
  });

  it("F-604 FI-21 upstream-43: removing a middle input doesn't move its description to the next", () => {
    const merged = mergeParams(
      [gen("a", "file"), gen("c", "file")],
      [
        old(0, "a", { description: "A" }),
        old(1, "b", { description: "B" }),
        old(2, "c", { description: "C" }),
      ],
    );
    expect(view(merged)).toEqual([
      ["a", "file", "A"],
      ["c", "file", "C"],
    ]);
  });

  it("F-604 FI-21: an appended input gets no description, and a new one before an old one doesn't steal it", () => {
    const appended = mergeParams(
      [gen("a", "file"), gen("n", null)],
      [old(0, "a", { description: "A" })],
    );
    expect(view(appended)).toEqual([
      ["a", "file", "A"],
      ["n", null, null],
    ]);
    // `a` is still in the code, so the new first input can't take its place by position
    const inserted = mergeParams(
      [gen("n", null), gen("a", "file")],
      [old(0, "a", { description: "A" })],
    );
    expect(view(inserted)).toEqual([
      ["n", null, null],
      ["a", "file", "A"],
    ]);
  });

  it("F-604 FI-21: the code type wins, the old type fills a null", () => {
    const merged = mergeParams(
      [gen("d", "file"), gen("e", null), gen("f", null)],
      [
        old(0, "d", { type: "directory" }),
        old(1, "e", { type: "eval" }),
        old(2, "f", { type: "TODO: Add type" }),
      ],
    );
    expect(merged.map((p) => p.type)).toEqual(["file", "eval", null]);
  });

  it("F-604 FI-21: a tuple matches the old tuple by position and its components merge the same way", () => {
    const merged = mergeParams(
      [gen(null, null, [gen("meta", "map"), gen("fastq", "file")]), gen("x")],
      [
        old(0, null, {
          components: [
            old(0, "meta", { description: "M" }),
            old(1, "reads", { description: "R" }),
          ],
        }),
      ],
    );
    expect(merged[0]?.components?.map((c) => [c.name, c.description])).toEqual([
      ["meta", "M"],
      ["fastq", "R"],
    ]);
    expect(merged[1]?.old).toBeNull();
  });

  it("F-604 FI-21: unnamed entries match by position, and a tuple never takes a plain entry", () => {
    const merged = mergeParams(
      [gen(null, "file"), gen(null, null, [gen("a")])],
      [
        old(0, null, { description: "first" }),
        old(1, "plain", { description: "plain" }),
      ],
    );
    expect(merged[0]?.description).toBe("first");
    expect(merged[1]?.components).not.toBeNull();
    expect(merged[1]?.old).toBeNull();
  });

  it("F-604 FI-21 upstream-44: an unnamed entry carries its paired old name only when that is an identifier", () => {
    const merged = mergeParams(
      [gen(null, "file"), gen(null, "file")],
      [old(0, "reads"), old(1, "*.html")],
    );
    expect(merged.map((p) => p.name)).toEqual(["reads", null]);
  });
});
