import type {
  EditCommand,
  ScriptSourceFile,
  TypedProcess,
  TypedProcessForm,
} from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import type { EditState } from "../../src/edit/apply";
import { declarationSource } from "../../src/form/declaration-text";
import { processForm } from "../../src/form/read-process";
import { accepted, commit, refused, stateFor } from "./helpers";

const SOURCE = `nextflow.enable.types = true

process P {
    // keep this
    cpus 2

    input:
    x: String

    output:
    bam: Path = file('a.bam')
    n: String = "\${x}.txt" // dollars

    script:
    """
    echo hi
    """
}
`;

const formOf = (state: EditState): TypedProcessForm => {
  const file = state.model.file("p.nf");
  return processForm(
    file?.source as ScriptSourceFile,
    file?.declarations.get("P")?.declaration as TypedProcess,
    state.catalogue,
  );
};
const update = (form: TypedProcessForm): EditCommand => ({
  kind: "updateDeclaration",
  path: "p.nf",
  name: "P",
  form,
});

describe("F-318 UpdateDeclaration value modes", () => {
  it("F-318 UX-41 UX-44: a container URL in string mode applies lint-clean, single-quoted", async () => {
    const state = await stateFor({ "p.nf": SOURCE });
    const form = formOf(state);
    const r = accepted(
      state,
      update({
        ...form,
        directives: [
          ...form.directives,
          {
            origin: null,
            kind: "named",
            name: "container",
            mode: "string",
            args: "quay.io/biocontainers/fastqc:0.12.1--hdfd78af_0",
            deprecated: false,
            known: true,
          },
        ],
      }),
    );
    expect(r.files[0]?.text).toContain(
      "container 'quay.io/biocontainers/fastqc:0.12.1--hdfd78af_0'",
    );
    commit(state, r);
    expect(state.model.diagnostics()).toEqual([]);
  });

  it("F-318 UX-41: an output *.html in file mode writes file('*.html'), with a string topic", async () => {
    const state = await stateFor({ "p.nf": SOURCE });
    const form = formOf(state);
    const r = accepted(
      state,
      update({
        ...form,
        outputs: [
          {
            origin: null,
            name: "html",
            type: "Path",
            mode: "file",
            value: "*.html",
            description: "",
          },
        ],
        topics: [
          {
            origin: null,
            kind: "emit",
            mode: "string",
            value: "hello",
            topic: "versions",
          },
        ],
      }),
    );
    const text = r.files[0]?.text ?? "";
    expect(text).toContain("html: Path = file('*.html')");
    expect(text).toContain("'hello' >> 'versions'");
    commit(state, r);
    expect(state.model.diagnostics()).toEqual([]);
  });

  it("F-318 AR-31 UX-41: an output switched to files mode with the type Path is written Set<Path>", async () => {
    const state = await stateFor({ "p.nf": SOURCE });
    const form = formOf(state);
    const r = accepted(
      state,
      update({
        ...form,
        outputs: [
          {
            origin: null,
            name: "all",
            type: "Path",
            mode: "files",
            value: "*.{html,zip}",
            description: "",
          },
        ],
      }),
    );
    expect(r.files[0]?.text).toContain(
      "all: Set<Path> = files('*.{html,zip}')",
    );
    commit(state, r);
    expect(state.model.diagnostics()).toEqual([]);
  });

  it("F-318 UX-41 UX-44: an empty input type is refused on inputs.0.type with 'Enter a type'", async () => {
    const state = await stateFor({ "p.nf": SOURCE });
    const form = formOf(state);
    const r = refused(
      state,
      update({
        ...form,
        inputs: [
          {
            origin: null,
            kind: "named",
            name: "y",
            type: "",
            nullable: false,
            description: "",
          },
          ...form.inputs,
        ],
      }),
    );
    expect(r.fields?.[0]?.field).toEqual({
      section: "inputs",
      row: 0,
      part: "type",
    });
    expect(r.fields?.[0]?.message).toMatch(/^Enter a type/);
  });

  it("F-318 UX-44: empty text in a literal mode is refused ('Enter a value', 'Enter a file name or pattern')", async () => {
    const state = await stateFor({ "p.nf": SOURCE });
    const form = formOf(state);
    const out = refused(
      state,
      update({
        ...form,
        outputs: [
          ...form.outputs,
          {
            origin: null,
            name: "z",
            type: "Path",
            mode: "file",
            value: "",
            description: "",
          },
        ],
      }),
    );
    expect(out.fields?.[0]?.message).toBe("Enter a file name or pattern");
    const dir = refused(
      state,
      update({
        ...form,
        directives: [
          {
            origin: null,
            kind: "named",
            name: "tag",
            mode: "string",
            args: "",
            deprecated: false,
            known: true,
          },
        ],
      }),
    );
    expect(dir.fields?.[0]?.message).toMatch(/^Enter a value/);
  });

  it("F-318 AR-22 LA-45: an untouched expression row keeps its text and comments; a mode switch is a change", async () => {
    const state = await stateFor({ "p.nf": SOURCE });
    const form = formOf(state);
    expect(form.outputs[1]?.mode).toBe("expression");
    const same = accepted(
      state,
      update({
        ...form,
        outputs: form.outputs.map((o, i) =>
          i === 0 ? { ...o, mode: "file", value: "b.bam" } : o,
        ),
      }),
    );
    expect(same.files[0]?.text).toBe(
      SOURCE.replace("file('a.bam')", "file('b.bam')"),
    );
    const switched = accepted(
      state,
      update({
        ...form,
        outputs: form.outputs.map((o, i) =>
          i === 0
            ? {
                ...o,
                mode: "expression",
                value: "file('a.bam')",
              }
            : o,
        ),
      }),
    );
    expect(switched.files[0]?.text ?? SOURCE).toBe(SOURCE);
  });

  it("F-318 AR-31 F-304: the Code tab text parses back into the same modes", async () => {
    const state = await stateFor({ "p.nf": SOURCE });
    const form = formOf(state);
    const r = accepted(
      state,
      update({
        ...form,
        directives: [
          ...form.directives,
          {
            origin: null,
            kind: "named",
            name: "tag",
            mode: "string",
            args: "it's",
            deprecated: false,
            known: true,
          },
        ],
      }),
    );
    commit(state, r);
    const file = state.model.file("p.nf");
    const { text } = declarationSource(
      file?.source as ScriptSourceFile,
      file?.declarations.get("P")?.declaration as never,
    );
    expect(text).toContain("tag 'it\\'s'");
    const back = accepted(state, {
      kind: "replaceDeclaration",
      at: { kind: "declaration", path: "p.nf", name: "P" },
      text,
    });
    commit(state, back);
    const again = formOf(state);
    const tag = again.directives.find(
      (d) => d.kind === "named" && d.name === "tag",
    );
    expect(tag).toMatchObject({ mode: "string", args: "it's" });
    expect(again.outputs.map((o) => o.mode)).toEqual(["file", "expression"]);
  });
});
