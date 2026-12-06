import { join } from "node:path";
import type {
  EditCommand,
  ScriptSourceFile,
  TypedProcess,
  TypedProcessForm,
} from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { applyCommand, type EditState } from "../../src/edit/apply";
import { applyPatches } from "../../src/edit/patches";
import { processForm } from "../../src/form/read-process";
import { readTree } from "../model/read-tree";
import { snapshot } from "./harness";
import { accepted, commit, refused, stateFor } from "./helpers";

const cases = new URL("../../../../tools/oracle/cases/", import.meta.url)
  .pathname;
const MODULE = "modules/local/greet/main.nf";

const startState = () =>
  stateFor(
    Object.fromEntries(
      readTree(join(cases, "f303-configure-start")).map((f) => [
        f.path,
        f.text,
      ]),
    ),
  );

const formOf = (
  state: EditState,
  path: string,
  name: string,
): TypedProcessForm => {
  const model = state.model.file(path);
  return processForm(
    model?.source as ScriptSourceFile,
    model?.declarations.get(name)?.declaration as TypedProcess,
    state.catalogue,
  );
};

const update = (
  path: string,
  name: string,
  form: TypedProcessForm,
): EditCommand => ({ kind: "updateDeclaration", path, name, form });

describe("F-303 UpdateDeclaration", () => {
  it("F-303 step 2 UX-44 AR-21: adding an input, renaming an output and adding cpus is one updateDeclaration whose module equals f303-configure-typed", async () => {
    const state = await startState();
    const form = formOf(state, MODULE, "GREET");
    const next: TypedProcessForm = {
      ...form,
      inputs: [
        ...form.inputs,
        {
          origin: null,
          kind: "named",
          name: "punctuation",
          type: "String",
          nullable: true,
          description: "",
        },
      ],
      outputs: form.outputs.map((o) => ({ ...o, name: "message" })),
      directives: [
        ...form.directives,
        {
          origin: null,
          kind: "named",
          name: "cpus",
          mode: "expression",
          args: "1",
          deprecated: false,
          known: true,
        },
      ],
    };
    const r = accepted(state, update(MODULE, "GREET", next));
    expect(r.patches.map((p) => p.path).sort()).toEqual(["main.nf", MODULE]);
    const expected = Object.fromEntries(
      readTree(join(cases, "f303-configure-typed")).map((f) => [
        f.path,
        f.text,
      ]),
    );
    for (const file of r.files) expect(file.text).toBe(expected[file.path]);
    commit(state, r);
    expect(state.model.diagnostics()).toEqual([]);
  });

  it("F-303 AR-22 LA-45: an unchanged form changes nothing; untouched rows keep their text and comments", async () => {
    const source = `nextflow.enable.types = true

/**
 * Aligns reads.
 */
process P {
    cpus 2 // two
    // about storeDir
    memory { 1.GB }

    input:
    // the reads
    reads: Path

    output:
    bam: Path = file('a.bam')

    script:
    """
    echo hi
    """
}
`;
    const state = await stateFor({ "p.nf": source });
    const form = formOf(state, "p.nf", "P");
    const same = accepted(state, update("p.nf", "P", form));
    expect(same.patches).toEqual([]);
    const next: TypedProcessForm = {
      ...form,
      directives: form.directives.map((d, i) =>
        i === 0 && d.kind === "named" ? { ...d, args: "4" } : d,
      ),
    };
    const r = accepted(state, update("p.nf", "P", next));
    expect(r.files[0]?.text).toBe(
      source.replace("cpus 2 // two", "cpus 4 // two"),
    );
  });

  it("F-303 AR-24 UX-44: a value that doesn't parse is refused with a field problem on that row and no patch", async () => {
    const state = await startState();
    const form = formOf(state, MODULE, "GREET");
    const r = refused(
      state,
      update(MODULE, "GREET", {
        ...form,
        outputs: form.outputs.map((o) => ({
          ...o,
          mode: "expression",
          value: "file(",
          description: "",
        })),
      }),
    );
    expect(r.fields?.[0]?.field).toEqual({
      section: "outputs",
      row: 0,
      part: "value",
    });
    expect(r.fields?.[0]?.message.length).toBeGreaterThan(0);
    expect(r.message).toMatch(/Nothing was changed/);
  });

  it("F-303 AR-24 UX-44: empty required values and duplicate names are field problems", async () => {
    const state = await startState();
    const form = formOf(state, MODULE, "GREET");
    const input = (name: string, type = "String") =>
      ({
        origin: null,
        kind: "named",
        name,
        type,
        nullable: false,
        description: "",
      }) as const;
    const fieldOf = (f: TypedProcessForm) =>
      refused(state, update(MODULE, "GREET", f)).fields?.[0]?.field;
    expect(
      fieldOf({ ...form, inputs: [...form.inputs, input("name")] }),
    ).toEqual({
      section: "inputs",
      row: 1,
      part: "name",
    });
    expect(
      fieldOf({ ...form, inputs: [...form.inputs, input("x", "")] }),
    ).toEqual({
      section: "inputs",
      row: 1,
      part: "type",
    });
    expect(fieldOf({ ...form, inputs: [...form.inputs, input("1x")] })).toEqual(
      {
        section: "inputs",
        row: 1,
        part: "name",
      },
    );
    expect(
      fieldOf({
        ...form,
        directives: [
          {
            origin: null,
            kind: "named",
            name: "container",
            mode: "expression",
            args: "",
            deprecated: false,
            known: true,
          },
        ],
      }),
    ).toEqual({ section: "directives", row: 0, part: "args" });
    expect(fieldOf({ ...form, script: { ...form.script, text: " " } })).toEqual(
      {
        section: "script",
        row: null,
        part: "text",
      },
    );
  });

  it("F-303 UX-41: editing the description keeps the doc tags; an empty description with no tags removes the comment", async () => {
    const source =
      "nextflow.enable.types = true\n\n/**\n * Old.\n *\n * @param x the x\n */\nprocess P {\n    input:\n    x: String\n\n    script:\n    'p'\n}\n\n/** Only text. */\nprocess Q {\n    script:\n    'q'\n}\n";
    const state = await stateFor({ "p.nf": source });
    const p = formOf(state, "p.nf", "P");
    const r = accepted(
      state,
      update("p.nf", "P", { ...p, description: "New text." }),
    );
    expect(r.files[0]?.text).toContain(
      "/**\n * New text.\n *\n * @param x the x\n */\nprocess P",
    );
    const q = formOf(state, "p.nf", "Q");
    expect(q.description).toBe("Only text.");
    const gone = accepted(
      state,
      update("p.nf", "Q", { ...q, description: "" }),
    );
    expect(gone.files[0]?.text).toBe(source.replace("/** Only text. */\n", ""));
    const added = accepted(
      state,
      update("p.nf", "Q", { ...q, description: "Fresh." }),
    );
    expect(added.files[0]?.text).toContain("/**\n * Fresh.\n */\nprocess Q");
  });

  it("F-303 UX-41: a stub is added and removed, and the script changes", async () => {
    const state = await startState();
    const form = formOf(state, MODULE, "GREET");
    const removed = accepted(
      state,
      update(MODULE, "GREET", { ...form, stub: null }),
    );
    expect(removed.files[0]?.text).not.toContain("stub:");
    commit(state, removed);
    const again = formOf(state, MODULE, "GREET");
    expect(again.stub).toBeNull();
    const added = accepted(
      state,
      update(MODULE, "GREET", {
        ...again,
        script: { ...again.script, text: "'echo hi'" },
        stub: "'touch x'",
      }),
    );
    const text = added.files[0]?.text ?? "";
    expect(text).toContain("script:\n    'echo hi'");
    expect(text).toContain("stub:\n    'touch x'");
  });

  it("F-303 AR-23: updateDeclaration's inverse restores the exact bytes of every file it touched", async () => {
    const state = await startState();
    const before = snapshot(state);
    const form = formOf(state, MODULE, "GREET");
    const r = accepted(
      state,
      update(MODULE, "GREET", {
        ...form,
        description: "Changed.",
        inputs: [],
        stub: null,
      }),
    );
    const after = applyPatches(before, r.patches).files;
    expect(after).not.toEqual(before);
    expect(applyPatches(after, r.inverse).files).toEqual(before);
  });

  it("F-303 LA-13: a typed form for a legacy process, or any form for an Unparsed declaration, is refused with a message (F-306)", async () => {
    const state = await stateFor({
      "l.nf": "process L {\n    input:\n    val x\n\n    script:\n    'l'\n}\n",
      "u.nf":
        "nextflow.enable.types = true\n\nprocess U {\n    input:\n    x: \n}\n",
    });
    const form = formOf(await startState(), MODULE, "GREET");
    for (const [path, name, code] of [
      ["l.nf", "L", "invalid"],
      ["u.nf", "U", "invalid"],
      ["l.nf", "NOPE", "not-found"],
      ["none.nf", "L", "not-found"],
    ] as const) {
      const r = applyCommand(state, update(path, name, form));
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.code).toBe(code);
        expect(r.message.length).toBeGreaterThan(0);
      }
    }
  });
});

