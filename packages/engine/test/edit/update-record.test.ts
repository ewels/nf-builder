import type {
  EditCommand,
  RecordDef,
  RecordForm,
  ScriptSourceFile,
} from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import type { EditState } from "../../src/edit/apply";
import { recordForm } from "../../src/form/read-declarations";
import { accepted, commit, refused, stateFor, texts } from "./helpers";

const LIB = `nextflow.enable.types = true

enum Kind {
    SINGLE,
    PAIRED,
}

record Sample {
    // the identifier
    id: String
    kind: Kind
}
`;

const MAIN = `nextflow.enable.types = true

include { Sample ; Kind } from './lib/samples.nf'

workflow {
    sample = record(id: 'S1', kind: Kind.PAIRED)
    println sample.id
}
`;

const files = { "lib/samples.nf": LIB, "main.nf": MAIN };

const formOf = (state: EditState): RecordForm => {
  const model = state.model.file("lib/samples.nf");
  return recordForm(
    model?.source as ScriptSourceFile,
    model?.declarations.get("Sample")?.declaration as RecordDef,
  );
};

const update = (form: RecordForm): EditCommand => ({
  kind: "updateDeclaration",
  path: "lib/samples.nf",
  name: "Sample",
  form,
});

describe("F-323 UpdateDeclaration on a record", () => {
  it("F-323 step 1 UX-41 AR-21: adding a field, renaming another and changing a type keeps untouched fields' text and comments and doesn't rewrite `x.field` reads", async () => {
    const state = await stateFor(files);
    const form = formOf(state);
    const result = accepted(
      state,
      update({
        ...form,
        fields: [
          { origin: 0, name: "name", type: "String" },
          { origin: 1, name: "kind", type: "Kind?" },
          { origin: null, name: "lanes", type: "Integer" },
        ],
      }),
    );
    // only the declaring file changes: reads of `sample.id` stay
    expect(result.files.map((f) => f.path)).toEqual(["lib/samples.nf"]);
    commit(state, result);
    const text = texts(state)["lib/samples.nf"] ?? "";
    expect(text).toContain("record Sample {");
    expect(text).toContain("// the identifier");
    expect(text).toContain("name: String");
    expect(text).toContain("kind: Kind?");
    expect(text).toContain("lanes: Integer");
    expect(text).not.toContain("id: String");
    expect(texts(state)["main.nf"]).toBe(MAIN);
    expect(formOf(state).fields.map((f) => [f.name, f.type])).toEqual([
      ["name", "String"],
      ["kind", "Kind?"],
      ["lanes", "Integer"],
    ]);
  });

  it("F-323 step 1: unchanged fields keep their bytes, and fields reorder and go", async () => {
    const state = await stateFor(files);
    const form = formOf(state);
    const result = accepted(
      state,
      update({ ...form, fields: [form.fields[1], form.fields[0]] as never }),
    );
    commit(state, result);
    const text = texts(state)["lib/samples.nf"] ?? "";
    expect(text.indexOf("kind: Kind")).toBeLessThan(text.indexOf("id: String"));
    expect(text).toContain("// the identifier");
    const gone = accepted(
      state,
      update({ ...formOf(state), fields: [formOf(state).fields[0] as never] }),
    );
    commit(state, gone);
    expect(formOf(state).fields.length).toBe(1);
  });

  it("F-323 step 1: an empty type or a duplicate name is refused on its row", async () => {
    const state = await stateFor(files);
    const form = formOf(state);
    const before = texts(state);
    const empty = refused(
      state,
      update({
        ...form,
        fields: [
          form.fields[0] as never,
          { origin: 1, name: "kind", type: "" },
        ],
      }),
    );
    expect(empty.fields?.[0]?.field).toEqual({
      section: "fields",
      row: 1,
      part: "type",
    });
    const duplicate = refused(
      state,
      update({
        ...form,
        fields: [
          form.fields[0] as never,
          { origin: 1, name: "id", type: "String" },
        ],
      }),
    );
    expect(duplicate.fields?.[0]?.field).toEqual({
      section: "fields",
      row: 1,
      part: "name",
    });
    const invalid = refused(
      state,
      update({
        ...form,
        fields: [{ origin: 0, name: "1x", type: "String" }],
      }),
    );
    expect(invalid.fields?.[0]?.field.part).toBe("name");
    expect(texts(state)).toEqual(before);
  });
});
