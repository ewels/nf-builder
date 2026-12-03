import type {
  FunctionDef,
  Include,
  RecordDef,
  ScriptSourceFile,
} from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { createEditState } from "../../src/edit/apply";
import {
  functionForm,
  includeForm,
  recordForm,
} from "../../src/form/read-declarations";
import { formAt } from "../../src/form/read-form";
import { version } from "../edit/helpers";

const open = async (files: Record<string, string>) =>
  createEditState(
    version,
    Object.entries(files).map(([path, text]) => ({ path, text })),
  );

const read = async (text: string, name: string) => {
  const state = await open({ "x.nf": text });
  const model = state.model.file("x.nf");
  return {
    file: model?.source as ScriptSourceFile,
    d: model?.declarations.get(name)?.declaration,
  };
};

describe("F-323 reading records, functions and includes", () => {
  it("F-323 UX-41: a record reads as fields with types", async () => {
    const { file, d } = await read(
      "nextflow.enable.types = true\n\nrecord Sample {\n    id: String\n    kind: Kind?\n    lanes: Integer\n}\n",
      "Sample",
    );
    expect(recordForm(file, d as RecordDef)).toEqual({
      kind: "record",
      name: "Sample",
      fields: [
        { origin: 0, name: "id", type: "String" },
        { origin: 1, name: "kind", type: "Kind?" },
        { origin: 2, name: "lanes", type: "Integer" },
      ],
    });
  });

  it("F-323 step 2 UX-41: a function reads params, return type and body; legacy-typed, def and defaulted params are code rows; a legacy return type is read-only", async () => {
    const typed = await read(
      "nextflow.enable.types = true\n\ndef greet(name: String, times: Integer?) -> String {\n    def x = name\n    if (times) {\n        x = x * times\n    }\n    return x\n}\n",
      "greet",
    );
    expect(functionForm(typed.file, typed.d as FunctionDef)).toEqual({
      kind: "function",
      name: "greet",
      params: [
        { origin: 0, kind: "named", name: "name", type: "String" },
        { origin: 1, kind: "named", name: "times", type: "Integer?" },
      ],
      returnType: "String",
      legacyReturn: false,
      body: "def x = name\nif (times) {\n    x = x * times\n}\nreturn x",
    });
    const odd = await read(
      "String f(def a, String b, c = 1, d) {\n    return a\n}\n",
      "f",
    );
    const form = functionForm(odd.file, odd.d as FunctionDef);
    expect(form.params).toEqual([
      { origin: 0, kind: "code", text: "def a" },
      { origin: 1, kind: "code", text: "String b" },
      { origin: 2, kind: "code", text: "c = 1" },
      { origin: 3, kind: "named", name: "d", type: "" },
    ]);
    expect(form.legacyReturn).toBe(true);
    expect(form.returnType).toBe("String");
  });

  it("F-323 step 3: an include reads source and entries; a registry module source is read-only", async () => {
    const state = await open({
      "main.nf":
        "include { a ; b as c } from './x.nf'\ninclude { m } from 'nf-core/fastqc'\ninclude { p } from 'plugin/nf-x'\n",
      "x.nf": "def a() { return 1 }\ndef b() { return 2 }\n",
      "modules/nf-core/fastqc/main.nf": "def m() { return 1 }\n",
      "modules/nf-core/fastqc/meta.yml": "name: fastqc\n",
    });
    const includes = state.model.file("main.nf")?.includes ?? [];
    const forms = includes.map((i) =>
      i.kind === "script" ? includeForm(i.node as Include, i.target) : null,
    );
    expect(forms[0]).toEqual({
      kind: "include",
      source: "./x.nf",
      sourceReadOnly: false,
      entriesReadOnly: false,
      entries: [
        { origin: 0, name: "a", alias: "" },
        { origin: 1, name: "b", alias: "c" },
      ],
    });
    expect(forms[1]?.sourceReadOnly).toBe(true);
    expect(forms[2]?.sourceReadOnly).toBe(true);
    const read = formAt(state, { kind: "include", path: "main.nf", index: 0 });
    expect("form" in read && read.form).toEqual(forms[0]);
    expect("form" in read && read.expected).toEqual({
      kind: "Include",
      typed: null,
    });
    const missing = formAt(state, {
      kind: "include",
      path: "main.nf",
      index: 5,
    });
    expect("form" in missing).toBe(false);
  });
});