describe("F-303 input renames", () => {
  it("F-303 UX-41: renaming an input renames its uses in the rows the user didn't edit", async () => {
    const source =
      'nextflow.enable.types = true\n\nprocess P {\n    cpus 1\n\n    input:\n    name: String\n\n    stage:\n    env \'WHO\', name\n\n    output:\n    text: Path = file("${name}.txt")\n\n    script:\n    """\n    echo ${name} > ${name}.txt\n    """\n\n    stub:\n    """\n    touch ${name}.txt\n    """\n}\n';
    const state = await stateFor({ "p.nf": source });
    const form = formOf(state, "p.nf", "P");
    const r = accepted(
      state,
      update("p.nf", "P", {
        ...form,
        inputs: form.inputs.map((i) =>
          i.kind === "named" ? { ...i, name: "who" } : i,
        ),
      }),
    );
    expect(r.files[0]?.text).toBe(source.replaceAll("name", "who"));
    // a row the user edits in the same step is theirs: it isn't touched
    const edited = accepted(
      state,
      update("p.nf", "P", {
        ...form,
        inputs: form.inputs.map((i) =>
          i.kind === "named" ? { ...i, name: "who" } : i,
        ),
        stage: form.stage.map((s) => ({ ...s, args: "'x', name" })),
      }),
    );
    expect(edited.files[0]?.text).toContain("env 'x', name");
    expect(edited.files[0]?.text).toContain("echo ${who} > ${who}.txt");
  });

  it("F-303 UX-41: a closure parameter or local that shadows the renamed input is left alone", async () => {
    const source =
      'nextflow.enable.types = true\n\nprocess P {\n    input:\n    name: String\n    names: Bag<String>\n\n    output:\n    text: String = names.collect { name -> name.toUpperCase() }.join(name)\n\n    script:\n    """\n    echo hi\n    """\n}\n';
    const state = await stateFor({ "p.nf": source });
    const form = formOf(state, "p.nf", "P");
    const r = accepted(
      state,
      update("p.nf", "P", {
        ...form,
        inputs: form.inputs.map((i) =>
          i.kind === "named" && i.name === "name" ? { ...i, name: "who" } : i,
        ),
      }),
    );
    expect(r.files[0]?.text).toContain(
      "names.collect { name -> name.toUpperCase() }.join(who)",
    );
  });

  describe("F-311 doc comments", () => {
    const body =
      "    input:\n    name: String\n    times: Integer\n\n    output:\n    text: Path = file('a.txt')\n    log: Path = file('b.txt')\n\n    script:\n    'x'\n}\n";
    const tagged = `nextflow.enable.types = true\n\n/**\n * Greets.\n *\n * @param name Who\n * @param times How often,\n *   as a number\n * @return text The file\n * @since 1.0\n */\nprocess P {\n${body}`;
    const listed = `nextflow.enable.types = true\n\n/**\n * Greets.\n *\n * Inputs:\n *   - name: Who\n *   - times: How often\n * Outputs:\n *   - text: The file\n */\nprocess P {\n${body}`;

    const renameInput = (form: TypedProcessForm, from: string, to: string) => ({
      ...form,
      inputs: form.inputs.map((i) =>
        i.kind === "named" && i.name === from ? { ...i, name: to } : i,
      ),
    });

    it("F-311 step 2 LA-52: renaming an input renames its @param in place, in tag style and in list style, and nothing else in the comment changes", async () => {
      for (const [source, from, to] of [
        [tagged, "@param name Who", "@param who Who"],
        [listed, "- name: Who", "- who: Who"],
      ] as const) {
        const state = await stateFor({ "p.nf": source });
        const form = formOf(state, "p.nf", "P");
        const r = accepted(
          state,
          update("p.nf", "P", renameInput(form, "name", "who")),
        );
        const head = (t: string | null | undefined) =>
          t?.slice(0, t.indexOf("process P"));
        expect(head(r.files[0]?.text)).toBe(head(source)?.replace(from, to));
      }
    });

    it("F-311 LA-52: deleting an input or an output removes its tag", async () => {
      const state = await stateFor({ "p.nf": tagged });
      const form = formOf(state, "p.nf", "P");
      const input = accepted(
        state,
        update("p.nf", "P", { ...form, inputs: form.inputs.slice(0, 1) }),
      );
      expect(input.files[0]?.text).toContain(
        "@param name Who\n * @return text The file",
      );
      expect(input.files[0]?.text).not.toContain("How often");
      const output = accepted(
        state,
        update("p.nf", "P", { ...form, outputs: form.outputs.slice(1) }),
      );
      expect(output.files[0]?.text).not.toContain("@return text");
      expect(output.files[0]?.text).toContain(" * @since 1.0\n */");
    });

    it("F-311 LA-51: an edit with no description change leaves a list-style comment byte for byte; a description edit rewrites it in tag style, keeping unknown tags", async () => {
      const state = await stateFor({ "p.nf": listed });
      const form = formOf(state, "p.nf", "P");
      const same = accepted(
        state,
        update("p.nf", "P", {
          ...form,
          directives: [
            {
              origin: null,
              kind: "named",
              name: "cpus",
              mode: "expression",
              args: "1",
              deprecated: false,
              known: true,
            },
          ],
        }),
      );
      expect(same.files[0]?.text).toContain(
        "/**\n * Greets.\n *\n * Inputs:\n *   - name: Who\n *   - times: How often\n * Outputs:\n *   - text: The file\n */\nprocess P",
      );
      const edited = accepted(
        state,
        update("p.nf", "P", { ...form, description: "Greets people." }),
      );
      expect(edited.files[0]?.text).toContain(
        "/**\n * Greets people.\n *\n * @param name Who\n * @param times How often\n * @return text The file\n */\nprocess P",
      );
      const withUnknown = await stateFor({ "p.nf": tagged });
      const f2 = formOf(withUnknown, "p.nf", "P");
      const rewritten = accepted(
        withUnknown,
        update("p.nf", "P", { ...f2, description: "Hi." }),
      );
      expect(rewritten.files[0]?.text).toContain(
        "/**\n * Hi.\n *\n * @param name Who\n * @param times How often, as a number\n * @return text The file\n * @since 1.0\n */\nprocess P",
      );
    });

    it("F-311 LA-50 UX-46: describing the process, an input and an output writes the tag-style block", async () => {
      const state = await stateFor({
        "p.nf": tagged.replace(
          /\/\*\*[\s\S]*?\*\/\n/,
          "process Q {\n    script:\n    'q'\n}\n\n",
        ),
      });
      const form = formOf(state, "p.nf", "P");
      expect(form.description).toBe("");
      const r = accepted(
        state,
        update("p.nf", "P", {
          ...form,
          description: "Greets.",
          inputs: form.inputs.map((i, n) =>
            i.kind === "named" && n === 0 ? { ...i, description: "Who" } : i,
          ),
          outputs: form.outputs.map((o, n) =>
            n === 0 ? { ...o, description: "The file" } : o,
          ),
        }),
      );
      expect(r.files[0]?.text).toContain(
        "/**\n * Greets.\n *\n * @param name Who\n * @return text The file\n */\nprocess P",
      );
    });

    it("F-311 LA-50: */ in a row description is refused, with fields set to the row's description", async () => {
      const state = await stateFor({ "p.nf": tagged });
      const form = formOf(state, "p.nf", "P");
      const r = refused(
        state,
        update("p.nf", "P", {
          ...form,
          inputs: form.inputs.map((i, n) =>
            i.kind === "named" && n === 0 ? { ...i, description: "a */ b" } : i,
          ),
        }),
      );
      expect(r.fields?.[0]?.field).toEqual({
        section: "inputs",
        row: 0,
        part: "description",
      });
      const text = refused(
        state,
        update("p.nf", "P", { ...form, description: "ok\n@param x y" }),
      );
      expect(text.fields?.[0]?.field.section).toBe("description");
    });

    const unnamed = (comment: string) =>
      `nextflow.enable.types = true\n\n${comment}process U {\n    input:\n    name: String\n\n    output:\n    file('a.txt')\n\n    script:\n    'x'\n}\n`;

    it("F-311 LA-50 UX-46: an unnamed output's description round-trips: write, re-read, edit, exactly one @return", async () => {
      const state = await stateFor({ "u.nf": unnamed("") });
      const form = formOf(state, "u.nf", "U");
      expect(form.outputs[0]?.name).toBe("");
      const first = accepted(
        state,
        update("u.nf", "U", {
          ...form,
          outputs: [
            { ...form.outputs[0], description: "The greeting file" },
          ] as never,
        }),
      );
      expect(first.files[0]?.text).toContain(" * @return The greeting file\n");
      commit(state, first);
      const again = formOf(state, "u.nf", "U");
      expect(again.outputs[0]?.description).toBe("The greeting file");
      expect(again.docKept).toEqual([]);
      const second = accepted(
        state,
        update("u.nf", "U", { ...again, description: "Does U." }),
      );
      const text = second.files[0]?.text ?? "";
      expect(text.match(/@return/g)).toHaveLength(1);
      expect(text).toContain(" * @return The greeting file\n");
    });

    it("F-311 LA-52: deleting an unnamed output removes its unnamed @return", async () => {
      const state = await stateFor({
        "u.nf": unnamed(
          "/**\n * Does U.\n *\n * @return The greeting file\n */\n",
        ),
      });
      const form = formOf(state, "u.nf", "U");
      const r = accepted(state, update("u.nf", "U", { ...form, outputs: [] }));
      expect(r.files[0]?.text).toContain("/**\n * Does U.\n */\nprocess U");
    });

    it("F-311 LA-52: deleting the only tagged input of a comment that ends on the tag's line keeps a closed comment", async () => {
      const state = await stateFor({
        "p.nf":
          "nextflow.enable.types = true\n\n/**\n * @param name Who */\nprocess P {\n    input:\n    name: String\n\n    script:\n    'x'\n}\n",
      });
      const form = formOf(state, "p.nf", "P");
      expect(form.inputs[0]).toMatchObject({ description: "Who" });
      const r = accepted(state, update("p.nf", "P", { ...form, inputs: [] }));
      expect(r.files[0]?.text).toBe(
        "nextflow.enable.types = true\n\nprocess P {\n    script:\n    'x'\n}\n",
      );
    });

    it("F-311 LA-50: a new doc comment sits directly above the process, after a line comment and a blank line", async () => {
      const state = await stateFor({
        "p.nf":
          "nextflow.enable.types = true\n\n// a\n\nprocess P {\n    script:\n    'x'\n}\n",
      });
      const form = formOf(state, "p.nf", "P");
      const r = accepted(
        state,
        update("p.nf", "P", { ...form, description: "Hi." }),
      );
      expect(r.files[0]?.text).toContain(
        "// a\n\n/**\n * Hi.\n */\nprocess P {",
      );
      const bare = await stateFor({
        "p.nf":
          "nextflow.enable.types = true\n\nprocess P {\n    script:\n    'x'\n}\n",
      });
      const b = accepted(
        bare,
        update("p.nf", "P", {
          ...formOf(bare, "p.nf", "P"),
          description: "Hi.",
        }),
      );
      expect(b.files[0]?.text).toBe(
        "nextflow.enable.types = true\n\n/**\n * Hi.\n */\nprocess P {\n    script:\n    'x'\n}\n",
      );
    });

    it("F-311 LA-52: renaming an input to the name of an orphan tag leaves one tag, not two", async () => {
      const state = await stateFor({
        "p.nf":
          "nextflow.enable.types = true\n\n/**\n * @param x The x\n * @param foo Old foo\n */\nprocess P {\n    input:\n    x: String\n\n    script:\n    'x'\n}\n",
      });
      const form = formOf(state, "p.nf", "P");
      expect(form.docKept).toEqual(["@param foo Old foo"]);
      const r = accepted(
        state,
        update("p.nf", "P", renameInput(form, "x", "foo")),
      );
      const text = r.files[0]?.text ?? "";
      expect(text.match(/@param foo/g)).toHaveLength(1);
      expect(text).toContain("@param foo The x");
    });

    it("F-311 LA-52: swapping two input names rewrites the tags instead of overwriting one", async () => {
      const state = await stateFor({ "p.nf": tagged });
      const form = formOf(state, "p.nf", "P");
      const swapped = {
        ...form,
        inputs: form.inputs.map((i) =>
          i.kind === "named"
            ? { ...i, name: i.name === "name" ? "times" : "name" }
            : i,
        ),
      };
      const r = accepted(state, update("p.nf", "P", swapped));
      expect(r.files[0]?.text).toContain(" * @param times Who\n");
      expect(r.files[0]?.text).toContain(" * @param name How often");
    });
  });
});

