import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { validate2020 } from "../packages/engine/src/generated/json-schema-2020-12.js";
import {
  genSchemaValidator,
  schemaValidatorPaths,
} from "../scripts/gen-schema-validator.ts";

describe("gen:schema-validator", () => {
  it("FI-12 gen:schema-validator --check is clean", () => {
    const { status, message } = genSchemaValidator({ check: true });
    expect(status, message).toBe(0);
  });

  it("FI-12 the generated validator has no eval, new Function or require", () => {
    const text = readFileSync(schemaValidatorPaths().js, "utf8");
    expect(text).not.toMatch(/new Function|eval\(|\brequire\(/);
  });

  it("FI-12 the generated validator accepts a valid 2020-12 schema and rejects an invalid one", () => {
    const valid = {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      properties: { a: { type: "string", enum: ["x", "y"] } },
      required: ["a"],
    };
    expect(validate2020(valid)).toBe(true);
    expect(validate2020({ type: "text" })).toBe(false);
    expect(validate2020.errors?.some((e) => e.instancePath === "/type")).toBe(
      true,
    );
    // uniqueItems on `required` and `enum` goes through the `equal` helper
    expect(validate2020({ enum: [1, 1] })).toBe(true);
    expect(validate2020({ required: ["a", "a"] })).toBe(false);
  });
});
