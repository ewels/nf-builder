import type { SchemaParamRow } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import {
  canNameFile,
  columnTypeOf,
  columnTypesAgree,
  nextflowLiteralOf,
  nextflowTypeOf,
  schemaDefaultOf,
  schemaTypeOf,
  typesAgree,
} from "../../src/schema/types";
import { stateFor } from "../edit/helpers";

const row = (
  type: SchemaParamRow["type"],
  format: SchemaParamRow["format"] = "",
): SchemaParamRow => ({
  origin: null,
  name: "x",
  type,
  default: null,
  description: "",
  helpText: "",
  enum: null,
  pattern: "",
  format,
  required: false,
  hidden: false,
  editable: true,
});

describe("FI-11 type mapping", () => {
  it("FI-11 the type mapping table both ways", () => {
    expect(schemaTypeOf("Boolean")).toEqual({ type: "boolean", format: "" });
    expect(schemaTypeOf("Integer")).toEqual({ type: "integer", format: "" });
    expect(schemaTypeOf("Float?")).toEqual({ type: "number", format: "" });
    expect(schemaTypeOf("String")).toEqual({ type: "string", format: "" });
    expect(schemaTypeOf("Duration")).toEqual({ type: "string", format: "" });
    expect(schemaTypeOf("MemoryUnit")).toEqual({ type: "string", format: "" });
    expect(schemaTypeOf("VersionNumber")).toEqual({
      type: "string",
      format: "",
    });
    expect(schemaTypeOf("Path")).toEqual({
      type: "string",
      format: "file-path",
    });
    expect(schemaTypeOf("List<String>")).toEqual({ type: "array", format: "" });
    expect(schemaTypeOf("Set<Integer>")).toEqual({ type: "array", format: "" });
    expect(schemaTypeOf("Map<String, Integer>")).toEqual({
      type: "object",
      format: "",
    });
    expect(schemaTypeOf("Value<Integer>")).toEqual({
      type: "integer",
      format: "",
    });

    expect(nextflowTypeOf(row("boolean"))).toBe("Boolean");
    expect(nextflowTypeOf(row("integer"))).toBe("Integer");
    expect(nextflowTypeOf(row("number"))).toBe("Float");
    expect(nextflowTypeOf(row("string"))).toBe("String");
    expect(nextflowTypeOf(row("string", "file-path"))).toBe("Path");
    expect(nextflowTypeOf(row("string", "directory-path"))).toBe("Path");
    expect(nextflowTypeOf(row("string", "path"))).toBe("Path");
    expect(nextflowTypeOf(row("string", "file-path-pattern"))).toBe("String");
    expect(nextflowTypeOf(row("array"))).toBeNull();
    expect(nextflowTypeOf(row("object"))).toBeNull();

    expect(typesAgree("Boolean", row("boolean"))).toBe(true);
    expect(typesAgree("Boolean", row("string"))).toBe(false);
    expect(typesAgree("Integer", row("integer"))).toBe(true);
    expect(typesAgree("Integer", row("number"))).toBe(false);
    expect(typesAgree("Float", row("number"))).toBe(true);
    expect(typesAgree("Float", row("integer"))).toBe(true);
    expect(typesAgree("Float", row("string"))).toBe(false);
    expect(typesAgree("String", row("string", "file-path"))).toBe(true);
    expect(typesAgree("String", row("string", "file-path-pattern"))).toBe(true);
    expect(typesAgree("String?", row("integer"))).toBe(false);
    expect(typesAgree("Duration", row("string"))).toBe(true);
    expect(typesAgree("Path", row("string", "directory-path"))).toBe(true);
    expect(typesAgree("Path", row("string"))).toBe(false);
    expect(typesAgree("Path", row("string", "file-path-pattern"))).toBe(false);
    expect(typesAgree("List<String>", row("array"))).toBe(true);
    expect(typesAgree("Bag<String>", row("string"))).toBe(false);
    expect(typesAgree("Map<String, String>", row("object"))).toBe(true);
    expect(typesAgree("Value<Integer>", row("integer"))).toBe(true);
  });

  it("FI-11 record and tuple types are not compared", () => {
    for (const t of [
      "Sample",
      "Tuple<String, Path>",
      "Iterable<String>",
      "List<Sample>",
      "",
    ]) {
      expect(schemaTypeOf(t), t).toBeNull();
      expect(typesAgree(t, row("string")), t).toBe(true);
    }
  });

  it("FI-13 Channel<E> agrees with string + file-path or path; its new entry is file-path", () => {
    for (const t of ["Channel<Sample>", "Channel<Record>", "Channel<Map>"]) {
      expect(schemaTypeOf(t), t).toEqual({
        type: "string",
        format: "file-path",
      });
      expect(typesAgree(t, row("string", "file-path")), t).toBe(true);
      expect(typesAgree(t, row("string", "path")), t).toBe(true);
      expect(typesAgree(t, row("string")), t).toBe(false);
      expect(typesAgree(t, row("integer")), t).toBe(false);
      expect(typesAgree(t, row("string", "directory-path")), t).toBe(false);
    }
  });

  it("FI-13 column type table: Boolean, Integer, Float, String, Path compared; Duration, MemoryUnit, List, records not", () => {
    expect(columnTypeOf("Boolean")).toEqual({ type: "boolean", format: "" });
    expect(columnTypeOf("Integer?")).toEqual({ type: "integer", format: "" });
    expect(columnTypeOf("Float")).toEqual({ type: "number", format: "" });
    expect(columnTypeOf("String")).toEqual({ type: "string", format: "" });
    expect(columnTypeOf("Path?")).toEqual({
      type: "string",
      format: "file-path",
    });
    for (const t of ["Duration", "MemoryUnit", "List<String>", "Sample", ""]) {
      expect(columnTypeOf(t), t).toBeNull();
      expect(columnTypesAgree(t, row("boolean")), t).toBe(true);
    }
    expect(columnTypesAgree("Integer", row("integer"))).toBe(true);
    expect(columnTypesAgree("Integer", row("number"))).toBe(false);
    expect(columnTypesAgree("Float", row("integer"))).toBe(true);
    expect(columnTypesAgree("Float", row("number"))).toBe(true);
    expect(columnTypesAgree("Float", row("string"))).toBe(false);
    expect(columnTypesAgree("Boolean", row("string"))).toBe(false);
    expect(columnTypesAgree("String", row("string", "file-path"))).toBe(true);
    expect(columnTypesAgree("Path", row("string", "file-path"))).toBe(true);
    expect(columnTypesAgree("Path", row("string", "directory-path"))).toBe(
      true,
    );
    expect(columnTypesAgree("Path", row("string"))).toBe(false);
    expect(columnTypesAgree("Path?", row("integer"))).toBe(false);
  });

  it("FI-11 literals convert both ways", async () => {
    const state = await stateFor({
      "main.nf":
        "nextflow.enable.types = true\n\nparams {\n    a: Integer = 2\n    b: Float = -1.5\n    c: String = 'x'\n    d: Boolean = true\n    e: Duration = 1.h\n    f: String = \"hi ${1}\"\n    g: Integer\n}\n\nworkflow {\n}\n",
    });
    const file = state.model.file("main.nf")?.source;
    if (file?.language !== "nextflow" || !file.ast) throw new Error("parse");
    const block = file.ast.body.find((i) => i.kind === "ParamsBlock");
    if (block?.kind !== "ParamsBlock") throw new Error("block");
    const defaults = block.params.map((p) =>
      p.defaultValue ? schemaDefaultOf(p.defaultValue) : null,
    );
    expect(defaults).toEqual([2, -1.5, "x", true, undefined, undefined, null]);
    expect(nextflowLiteralOf(2)).toBe("2");
    expect(nextflowLiteralOf(true)).toBe("true");
    expect(nextflowLiteralOf("it's")).toBe("'it\\'s'");
    expect(nextflowLiteralOf("a\nb\\")).toBe("'a\\nb\\\\'");
    expect(nextflowLiteralOf("x")).toBe("'x'");
  });
});

describe("F-721 types", () => {
  it("F-721 FI-13: canNameFile", () => {
    for (const t of [
      "",
      "String",
      "String?",
      "Path",
      "Value<Path>",
      "Channel<Sample>",
      "Channel<Path>?",
      "List<Sample>",
      "Set<Record>",
      "Bag<Sample>",
    ])
      expect(canNameFile(t), t).toBe(true);
    for (const t of [
      "Boolean",
      "Integer",
      "Float",
      "Duration",
      "MemoryUnit",
      "List",
      "List<String>",
      "Set<Path?>",
      "Map<String, Path>",
      "Sample",
    ])
      expect(canNameFile(t), t).toBe(false);
  });
});
