import { describe, expect, it } from "vitest";
import { schemaParams } from "../../src/diagnostics/schema";
import { diagnoseFiles } from "./open";

const MAIN =
  "nextflow.enable.types = true\nparams {\n    input: String\n}\nprocess p {\n    exec:\n    println 1\n}\nworkflow {\n}\n";
const codes = (list: readonly { code: string }[]) =>
  list.map((d) => d.code).filter((c) => c.startsWith("undocumented-"));

describe("F-312 documentation diagnostics", () => {
  it("F-312 LA-54: the action travels with the diagnostic, separate from the quick fix", async () => {
    const { diagnoser } = await diagnoseFiles([
      { path: "main.nf", text: MAIN },
    ]);
    const process = diagnoser
      .all()
      .find((d) => d.code === "undocumented-process");
    expect(process?.open).toEqual({
      title: "Describe…",
      path: "main.nf",
      declaration: "p",
      field: { section: "description", row: null, part: null },
    });
    expect(process?.fix).toBeUndefined();
  });

  it("F-312 LA-54: files of a registry module get no documentation suggestions", async () => {
    const files = [
      { path: "main.nf", text: MAIN },
      { path: "modules/x/main.nf", text: MAIN },
    ];
    const plain = await diagnoseFiles(files);
    expect(codes(plain.diagnoser.file("modules/x/main.nf")).length).toBe(3);
    const { diagnoser } = await diagnoseFiles(files, undefined, [
      { path: "modules/x", module: "x" },
    ]);
    expect(codes(diagnoser.file("modules/x/main.nf"))).toEqual([]);
    expect(codes(diagnoser.file("main.nf")).length).toBe(3);
  });

  it("F-312 LA-54 LA-53: a parameter is described by properties, $defs or definitions of the schema", () => {
    const text = JSON.stringify({
      properties: { a: { description: "A" }, b: { description: " " }, c: {} },
      $defs: { g: { properties: { d: { description: "D" } } } },
      definitions: { h: { properties: { e: { description: "E" } } } },
    });
    expect([...(schemaParams(text)?.described ?? [])].sort()).toEqual([
      "a",
      "d",
      "e",
    ]);
    expect(schemaParams("{")).toBeNull();
    expect(schemaParams(null)?.described.size).toBe(0);
  });

  it("F-312 LA-54: a schema description clears the parameter suggestion on the next diagnosis", async () => {
    const before = await diagnoseFiles([{ path: "main.nf", text: MAIN }]);
    expect(codes(before.diagnoser.file("main.nf"))).toContain(
      "undocumented-param",
    );
    const after = await diagnoseFiles([
      { path: "main.nf", text: MAIN },
      {
        path: "nextflow_schema.json",
        text: JSON.stringify({ properties: { input: { description: "In" } } }),
      },
    ]);
    expect(codes(after.diagnoser.file("main.nf"))).not.toContain(
      "undocumented-param",
    );
  });
});
