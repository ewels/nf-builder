import type {
  FunctionForm,
  IncludeForm,
  RecordForm,
} from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import {
  createEngineService,
  type DeclarationFormResult,
  type EngineRefusal,
} from "../../src";
import { installedPackVersions } from "../../src/packs";

const version = installedPackVersions()[0] as string;

const LIB = [
  "nextflow.enable.types = true",
  "",
  "record Sample {",
  "    id: String",
  "}",
  "",
  "def greet(name: String) -> String {",
  '    return "Hello ${name}"',
  "}",
  "",
].join("\n");
const MAIN = [
  "nextflow.enable.types = true",
  "",
  "include { greet as hello ; Sample } from './lib/x.nf'",
  "",
  "workflow {",
  "    println hello('a')",
  "}",
  "",
].join("\n");

const opened = async () => {
  const service = createEngineService();
  await service.open({
    version,
    files: [
      { path: "lib/x.nf", text: LIB },
      { path: "main.nf", text: MAIN },
    ],
  });
  return service;
};
const must = <T extends object>(r: T | EngineRefusal): T => {
  if ("ok" in r && r.ok === false)
    throw new Error(`refused: ${r.code}: ${r.message}`);
  return r as T;
};

const record = {
  kind: "declaration",
  path: "lib/x.nf",
  name: "Sample",
} as const;
const fn = { kind: "declaration", path: "lib/x.nf", name: "greet" } as const;
const include = { kind: "include", path: "main.nf", index: 0 } as const;

describe("F-323 the Code tab for records, functions and includes", () => {
  it("F-323 step 4 UX-43: the Code tab parses, formats and renders a record, a function and an include; the wrong kind is refused", async () => {
    const service = await opened();
    // formAt gives each form with the text the Code tab shows
    const r = must(await service.formAt(record)) as DeclarationFormResult;
    expect(r.form.kind).toBe("record");
    expect(r.text).toBe("record Sample {\n    id: String\n}");
    const f = must(await service.formAt(fn)) as DeclarationFormResult;
    expect((f.form as FunctionForm).params[0]?.kind).toBe("named");
    const i = must(await service.formAt(include)) as DeclarationFormResult;
    expect(i.text).toBe(
      "include { greet as hello ; Sample } from './lib/x.nf'",
    );

    // text to form
    const parsedRecord = must(
      await service.parseDeclaration({
        at: record,
        text: "record Sample {\n    id: String\n    n: Integer\n}",
      }),
    );
    expect((parsedRecord.form as RecordForm).fields.map((x) => x.name)).toEqual(
      ["id", "n"],
    );
    const parsedInclude = must(
      await service.parseDeclaration({
        at: include,
        text: "include { greet as hi } from './lib/x.nf'",
      }),
    );
    expect((parsedInclude.form as IncludeForm).entries).toEqual([
      { origin: 0, name: "greet", alias: "hi" },
    ]);
    // another kind is refused
    expect(
      await service.parseDeclaration({
        at: record,
        text: "def greet(a) {\n    return a\n}",
      }),
    ).toMatchObject({ ok: false });
    expect(
      await service.parseDeclaration({
        at: include,
        text: "record Sample {\n    id: String\n}",
      }),
    ).toMatchObject({ ok: false });

    // format
    expect(
      must(
        await service.formatDeclaration({
          at: fn,
          text: "def   greet(name:String)->String{return name}",
        }),
      ).text,
    ).toContain("def greet(name: String) -> String {");

    // form to text
    const shownRecord = must(
      await service.declarationText({
        at: record,
        base: null,
        form: {
          ...(r.form as RecordForm),
          fields: [
            ...(r.form as RecordForm).fields,
            { origin: null, name: "n", type: "Integer" },
          ],
        },
      }),
    );
    expect(shownRecord.text).toBe(
      "record Sample {\n    id: String\n    n: Integer\n}",
    );
    const shownFn = must(
      await service.declarationText({
        at: fn,
        base: null,
        form: { ...(f.form as FunctionForm), returnType: "String?" },
      }),
    );
    expect(shownFn.text).toContain("-> String?");
    const form = i.form as IncludeForm;
    const shownInclude = must(
      await service.declarationText({
        at: include,
        base: null,
        form: {
          ...form,
          entries: form.entries.map((e) =>
            e.name === "greet" ? { ...e, alias: "hi" } : e,
          ),
        },
      }),
    );
    expect(shownInclude.text).toBe(
      "include { greet as hi ; Sample } from './lib/x.nf'",
    );
    // unchanged leaves the text as it is; the Code tab's own text is the base
    expect(
      must(await service.declarationText({ at: include, base: null, form }))
        .text,
    ).toBe(i.text);
    const based = must(
      await service.declarationText({
        at: include,
        base: "include { greet ; Sample ; Other } from './lib/x.nf'",
        form: {
          ...form,
          entries: [
            { origin: 0, name: "greet", alias: "" },
            { origin: 1, name: "Sample", alias: "" },
            { origin: 2, name: "Other", alias: "o" },
          ],
        },
      }),
    );
    expect(based.text).toContain("Other as o");
  });
});
