import type { EditCommand, IncludeForm } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import type { EditState } from "../../src/edit/apply";
import { includeForm } from "../../src/form/read-declarations";
import { accepted, commit, refused, stateFor, texts } from "./helpers";

const LIB = `nextflow.enable.types = true

enum Kind {
    SINGLE,
    PAIRED,
}

record Sample {
    id: String
}

def greet(name: String) -> String {
    return "Hello \${name}"
}

def shout(text: String) -> String {
    return text.toUpperCase()
}

def whisper(text: String) -> String {
    return text.toLowerCase()
}
`;

const MAIN = `nextflow.enable.types = true

// the helpers
include { greet ; shout as loud ; Sample ; Kind } from './lib/samples.nf'

workflow {
    println greet('a')
    println loud('hi')
    println Kind.PAIRED
}
`;

const files = { "lib/samples.nf": LIB, "main.nf": MAIN };

const formOf = (state: EditState, index = 0): IncludeForm => {
  const model = state.model.file("main.nf");
  const inc = model?.includes[index];
  if (inc?.kind !== "script") throw new Error("no include");
  return includeForm(inc.node, inc.target);
};

const update = (form: IncludeForm, index = 0): EditCommand => ({
  kind: "updateInclude",
  path: "main.nf",
  index,
  form,
});

