import type { Diagnostic } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import {
  schemaStatus,
  schemaSummary,
  schemaSwitch,
} from "../../src/schema/summary";
import { samplesheetView, schemaView } from "../../src/schema/view";

const PARAMS = JSON.stringify({
  $schema: "https://json-schema.org/draft/2020-12/schema",
  type: "object",
  $defs: {
    a: {
      type: "object",
      required: ["input"],
      properties: {
        input: { type: "string" },
        outdir: { type: "string" },
      },
    },
    b: { type: "object", properties: { flag: { type: "boolean" } } },
  },
  allOf: [{ $ref: "#/$defs/a" }, { $ref: "#/$defs/b" }],
  properties: { loose: { type: "string" } },
  required: ["loose"],
});
const SHEET = JSON.stringify({
  type: "array",
  items: {
    type: "object",
    required: ["sample"],
    properties: {
      sample: { type: "string", meta: ["id"] },
      fastq: { type: "string" },
    },
  },
});
const diag = (severity: Diagnostic["severity"]): Diagnostic => ({
  path: "nextflow_schema.json",
  range: { start: 0, end: 1, line: 1, column: 1, endLine: 1, endColumn: 2 },
  severity,
  message: "m",
  code: "c",
});
const params = (
  text: string | null,
  extra: Partial<Parameters<typeof schemaView>[0]> = {},
) =>
  schemaView({
    text,
    offers: [],
    diagnostics: [],
    samplesheets: {},
    usedBy: ["main.nf"],
    ...extra,
  });

describe("F-715 schema summary", () => {
  it("F-715 step 4 FI-10: schemaSummary counts groups, parameters and required ones, ungrouped included", () => {
    expect(schemaSummary(params(PARAMS))).toEqual({
      kind: "params",
      title: "Pipeline parameter schema",
      groups: 2,
      entries: 4,
      required: 2,
      usedBy: ["main.nf"],
    });
    expect(schemaSummary(params("{"))).toBeNull();
  });

  it("F-715 step 4 FI-13: a samplesheet schema's summary counts columns and required ones", () => {
    const view = samplesheetView({
      text: SHEET,
      link: null,
      offers: [],
      diagnostics: [],
      usedBy: ["nextflow_schema.json"],
    });
    expect(schemaSummary(view)).toEqual({
      kind: "rows",
      title: "Samplesheet schema",
      groups: 0,
      entries: 2,
      required: 1,
      usedBy: ["nextflow_schema.json"],
    });
    expect(view.meta).toEqual({ sample: ["id"], fastq: [] });
    expect(
      schemaSummary(
        samplesheetView({
          text: "{",
          link: null,
          offers: [],
          diagnostics: [],
          usedBy: [],
        }),
      ),
    ).toBeNull();
  });

  it('F-715 step 1 FI-12: schemaStatus reads Valid 2020-12 with no errors, Draft-07 as a warning, "N errors" as danger, and the status words for invalid JSON, not an object, not an array', () => {
    expect(schemaStatus(params(PARAMS))).toEqual({
      tone: "success",
      text: "Valid 2020-12",
    });
    expect(schemaStatus(params(PARAMS.replace("2020-12", "draft-07")))).toEqual(
      { tone: "warning", text: "Draft-07" },
    );
    expect(
      schemaStatus(params(PARAMS, { diagnostics: [diag("error")] })),
    ).toEqual({ tone: "danger", text: "1 error" });
    expect(
      schemaStatus(
        params(PARAMS, {
          diagnostics: [diag("error"), diag("error"), diag("warning")],
        }),
      ),
    ).toEqual({ tone: "danger", text: "2 errors" });
    expect(schemaStatus(params("{")).text).toBe("Invalid JSON");
    expect(schemaStatus(params("[]")).text).toBe("Not an object");
    expect(schemaStatus(params(null)).text).toBe("No schema file");
    const rows = (text: string) =>
      samplesheetView({
        text,
        link: null,
        offers: [],
        diagnostics: [],
        usedBy: [],
      });
    expect(schemaStatus(rows('{"type":"object"}')).text).toBe("Not an array");
    expect(schemaStatus(rows("{")).text).toBe("Invalid JSON");
    expect(schemaStatus(rows("[]")).text).toBe("Not an object");
  });

  it("F-715 step 1 FI-13: schemaSwitch gives the first linked samplesheet from params mode, nextflow_schema.json from a linked sheet, null otherwise", () => {
    const linked = params(PARAMS, {
      samplesheets: { flag: "b.json", input: "a.json" },
    });
    expect(schemaSwitch(linked, "nextflow_schema.json")).toEqual({
      params: "nextflow_schema.json",
      rows: "a.json",
    });
    expect(schemaSwitch(params(PARAMS), "nextflow_schema.json")).toEqual({
      params: "nextflow_schema.json",
      rows: null,
    });
    const sheet = (link: boolean) =>
      samplesheetView({
        text: SHEET,
        link: link ? { param: "input", record: null, recordPath: null } : null,
        offers: [],
        diagnostics: [],
        usedBy: [],
      });
    expect(schemaSwitch(sheet(true), "a.json")).toEqual({
      params: "nextflow_schema.json",
      rows: "a.json",
    });
    expect(schemaSwitch(sheet(false), "a.json")).toEqual({
      params: null,
      rows: "a.json",
    });
  });

  it("F-715 step 1 FI-12: an unknown $schema reads as the Other draft warning, and a schema with no $schema reads Valid 2020-12", () => {
    const other = PARAMS.replace(
      "https://json-schema.org/draft/2020-12/schema",
      "https://example.com/my-schema",
    );
    expect(schemaStatus(params(other))).toEqual({
      tone: "warning",
      text: "Other draft",
    });
    const none = JSON.stringify({ type: "object", properties: {} });
    expect(schemaStatus(params(none))).toEqual({
      tone: "success",
      text: "Valid 2020-12",
    });
  });
});