describe("F-303 record input fields", () => {
  const source = `nextflow.enable.types = true

/**
 * Counts reads.
 *
 * @param id The sample.
 * @param reads The reads.
 */
process COUNT {
    tag id

    input:
    record(
        id: String,
        reads: Path
    )

    output:
    n: String = 'x'

    script:
    """
    wc -l \${reads} > \${id}.txt
    """
}
`;

  it("F-303 F-311 UX-41: renaming a record field renames its @param tag and its uses in the script and directives", async () => {
    const state = await stateFor({ "p.nf": source });
    const form = formOf(state, "p.nf", "COUNT");
    const next: TypedProcessForm = {
      ...form,
      inputs: form.inputs.map((row) =>
        row.kind === "record"
          ? {
              ...row,
              fields: row.fields.map((f) =>
                f.name === "id" ? { ...f, name: "sample" } : f,
              ),
            }
          : row,
      ),
    };
    const text = accepted(state, update("p.nf", "COUNT", next)).files[0]
      ?.text as string;
    expect(text).toContain("@param sample The sample.");
    expect(text).toContain("tag sample");
    expect(text).toContain("sample: String");
    expect(text).toContain("${sample}.txt");
    expect(text).not.toMatch(/\bid\b/);
  });

  it("F-311 UX-46: a record field's description is read from and written to its @param tag", async () => {
    const state = await stateFor({ "p.nf": source });
    const form = formOf(state, "p.nf", "COUNT");
    const record = form.inputs[0];
    expect(record?.kind === "record" && record.fields[1]?.description).toBe(
      "The reads.",
    );
    expect(form.docKept).toEqual([]);
    const next: TypedProcessForm = {
      ...form,
      inputs: form.inputs.map((row) =>
        row.kind === "record"
          ? {
              ...row,
              fields: row.fields.map((f) =>
                f.name === "reads" ? { ...f, description: "One FASTQ." } : f,
              ),
            }
          : row,
      ),
    };
    const text = accepted(state, update("p.nf", "COUNT", next)).files[0]
      ?.text as string;
    expect(text).toContain("@param reads One FASTQ.");
    expect(text).toContain("@param id The sample.");
  });
});
