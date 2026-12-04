import type { SchemaParamRow } from "@nf-builder/engine";
import { describe, expect, it } from "vitest";
import {
  defaultText,
  enumText,
  parseDefault,
  parseEnum,
} from "../src/schema/schema-fields";

describe("F-602 FI-10 schema field text", () => {
  it("parseDefault: empty is no default; each type reads its own text and says what is wrong", () => {
    expect(parseDefault("string", "")).toEqual({ ok: true, value: null });
    expect(parseDefault("string", "Hello")).toEqual({
      ok: true,
      value: "Hello",
    });
    expect(parseDefault("integer", "-3")).toEqual({ ok: true, value: -3 });
    expect(parseDefault("integer", "2.5").ok).toBe(false);
    expect(parseDefault("number", "2.5")).toEqual({ ok: true, value: 2.5 });
    expect(parseDefault("number", "abc").ok).toBe(false);
    expect(parseDefault("boolean", "true")).toEqual({ ok: true, value: true });
    expect(parseDefault("boolean", "yes").ok).toBe(false);
    expect(parseDefault("array", "x").ok).toBe(false);
  });

  it("parseEnum: one value per line, each read as the param's type; empty is no list", () => {
    expect(parseEnum("string", "")).toEqual({ ok: true, value: null });
    expect(parseEnum("string", "a\n b \n\nc")).toEqual({
      ok: true,
      value: ["a", "b", "c"],
    });
    expect(parseEnum("integer", "1\n2")).toEqual({ ok: true, value: [1, 2] });
    expect(parseEnum("integer", "1\nx").ok).toBe(false);
  });

  it("defaultText and enumText write what the parsers read", () => {
    const row = {
      default: 2,
      enum: [1, 2],
    } as unknown as SchemaParamRow;
    expect(defaultText(row)).toBe("2");
    expect(enumText(row)).toBe("1\n2");
    expect(defaultText({ ...row, default: null })).toBe("");
    expect(enumText({ ...row, enum: null })).toBe("");
  });
});
