import { describe, expect, it } from "vitest";
import {
  columnMeta,
  readSamplesheetSchema,
} from "../../src/schema/samplesheet-document";
import { accepted, stateFor } from "../edit/helpers";

const SHEET = JSON.stringify(
  {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    title: "Samplesheet",
    type: "array",
    uniqueItems: true,
    items: {
      type: "object",
      required: ["sample", "fastq_1"],
      properties: {
        sample: {
          type: "string",
          pattern: "^\\S+$",
          meta: ["id"],
          errorMessage: "No spaces",
        },
        fastq_1: { type: "string", format: "file-path", exists: true },
        lanes: { type: "integer", default: 1 },
        weird: { type: ["string", "null"] },
      },
    },
  },
  null,
  2,
);

describe("FI-13 samplesheet schema reader", () => {
  it("FI-13 reads items.properties as columns, required from items.required, exists and errorMessage", () => {
    const doc = readSamplesheetSchema(SHEET);
    expect(doc.status).toBe("ok");
    expect(doc.draft).toBe("2020-12");
    const cols = doc.form?.columns ?? [];
    expect(cols.map((c) => c.name)).toEqual([
      "sample",
      "fastq_1",
      "lanes",
      "weird",
    ]);
    expect(cols.map((c) => c.required)).toEqual([true, true, false, false]);
    expect(cols[0]).toMatchObject({
      origin: "sample",
      type: "string",
      pattern: "^\\S+$",
      errorMessage: "No spaces",
      exists: false,
      editable: true,
    });
    expect(cols[1]).toMatchObject({
      format: "file-path",
      exists: true,
      errorMessage: "",
    });
    expect(cols[2]).toMatchObject({ type: "integer", default: 1 });
    expect(cols[3]?.editable).toBe(false);
    expect(doc.items?.kind).toBe("object");
    expect(doc.properties?.members).toHaveLength(4);
    expect(doc.required?.key).toBe("required");
  });

  it("FI-13 a non-array schema is not-array", () => {
    for (const text of [
      '{"type": "object", "properties": {}}',
      '{"type": "array"}',
      '{"type": "array", "items": []}',
      "{}",
    ])
      expect(readSamplesheetSchema(text).status, text).toBe("not-array");
    expect(readSamplesheetSchema("[]").status).toBe("not-object");
    expect(readSamplesheetSchema("{").status).toBe("invalid-json");
  });

  it("FI-13 meta, unique and other keys are kept, unmodelled", () => {
    const doc = readSamplesheetSchema(SHEET);
    const first = doc.columns[0]?.column;
    expect(first).toBeDefined();
    // the form has no field for meta or uniqueItems; the member text still carries them
    expect(JSON.stringify(first)).not.toContain("meta");
    const loc = doc.columns[0] as NonNullable<(typeof doc.columns)[number]>;
    expect(
      doc.text.slice(loc.member.keyRange.start, loc.member.valueRange.end),
    ).toContain('"meta"');
  });

  it("FI-13 a schema with items but no properties has no columns", () => {
    const doc = readSamplesheetSchema(
      '{"type":"array","items":{"type":"object"}}',
    );
    expect(doc.status).toBe("ok");
    expect(doc.form?.columns).toEqual([]);
    expect(doc.properties).toBeNull();
    expect(doc.required).toBeNull();
  });

  it("F-715 step 3 FI-13 ADR-0096: meta reads a string or a list of names; anything else is empty; the writer leaves meta as written", async () => {
    const text = JSON.stringify(
      {
        type: "array",
        items: {
          type: "object",
          properties: {
            a: { type: "string", meta: ["id", "lane"] },
            b: { type: "string", meta: "id" },
            c: { type: "string", meta: 3 },
            d: { type: "string", meta: ["id", 1] },
            e: { type: "string" },
          },
        },
      },
      null,
      2,
    );
    const doc = readSamplesheetSchema(text);
    expect(doc.meta).toEqual({
      a: ["id", "lane"],
      b: ["id"],
      c: [],
      d: [],
      e: [],
    });
    expect(columnMeta(doc.columns[0]?.member.value as never)).toEqual([
      "id",
      "lane",
    ]);
    const path = "assets/schema_input.json";
    const state = await stateFor({
      "main.nf": "workflow {\n}\n",
      [path]: text,
    });
    const form = doc.form as NonNullable<typeof doc.form>;
    const r = accepted(state, {
      kind: "updateSamplesheetSchema",
      path,
      form: {
        columns: form.columns.map((c, i) =>
          i === 0 ? { ...c, description: "The name" } : c,
        ),
      },
    });
    const out = r.files.find((f) => f.path === path)?.text ?? "";
    expect(readSamplesheetSchema(out).meta).toEqual(doc.meta);
    expect(out).toContain('"description": "The name"');
  });
});
