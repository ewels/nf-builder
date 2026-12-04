import { describe, expect, it } from "vitest";
import { readSamplesheetSchema } from "../../src/schema/samplesheet-document";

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
});
