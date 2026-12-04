import { describe, expect, it } from "vitest";
import { formOf, readSchema } from "../../src/schema/document";

const SCHEMA = JSON.stringify(
  {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    title: "Params",
    type: "object",
    $defs: {
      input: {
        title: "Input",
        description: "Where the data is",
        type: "object",
        required: ["samplesheet"],
        properties: {
          samplesheet: {
            type: "string",
            format: "file-path",
            pattern: "^\\S+\\.csv$",
            description: "The sheet",
            help_text: "A CSV",
            fa_icon: "fas fa-file",
            exists: true,
          },
          mode: {
            type: "string",
            enum: ["a", "b"],
            default: "a",
            hidden: true,
          },
        },
      },
      other: {
        title: "Other",
        type: "object",
        properties: { n: { type: "integer", default: 3 } },
      },
    },
    allOf: [{ $ref: "#/$defs/other" }, { $ref: "#/$defs/input" }],
    properties: { top: { type: "boolean", default: false } },
    required: ["top"],
  },
  null,
  2,
);

describe("F-602 schema document", () => {
  it("FI-10 reads groups, ungrouped properties and every FI-10 field", () => {
    const doc = readSchema(SCHEMA);
    expect(doc.status).toBe("ok");
    expect(doc.draft).toBe("2020-12");
    expect(doc.defsKey).toBe("$defs");
    const form = formOf(doc);
    expect(form.groups.map((g) => g.key)).toEqual(["other", "input"]);
    const input = form.groups[1];
    expect(input).toMatchObject({
      origin: "input",
      title: "Input",
      description: "Where the data is",
    });
    expect(input?.params[0]).toEqual({
      origin: "samplesheet",
      name: "samplesheet",
      type: "string",
      default: null,
      description: "The sheet",
      helpText: "A CSV",
      enum: null,
      pattern: "^\\S+\\.csv$",
      format: "file-path",
      required: true,
      hidden: false,
      editable: true,
    });
    expect(input?.params[1]).toMatchObject({
      enum: ["a", "b"],
      default: "a",
      hidden: true,
      required: false,
    });
    expect(form.ungrouped).toHaveLength(1);
    expect(form.ungrouped[0]).toMatchObject({
      name: "top",
      default: false,
      required: true,
    });
  });

  it("required comes from the group's array", () => {
    const form = formOf(readSchema(SCHEMA));
    expect(form.groups[1]?.params.map((p) => p.required)).toEqual([
      true,
      false,
    ]);
    expect(form.groups[0]?.params.map((p) => p.required)).toEqual([false]);
  });

  it("definitions (draft-07) reads as groups", () => {
    const doc = readSchema(
      JSON.stringify({
        $schema: "http://json-schema.org/draft-07/schema",
        definitions: {
          g: { title: "G", properties: { a: { type: "string" } } },
        },
        allOf: [{ $ref: "#/definitions/g" }],
      }),
    );
    expect(doc.draft).toBe("draft-07");
    expect(doc.defsKey).toBe("definitions");
    expect(formOf(doc).groups[0]?.params[0]?.name).toBe("a");
  });

  it("a group missing from allOf is still a group, after the referenced ones", () => {
    const doc = readSchema(
      JSON.stringify({
        $defs: { z: { properties: {} }, a: { properties: {} } },
        allOf: [{ $ref: "#/$defs/a" }],
      }),
    );
    expect(formOf(doc).groups.map((g) => g.key)).toEqual(["a", "z"]);
  });

  it("a type list or $ref entry is not editable", () => {
    const doc = readSchema(
      JSON.stringify({
        properties: {
          a: { type: ["string", "null"] },
          b: { $ref: "#/$defs/x" },
          c: { type: "string", default: { x: 1 } },
          d: { type: "string", format: "email" },
          e: { type: "string" },
        },
      }),
    );
    expect(formOf(doc).ungrouped.map((p) => p.editable)).toEqual([
      false,
      false,
      false,
      false,
      true,
    ]);
  });

  it("invalid JSON and non-objects have no form", () => {
    expect(readSchema("{").status).toBe("invalid-json");
    expect(readSchema("[]").status).toBe("not-object");
    expect(formOf(readSchema("{"))).toEqual({ groups: [], ungrouped: [] });
  });
});
