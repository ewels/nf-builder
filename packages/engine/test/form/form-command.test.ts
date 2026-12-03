import { describe, expect, it } from "vitest";
import { formCommand, formTitle } from "../../src/form/form-command";

const include = {
  kind: "include" as const,
  source: "./x.nf",
  sourceReadOnly: false,
  entriesReadOnly: false,
  entries: [],
};
const record = { kind: "record" as const, name: "Sample", fields: [] };
const fn = {
  kind: "function" as const,
  name: "greet",
  params: [],
  returnType: "",
  legacyReturn: false,
  body: "",
};

describe("F-323 form commands", () => {
  it("F-323 step 4 AR-21: an include address gives UpdateInclude; record and function forms give UpdateDeclaration; titles", () => {
    const at = { kind: "include" as const, path: "main.nf", index: 1 };
    expect(formCommand(at, include)).toEqual({
      kind: "updateInclude",
      path: "main.nf",
      index: 1,
      form: include,
    });
    expect(formCommand(at, record)).toBeNull();
    const decl = (name: string) => ({
      kind: "declaration" as const,
      path: "lib/x.nf",
      name,
    });
    expect(formCommand(decl("Sample"), record)).toEqual({
      kind: "updateDeclaration",
      path: "lib/x.nf",
      name: "Sample",
      form: record,
    });
    expect(formCommand(decl("greet"), fn)?.kind).toBe("updateDeclaration");
    expect(formTitle(decl("Sample"), "record")).toBe("Edit record Sample");
    expect(formTitle(decl("greet"), "function")).toBe("Edit function greet");
    expect(formTitle(at, "include")).toBe("Edit include");
    expect(formTitle(decl("P"), "typedProcess")).toBe("Edit process P");
  });
});
