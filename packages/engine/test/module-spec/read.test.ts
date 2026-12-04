import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readModuleSpec } from "../../src/module-spec/read.ts";

const ORACLE = new URL("../../../../tools/oracle/cases/", import.meta.url);
const oracle = (path: string): string =>
  readFileSync(new URL(path, ORACLE), "utf8");

const parsed = (text: string) => {
  const result = readModuleSpec(text);
  if ("problem" in result) throw new Error(result.problem.message);
  return result;
};

describe("F-604 reading meta.yml", () => {
  it("F-604 FI-20: reads name, description, keywords, authors, maintainers, tools, inputs and outputs of a v1 meta.yml with pointers", () => {
    const spec = parsed(
      oracle("f604-start/modules/local/legacy_count/meta.yml"),
    );
    expect(spec.name).toBe("local/legacy_count");
    expect(spec.kind).toBe("Process");
    expect(spec.description).toBe("Count the lines of a sample's reads");
    expect(spec.keywords).toEqual(["count", "lines"]);
    expect(spec.authors).toEqual(["@nf-builder"]);
    expect(spec.maintainers).toEqual([]);
    expect(spec.tools).toEqual([
      {
        name: "wc",
        pointer: ["tools", 0, "wc"],
        fields: {
          description: "Print newline, word and byte counts for each file.",
          homepage: "https://www.gnu.org/software/coreutils/",
          licence: ["GPL-3.0-or-later"],
        },
      },
    ]);
    expect(spec.inputs).toHaveLength(1);
    const tuple = spec.inputs[0];
    expect(tuple).toMatchObject({
      name: null,
      type: null,
      pointer: ["input", 0],
    });
    expect(tuple?.components).toEqual([
      {
        name: "meta",
        type: "map",
        description:
          "Groovy Map containing sample information, e.g. [ id:'test' ]",
        pattern: null,
        pointer: ["input", 0, 0],
        components: null,
      },
      {
        name: "reads",
        type: "file",
        description: "Reads to count",
        pattern: "*.txt",
        pointer: ["input", 0, 1],
        components: null,
      },
    ]);
    expect(spec.outputs.map((o) => [o.name, o.pointer])).toEqual([
      [null, ["output", 0]],
      ["versions", ["output", 1]],
    ]);
    expect(spec.outputs[1]).toMatchObject({
      type: "file",
      description: "Tool versions",
      pattern: "versions.txt",
    });
    expect(spec.topics).toEqual([]);
  });

  it("F-604 FI-20: reads nf-core-format inputs and map-form outputs as module spec's fromYaml does", () => {
    const spec = parsed(
      oracle("f506-local-copy/modules/local/fastqc/meta.yml"),
    );
    // an nf-core input entry is a single-key map: its key is the name
    expect(spec.inputs[0]?.components?.map((c) => [c.name, c.type])).toEqual([
      ["meta", "map"],
      ["reads", "file"],
    ]);
    expect(spec.inputs[0]?.components?.[1]).toMatchObject({
      pattern: null,
      pointer: ["input", 0, 1],
    });
    // map-form outputs: the emit keys (html, zip, versions_fastqc) are dropped, the tuples stay in order
    expect(spec.outputs).toHaveLength(3);
    expect(spec.outputs.map((o) => o.name)).toEqual([null, null, null]);
    expect(spec.outputs[0]?.pointer).toEqual(["output", "html", 0]);
    expect(spec.outputs[0]?.components?.[1]).toMatchObject({
      name: "*.html",
      type: "file",
      pattern: "*_{fastqc.html}",
    });
    expect(spec.outputs[2]?.components?.map((c) => c.type)).toEqual([
      "string",
      "string",
      "eval",
    ]);
    expect(spec.topics).toHaveLength(1);
    expect(spec.topics[0]?.pointer).toEqual(["topics", "versions", 0]);
    expect(spec.maintainers).toContain("@ewels");
  });

  it("F-604 ADR-0059: invalid YAML gives a problem with a range, never throws", () => {
    const text = "name: x\ninput: [\n  - a\n";
    const result = readModuleSpec(text);
    expect("problem" in result).toBe(true);
    if (!("problem" in result)) return;
    expect(result.problem.message.length).toBeGreaterThan(0);
    expect(result.problem.range.line).toBeGreaterThanOrEqual(1);
    expect(result.problem.range.start).toBeLessThanOrEqual(text.length);
    expect(result.problem.range.end).toBeGreaterThanOrEqual(
      result.problem.range.start,
    );
    const scalar = readModuleSpec("just text\n");
    expect("problem" in scalar && scalar.problem.message).toContain("map");
    for (const odd of ["", "---\n", "input: 3\noutput: x\ntools: 5\n"]) {
      expect(() => readModuleSpec(odd)).not.toThrow();
    }
    const empty = parsed("");
    expect(empty.inputs).toEqual([]);
    expect(empty.name).toBeNull();
  });
});