describe("F-323 UpdateInclude", () => {
  it("F-323 step 3 AR-21: changing an alias renames the uses in the file", async () => {
    const state = await stateFor(files);
    const form = formOf(state);
    const result = accepted(
      state,
      update({
        ...form,
        entries: form.entries.map((e) =>
          e.name === "shout" ? { ...e, alias: "yell" } : e,
        ),
      }),
    );
    commit(state, result);
    const text = texts(state)["main.nf"] ?? "";
    expect(text).toContain("shout as yell");
    expect(text).toContain("println yell('hi')");
    expect(text).not.toContain("loud");
    expect(text).toContain("// the helpers");
    expect(text).toContain("println greet('a')");
    // clearing an alias renames the uses to the entry's own name
    const cleared = accepted(
      state,
      update({
        ...formOf(state),
        entries: formOf(state).entries.map((e) =>
          e.name === "shout" ? { ...e, alias: "" } : e,
        ),
      }),
    );
    commit(state, cleared);
    expect(texts(state)["main.nf"]).toContain("println shout('hi')");
    // adding one to an unaliased entry
    const added = accepted(
      state,
      update({
        ...formOf(state),
        entries: formOf(state).entries.map((e) =>
          e.name === "greet" ? { ...e, alias: "hello" } : e,
        ),
      }),
    );
    commit(state, added);
    expect(texts(state)["main.nf"]).toContain("println hello('a')");
  });

  it("F-323 step 3: two local names swapped are applied at once", async () => {
    const state = await stateFor({
      "lib/samples.nf": LIB,
      "main.nf":
        "include { greet as a ; shout as b } from './lib/samples.nf'\n\nworkflow {\n    println a('x')\n    println b('y')\n}\n",
    });
    const form = formOf(state);
    const result = accepted(
      state,
      update({
        ...form,
        entries: [
          { origin: 0, name: "greet", alias: "b" },
          { origin: 1, name: "shout", alias: "a" },
        ],
      }),
    );
    commit(state, result);
    const text = texts(state)["main.nf"] ?? "";
    expect(text).toContain("greet as b");
    expect(text).toContain("shout as a");
    expect(text).toContain("println b('x')");
    expect(text).toContain("println a('y')");
  });

  it("F-323 step 3: adding an entry the source declares; removing an unused one", async () => {
    const state = await stateFor(files);
    const form = formOf(state);
    const result = accepted(
      state,
      update({
        ...form,
        entries: [
          ...form.entries.filter((e) => e.name !== "Sample"),
          { origin: null, name: "whisper", alias: "" },
        ],
      }),
    );
    commit(state, result);
    const text = texts(state)["main.nf"] ?? "";
    expect(text).toContain("whisper");
    expect(text).not.toContain("Sample");
    expect(text).toContain("greet");
    expect(texts(state)["lib/samples.nf"]).toBe(LIB);
  });

  it("F-323 step 3: removing a used entry refuses naming its line", async () => {
    const state = await stateFor(files);
    const form = formOf(state);
    const before = texts(state);
    const result = refused(
      state,
      update({
        ...form,
        entries: form.entries.filter((e) => e.name !== "shout"),
      }),
    );
    expect(result.message).toContain("loud is still used on line 8");
    expect(texts(state)).toEqual(before);
    const none = refused(state, update({ ...form, entries: [] }));
    expect(none.message).toContain("at least one entry");
  });

  it("F-323 step 3: a source that doesn't resolve, or doesn't declare an entry, refuses on source or the entry", async () => {
    const state = await stateFor({
      ...files,
      "lib/other.nf": "def greet(a) {\n    return a\n}\n",
      "lib/more.nf": LIB,
    });
    const form = formOf(state);
    const missing = refused(
      state,
      update({ ...form, source: "./lib/none.nf" }),
    );
    expect(missing.fields?.[0]?.field.section).toBe("source");
    const lacking = refused(
      state,
      update({ ...form, source: "./lib/other.nf" }),
    );
    expect(
      lacking.fields?.map((f) => [f.field.section, f.field.part]),
    ).toContainEqual(["entries", "name"]);
    const unknown = refused(
      state,
      update({
        ...form,
        entries: [...form.entries, { origin: null, name: "nope", alias: "" }],
      }),
    );
    expect(unknown.fields?.[0]?.field).toEqual({
      section: "entries",
      row: 4,
      part: "name",
    });
    // a source that does declare every entry is accepted
    const ok = accepted(
      state,
      update({
        ...form,
        source: "./lib/more.nf",
      }),
    );
    commit(state, ok);
    expect(texts(state)["main.nf"]).toContain("from './lib/more.nf'");
  });

  it("F-323 step 3: aliasing a record refuses; a params or workflow entry keeps an alias; a clashing local name refuses", async () => {
    const state = await stateFor({
      ...files,
      "pipe.nf":
        "nextflow.enable.types = true\n\nparams {\n    input: String\n}\n\nworkflow {\n}\n",
      "uses.nf":
        "nextflow.enable.types = true\n\ninclude { workflow as PIPE } from './pipe.nf'\n\nworkflow {\n    PIPE()\n}\n",
    });
    const form = formOf(state);
    const record = refused(
      state,
      update({
        ...form,
        entries: form.entries.map((e) =>
          e.name === "Sample" ? { ...e, alias: "S" } : e,
        ),
      }),
    );
    expect(record.message).toContain("Records and enums");
    const clash = refused(
      state,
      update({
        ...form,
        entries: form.entries.map((e) =>
          e.name === "shout" ? { ...e, alias: "greet" } : e,
        ),
      }),
    );
    expect(clash.fields?.[0]?.field.part).toBe("alias");
    const twice = refused(
      state,
      update({
        ...form,
        entries: [
          ...form.entries,
          { origin: null, name: "whisper", alias: "loud" },
        ],
      }),
    );
    expect(twice.message).toContain("included twice");
    const model = state.model.file("uses.nf");
    const inc = model?.includes[0];
    if (inc?.kind !== "script") throw new Error("no include");
    const pipeline = includeForm(inc.node, inc.target);
    const cleared = refused(state, {
      kind: "updateInclude",
      path: "uses.nf",
      index: 0,
      form: {
        ...pipeline,
        entries: [{ origin: 0, name: "workflow", alias: "" }],
      },
    });
    expect(cleared.fields?.[0]?.field.part).toBe("alias");
    const renamed = accepted(state, {
      kind: "updateInclude",
      path: "uses.nf",
      index: 0,
      form: {
        ...pipeline,
        entries: [{ origin: 0, name: "workflow", alias: "MAIN" }],
      },
    });
    commit(state, renamed);
    expect(texts(state)["uses.nf"]).toContain("workflow as MAIN");
    expect(texts(state)["uses.nf"]).toContain("MAIN()");
  });

  it("F-323 step 3: a registry source can't change", async () => {
    const state = await stateFor({
      "main.nf":
        "include { m } from 'nf-core/fastqc'\ninclude { p } from 'plugin/nf-x'\n\nworkflow {\n    m()\n}\n",
      "modules/nf-core/fastqc/main.nf":
        "process m {\n    script:\n    'x'\n}\n",
      "modules/nf-core/fastqc/meta.yml": "name: fastqc\n",
    });
    const form = formOf(state);
    expect(form.sourceReadOnly).toBe(true);
    const changed = refused(state, update({ ...form, source: "./x.nf" }));
    expect(changed.fields?.[0]?.field.section).toBe("source");
    // its alias stays editable, and its uses follow
    const aliased = accepted(
      state,
      update({ ...form, entries: [{ origin: 0, name: "m", alias: "fastqc" }] }),
    );
    commit(state, aliased);
    expect(texts(state)["main.nf"]).toContain("m as fastqc");
    expect(texts(state)["main.nf"]).toContain("fastqc()");
    // a plugin's entries are read-only
    const plugin = formOf(state, 1);
    const blocked = refused(
      state,
      update({ ...plugin, entries: [{ origin: 0, name: "p", alias: "q" }] }, 1),
    );
    expect(blocked.fields?.[0]?.field.section).toBe("entries");
  });

  it("F-323 step 3 AR-22: an alias change leaves a parameter or closure parameter of the same name alone", async () => {
    const state = await stateFor({
      "lib/samples.nf": LIB,
      "main.nf": `include { shout as loud ; whisper } from './lib/samples.nf'

def twice(loud) {
    return loud + loud
}

def again(xs) {
    return xs.collect { loud -> loud * 2 }
}

def call() {
    return loud('a')
}
`,
    });
    const form = formOf(state);
    const result = accepted(
      state,
      update({
        ...form,
        entries: form.entries.map((e) =>
          e.name === "shout" ? { ...e, alias: "yell" } : e,
        ),
      }),
    );
    commit(state, result);
    const text = texts(state)["main.nf"] ?? "";
    expect(text).toContain("def twice(loud)");
    expect(text).toContain("return loud + loud");
    expect(text).toContain("loud -> loud * 2");
    expect(text).toContain("return yell('a')");
    // the shadowed uses don't keep the entry: only the call does
    const gone = refused(
      state,
      update({
        ...formOf(state),
        entries: formOf(state).entries.filter((e) => e.name !== "shout"),
      }),
    );
    expect(gone.message).toContain("yell is still used on line 12");
  });

  it("F-323 step 3: an unchanged source that is missing or external refuses entry changes; an unparsable target refuses", async () => {
    const state = await stateFor({
      "main.nf":
        "include { a } from './lib/none.nf'\ninclude { b } from '/abs/x.nf'\ninclude { c } from './bad.nf'\n",
      "bad.nf": "def c( {\n",
    });
    for (const index of [0, 1, 2]) {
      const form = formOf(state, index);
      const result = refused(
        state,
        update(
          {
            ...form,
            entries: form.entries.map((e) => ({ ...e, alias: "z" })),
          },
          index,
        ),
      );
      expect(result.fields?.[0]?.field.section).toBe("source");
    }
  });
});
