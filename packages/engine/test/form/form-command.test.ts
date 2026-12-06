import { describe, expect, it } from "vitest";
import {
  formCommand,
  formHeading,
  formTitle,
} from "../../src/form/form-command";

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

describe("F-711 form headings", () => {
  it('F-711 step 1: formHeading gives name, path and "typed process"', () => {
    const decl = { kind: "declaration" as const, path: "main.nf", name: "P" };
    expect(formHeading(decl, "typedProcess")).toEqual({
      name: "P",
      path: "main.nf",
      kindWord: "typed process",
      letter: "P",
      tone: "process",
    });
    expect(formHeading(decl, "legacyProcess").kindWord).toBe("legacy process");
    expect(formHeading(decl, "workflow")).toMatchObject({
      kindWord: "workflow",
      letter: "W",
      tone: "workflow",
    });
    expect(formHeading(decl, "record")).toMatchObject({
      kindWord: "record",
      tone: "code",
    });
    expect(formHeading(decl, "function").kindWord).toBe("function");
    expect(
      formHeading({ kind: "params", path: "main.nf" }, "params"),
    ).toMatchObject({
      name: "params",
      kindWord: "params block",
      tone: "param",
    });
    expect(
      formHeading({ kind: "outputs", path: "main.nf" }, "outputs"),
    ).toMatchObject({
      name: "outputs",
      kindWord: "output block",
      tone: "output",
    });
    expect(
      formHeading({ kind: "include", path: "main.nf", index: 0 }, "include"),
    ).toMatchObject({ name: "include", kindWord: "include", tone: "workflow" });
    const stmt = {
      kind: "statement" as const,
      target: { path: "main.nf", workflow: null },
      node: "n",
    };
    expect(formHeading(stmt, "factory")).toMatchObject({
      kindWord: "channel factory",
      tone: "factory",
    });
    expect(formHeading(stmt, "chain")).toMatchObject({
      kindWord: "operator chain",
      tone: "operator",
    });
  });
});
