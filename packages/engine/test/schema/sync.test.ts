import type { Diagnostic, TextEdit } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { diagnoseFiles } from "../diagnostics/open";

const MAIN = `nextflow.enable.types = true

params {
    greeting: String = 'Hello'
    times: Integer = 2
}

workflow {
}
`;
const schema = (props: Record<string, unknown>) =>
  JSON.stringify(
    {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      $defs: { g: { type: "object", properties: props } },
      allOf: [{ $ref: "#/$defs/g" }],
    },
    null,
    2,
  );
const SCHEMA = schema({
  greeting: { type: "string", default: "Hello" },
  times: { type: "integer", default: 2 },
});

const apply = (text: string, edits: readonly TextEdit[]) => {
  let out = text;
  for (const e of [...edits].sort((a, b) => b.start - a.start))
    out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return out;
};
const sync = (list: readonly Diagnostic[]) =>
  list.filter(
    (d) => d.code.startsWith("schema-") && d.code !== "schema-invalid",
  );

describe("F-602 sync", () => {
  it("F-602 step 1: a param added to the params block is an offer and a schema-missing-param warning whose fix adds it to the schema", async () => {
    const main = MAIN.replace(
      "    times: Integer = 2\n",
      "    times: Integer = 2\n    extra: String = 'x'\n",
    );
    const { diagnoser } = await diagnoseFiles([
      { path: "main.nf", text: main },
      { path: "nextflow_schema.json", text: SCHEMA },
    ]);
    const found = sync(diagnoser.file("main.nf"));
    expect(found.map((d) => d.code)).toEqual(["schema-missing-param"]);
    const d = found[0] as Diagnostic;
    expect(d.severity).toBe("warning");
    expect(main.slice(d.range.start, d.range.end)).toBe("extra");
    expect(d.fix?.title).toBe("Add `extra` to nextflow_schema.json");
    expect(d.fix?.path).toBe("nextflow_schema.json");
    const next = JSON.parse(apply(SCHEMA, d.fix?.edits ?? []));
    expect(next.$defs.g.properties.extra).toEqual({
      type: "string",
      default: "x",
    });
  });

  it("F-720 step 2 FI-11 ADR-0132: a param with no default and no optional type, other than a Boolean, is required in its offer and in the schema-missing-param fix", async () => {
    const main = MAIN.replace(
      "    times: Integer = 2\n",
      "    times: Integer = 2\n    input: Path\n    flag: Boolean\n    label: String?\n    extra: String = 'x'\n",
    );
    const { diagnoser } = await diagnoseFiles([
      { path: "main.nf", text: main },
      { path: "nextflow_schema.json", text: SCHEMA },
    ]);
    const required = Object.fromEntries(
      sync(diagnoser.file("main.nf")).map((d) => {
        const name = main.slice(d.range.start, d.range.end);
        const next = JSON.parse(apply(SCHEMA, d.fix?.edits ?? []));
        return [name, next.$defs.g.required ?? []];
      }),
    );
    expect(required).toEqual({
      input: ["input"],
      // Nextflow 26.10 starts without a Boolean: it is false
      flag: [],
      label: [],
      extra: [],
    });
  });

  it("F-602 step 2: a type changed in the schema gives schema-param-type on the params block with a fix that changes the type", async () => {
    const changed = schema({
      greeting: { type: "string", default: "Hello" },
      times: { type: "number", default: 2 },
    });
    const { diagnoser } = await diagnoseFiles([
      { path: "main.nf", text: MAIN.replace("times: Integer", "times: Float") },
      { path: "nextflow_schema.json", text: changed },
    ]);
    expect(sync(diagnoser.file("main.nf"))).toEqual([]);
    const both = await diagnoseFiles([
      { path: "main.nf", text: MAIN },
      { path: "nextflow_schema.json", text: changed },
    ]);
    const found = sync(both.diagnoser.file("main.nf"));
    expect(found.map((d) => d.code)).toEqual(["schema-param-type"]);
    const d = found[0] as Diagnostic;
    expect(MAIN.slice(d.range.start, d.range.end)).toBe("Integer");
    expect(d.fix?.title).toBe("Change `times` to Float");
    expect(apply(MAIN, d.fix?.edits ?? [])).toBe(
      MAIN.replace("times: Integer", "times: Float"),
    );
  });

  it("FI-11 a type with a default that doesn't fit has no fix", async () => {
    const changed = schema({
      greeting: { type: "integer" },
      times: { type: "integer", default: 2 },
    });
    const { diagnoser } = await diagnoseFiles([
      { path: "main.nf", text: MAIN },
      { path: "nextflow_schema.json", text: changed },
    ]);
    const d = sync(diagnoser.file("main.nf"))[0] as Diagnostic;
    expect(d.code).toBe("schema-param-type");
    expect(d.fix).toBeUndefined();
  });

  it("FI-11 a different literal default gives schema-param-default with a fix", async () => {
    const changed = schema({
      greeting: { type: "string", default: "it's" },
      times: { type: "integer", default: 2 },
    });
    const { diagnoser } = await diagnoseFiles([
      { path: "main.nf", text: MAIN },
      { path: "nextflow_schema.json", text: changed },
    ]);
    const found = sync(diagnoser.file("main.nf"));
    expect(found.map((d) => d.code)).toEqual(["schema-param-default"]);
    expect(found[0]?.fix?.title).toBe("Set `greeting`'s default to 'it\\'s'");
    expect(apply(MAIN, found[0]?.fix?.edits ?? [])).toBe(
      MAIN.replace("'Hello'", "'it\\'s'"),
    );
  });

  it("FI-11 a schema entry with no param gives schema-extra-param with a fix that adds it to the params block", async () => {
    const more = schema({
      greeting: { type: "string", default: "Hello" },
      times: { type: "integer", default: 2 },
      extra: { type: "boolean", default: true },
      list: { type: "array" },
    });
    const { diagnoser } = await diagnoseFiles([
      { path: "main.nf", text: MAIN },
      { path: "nextflow_schema.json", text: more },
    ]);
    const found = sync(diagnoser.file("nextflow_schema.json"));
    expect(found.map((d) => d.code)).toEqual([
      "schema-extra-param",
      "schema-extra-param",
    ]);
    expect(more.slice(found[0]?.range.start, found[0]?.range.end)).toBe(
      '"extra"',
    );
    expect(found[0]?.fix?.path).toBe("main.nf");
    expect(apply(MAIN, found[0]?.fix?.edits ?? [])).toBe(
      MAIN.replace(
        "    times: Integer = 2\n",
        "    times: Integer = 2\n    extra: Boolean = true\n",
      ),
    );
    expect(found[1]?.fix).toBeUndefined();
  });

  it("no sync diagnostics without a typed params block, or without a schema", async () => {
    const none = await diagnoseFiles([{ path: "main.nf", text: MAIN }]);
    expect(sync(none.diagnoser.file("main.nf"))).toEqual([]);
    const legacy = await diagnoseFiles([
      { path: "main.nf", text: "params.x = 1\nworkflow {\n}\n" },
      { path: "nextflow_schema.json", text: SCHEMA },
    ]);
    expect(sync(legacy.diagnoser.all())).toEqual([]);
    const bad = await diagnoseFiles([
      { path: "main.nf", text: MAIN },
      { path: "nextflow_schema.json", text: "{" },
    ]);
    expect(sync(bad.diagnoser.file("main.nf"))).toEqual([]);
  });

  it("FI-11 undocumented-param is left to schema-missing-param for a param the schema lacks", async () => {
    const { diagnoser } = await diagnoseFiles([
      { path: "main.nf", text: MAIN },
      {
        path: "nextflow_schema.json",
        text: schema({ greeting: { type: "string", default: "Hello" } }),
      },
    ]);
    const codes = diagnoser.file("main.nf").map((d) => `${d.code}`);
    expect(codes).toContain("schema-missing-param");
    expect(
      diagnoser.file("main.nf").filter((d) => d.code === "undocumented-param")
        .length,
    ).toBe(1);
  });

  it("FI-13 a Channel<E> param agrees with a file-path entry; against a plain string it warns with no fix", async () => {
    const main = MAIN.replace(
      "    times: Integer = 2\n",
      "    times: Integer = 2\n    input: Channel<Record>\n",
    );
    const ok = await diagnoseFiles([
      { path: "main.nf", text: main },
      {
        path: "nextflow_schema.json",
        text: schema({
          greeting: { type: "string", default: "Hello" },
          times: { type: "integer", default: 2 },
          input: { type: "string", format: "file-path" },
        }),
      },
    ]);
    expect(sync(ok.diagnoser.file("main.nf"))).toEqual([]);
    const bad = await diagnoseFiles([
      { path: "main.nf", text: main },
      {
        path: "nextflow_schema.json",
        text: schema({
          greeting: { type: "string", default: "Hello" },
          times: { type: "integer", default: 2 },
          input: { type: "string" },
        }),
      },
    ]);
    const found = sync(bad.diagnoser.file("main.nf"));
    expect(found.map((d) => d.code)).toEqual(["schema-param-type"]);
    expect(found[0]?.fix).toBeUndefined();
  });
});
