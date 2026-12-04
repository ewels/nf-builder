import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readSchema } from "../../src/schema/document";
import { readSamplesheetSchema } from "../../src/schema/samplesheet-document";
import {
  validateSamplesheetSchema,
  validateSchema,
} from "../../src/schema/validate";
import { diagnoseFiles } from "../diagnostics/open";

const TEMPLATES = join(__dirname, "../../../lang-2610/templates");
const check = (text: string) => validateSchema(readSchema(text));
const GOOD = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  type: "object",
  $defs: { g: { type: "object", properties: { a: { type: "string" } } } },
  allOf: [{ $ref: "#/$defs/g" }],
};

describe("F-602 validate", () => {
  it("FI-12 every template schema validates clean against 2020-12", () => {
    const found: string[] = [];
    for (const id of readdirSync(TEMPLATES)) {
      let text: string;
      try {
        text = readFileSync(
          join(TEMPLATES, id, "nextflow_schema.json"),
          "utf8",
        );
      } catch {
        continue;
      }
      found.push(id);
      expect(check(text), id).toEqual([]);
    }
    expect(found.length).toBeGreaterThanOrEqual(3);
  });

  it("FI-12 a clean schema has no diagnostics", () => {
    expect(check(JSON.stringify(GOOD, null, 2))).toEqual([]);
  });

  it("FI-12 `type: 'text'` is a schema-invalid error at its value's range", () => {
    const text = JSON.stringify(
      { ...GOOD, properties: { a: { type: "text" } } },
      null,
      2,
    );
    const found = check(text).filter((d) => d.code === "schema-invalid");
    expect(found.length).toBeGreaterThan(0);
    const d = found[0];
    expect(d?.severity).toBe("error");
    expect(text.slice(d?.range.start, d?.range.end)).toBe('"text"');
  });

  it("FI-12 invalid JSON is a schema-json error at the offset", () => {
    const found = check('{"a": 1,}');
    expect(found.map((d) => d.code)).toEqual(["schema-json"]);
    expect(found[0]?.range.start).toBe(8);
    expect(check("[]")[0]?.code).toBe("schema-json");
  });

  it("FI-12 a draft-07 $schema warns schema-draft", () => {
    const text = JSON.stringify({
      ...GOOD,
      $schema: "http://json-schema.org/draft-07/schema#",
    });
    const found = check(text);
    expect(found.map((d) => d.code)).toEqual(["schema-draft"]);
    expect(found[0]?.severity).toBe("warning");
  });

  it("FI-12 a $defs group missing from allOf warns, and its fix adds the ref", () => {
    const text = JSON.stringify(
      {
        ...GOOD,
        $defs: { ...GOOD.$defs, h: { type: "object", properties: {} } },
      },
      null,
      2,
    );
    const found = check(text).filter((d) => d.code === "schema-group-unused");
    expect(found).toHaveLength(1);
    const fix = found[0]?.fix;
    expect(fix?.title).toBe("Add `h` to allOf");
    let out = text;
    for (const e of [...(fix?.edits ?? [])].sort((a, b) => b.start - a.start))
      out = out.slice(0, e.start) + e.text + out.slice(e.end);
    expect(JSON.parse(out).allOf).toEqual([
      { $ref: "#/$defs/g" },
      { $ref: "#/$defs/h" },
    ]);
    expect(check(out)).toEqual([]);
  });

  it("FI-12 a default not of its type, enum or pattern warns schema-default", () => {
    const props = {
      i: { type: "integer", default: 1.5 },
      s: { type: "string", default: 3 },
      e: { type: "string", enum: ["a"], default: "b" },
      p: { type: "string", pattern: "^x+$", default: "y" },
      bad: { type: "string", pattern: "(", default: "y" },
      ok: { type: "number", default: 1.5 },
    };
    const found = check(
      JSON.stringify(
        { ...GOOD, $defs: { g: { type: "object", properties: props } } },
        null,
        2,
      ),
    ).filter((d) => d.code === "schema-default");
    expect(found.map((d) => d.message.match(/`(\w+)`/)?.[1])).toEqual([
      "i",
      "s",
      "e",
      "p",
    ]);
  });

  it("FI-12 a param defined twice warns schema-duplicate", () => {
    const text = JSON.stringify({
      ...GOOD,
      properties: { a: { type: "string" } },
    });
    expect(check(text).map((d) => d.code)).toEqual(["schema-duplicate"]);
  });
});

describe("F-602 diagnose wiring", () => {
  it("FI-12 the diagnoser reports the schema file's problems on nextflow_schema.json", async () => {
    const { diagnoser } = await diagnoseFiles([
      { path: "main.nf", text: "workflow {\n}\n" },
      { path: "nextflow_schema.json", text: '{"type": "text"}' },
    ]);
    const codes = diagnoser.file("nextflow_schema.json").map((d) => d.code);
    expect(codes).toContain("schema-invalid");
    expect(diagnoser.file("main.nf").map((d) => d.code)).not.toContain(
      "schema-invalid",
    );
  });
});

describe("F-603 validate a samplesheet schema", () => {
  const sheet = (text: string) =>
    validateSamplesheetSchema(readSamplesheetSchema(text), "assets/s.json");

  it("FI-12 FI-13 the template's assets/schema_input.json validates clean", () => {
    const text = readFileSync(
      join(TEMPLATES, "samplesheet-multiqc/assets/schema_input.json"),
      "utf8",
    );
    expect(sheet(text)).toEqual([]);
  });

  it("FI-13 a referenced non-array schema warns samplesheet-not-array", () => {
    const text = '{\n  "type": "object"\n}\n';
    const found = sheet(text);
    expect(found.map((d) => [d.code, d.severity])).toEqual([
      ["samplesheet-not-array", "warning"],
    ]);
    expect(text.slice(found[0]?.range.start, found[0]?.range.end)).toBe(
      '"object"',
    );
    expect(sheet("{").map((d) => d.code)).toEqual(["schema-json"]);
  });

  it("FI-13 a column default not of its type warns schema-default; a duplicate column warns schema-duplicate", () => {
    const text = `{
  "type": "array",
  "items": {
    "type": "object",
    "properties": {
      "n": { "type": "integer", "default": "x" },
      "n": { "type": "string" }
    }
  }
}`;
    expect(
      sheet(text)
        .map((d) => d.code)
        .sort(),
    ).toEqual(["schema-default", "schema-duplicate"]);
  });
});
