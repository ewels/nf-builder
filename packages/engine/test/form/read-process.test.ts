import type {
  OutputRow,
  ScriptSourceFile,
  TypedProcess,
} from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { createEditState } from "../../src/edit/apply";
import { keptOutput } from "../../src/form/kept-output";
import { formChoices, processForm } from "../../src/form/read-process";
import { installedPacks } from "../../src/packs";
import { version } from "../edit/helpers";

const ALL = `nextflow.enable.types = true

/**
 * Aligns reads.
 *
 * @param reads the reads
 */
process ALIGN {
    cpus 2
    // keep this
    storeDir 'cache'

    input:
    reads: Path
    index: String?
    record(a: String, b: Path)

    stage:
    env 'FOO', index

    output:
    bam: Path = file('out.bam')
    versions: String = eval('tool --version')

    topic:
    eval('tool --version') >> 'versions'
    reads >> 'tmp' + index

    when:
    true

    script:
    """
    align \${reads} > out.bam
    """

    stub:
    """
    touch out.bam
    """
}
`;

const load = async () => {
  const state = await createEditState(version, [
    { path: "main.nf", text: ALL },
  ]);
  const file = state.model.file("main.nf")?.source as ScriptSourceFile;
  const declaration = state.model.file("main.nf")?.declarations.get("ALIGN")
    ?.declaration as TypedProcess;
  return { state, file, declaration };
};

describe("F-303 read process", () => {
  it("F-303 UX-41: the form of a typed process lists name, description, inputs, stage, outputs, topics, directives, script and stub in source order", async () => {
    const { state, file, declaration } = await load();
    const form = processForm(file, declaration, state.catalogue);
    expect(form.name).toBe("ALIGN");
    expect(form.description).toBe("Aligns reads.");
    expect(form.docKept).toEqual([]);
    expect(form.inputs.slice(0, 2)).toEqual([
      {
        origin: 0,
        kind: "named",
        name: "reads",
        type: "Path",
        nullable: false,
        description: "the reads",
      },
      {
        origin: 1,
        kind: "named",
        name: "index",
        type: "String",
        nullable: true,
        description: "",
      },
    ]);
    expect(form.stage).toEqual([
      { origin: 0, directive: "env", args: "'FOO', index" },
    ]);
    expect(form.outputs).toEqual([
      {
        origin: 0,
        name: "bam",
        type: "Path",
        mode: "file",
        value: "out.bam",
        description: "",
      },
      {
        origin: 1,
        name: "versions",
        type: "String",
        mode: "expression",
        value: "eval('tool --version')",
        description: "",
      },
    ]);
    expect(form.directives[0]).toEqual({
      origin: 0,
      kind: "named",
      name: "cpus",
      mode: "expression",
      args: "2",
      deprecated: false,
      known: true,
    });
    expect(form.script.label).toBe("script");
    expect(form.script.text).toBe('"""\nalign ${reads} > out.bam\n"""');
    expect(form.stub).toBe('"""\ntouch out.bam\n"""');
  });

  it("F-303 UX-41: a record input is a row of fields; non-string topics and when: are kept as code rows or notes", async () => {
    const { state, file, declaration } = await load();
    const form = processForm(file, declaration, state.catalogue);
    expect(form.inputs[2]).toEqual({
      origin: 2,
      kind: "record",
      fields: [
        {
          origin: 0,
          name: "a",
          type: "String",
          nullable: false,
          description: "",
        },
        {
          origin: 1,
          name: "b",
          type: "Path",
          nullable: false,
          description: "",
        },
      ],
      description: "",
    });
    expect(form.topics).toEqual([
      {
        origin: 0,
        kind: "emit",
        mode: "expression",
        value: "eval('tool --version')",
        topic: "versions",
      },
      { origin: 1, kind: "code", text: "reads >> 'tmp' + index" },
    ]);
    expect(form.directives.map((d) => d.kind)).toEqual(["named", "named"]);
    expect(form.directives[1]).toMatchObject({
      name: "storeDir",
      deprecated: true,
      known: true,
    });
    expect(form.kept).toEqual(["when: section"]);
  });

  it("F-311 UX-46 LA-51: each named input and output carries its description from tags or from lists; docKept holds unknown tags, orphan tags and the tags of record and tuple inputs", async () => {
    const tagged = `nextflow.enable.types = true

/**
 * Describes things.
 *
 * @param name Who to greet,
 *   by name
 * @param meta The sample
 * @param gone Not an input
 * @since 1.0
 * @return text The greeting file
 */
process TAGGED {
    input:
    name: String
    tuple(meta: Map, reads: Path)

    output:
    text: Path = file('a.txt')
    log: Path = file('b.txt')

    script:
    'x'
}

/**
 * Counts.
 *
 * Inputs:
 *   - n: how many
 * Outputs:
 *   - count: the count
 */
process LISTED {
    input:
    n: Integer

    output:
    count: Path = file('c.txt')

    script:
    'y'
}
`;
    const state = await createEditState(version, [
      { path: "t.nf", text: tagged },
    ]);
    const file = state.model.file("t.nf")?.source as ScriptSourceFile;
    const read = (name: string) =>
      processForm(
        file,
        state.model.file("t.nf")?.declarations.get(name)
          ?.declaration as TypedProcess,
        state.catalogue,
      );
    const a = read("TAGGED");
    expect(a.description).toBe("Describes things.");
    expect(a.inputs[0]).toMatchObject({
      name: "name",
      description: "Who to greet, by name",
    });
    expect(a.outputs.map((o) => o.description)).toEqual([
      "The greeting file",
      "",
    ]);
    expect(a.docKept).toEqual([
      "@param meta The sample",
      "@param gone Not an input",
      "@since 1.0",
    ]);
    const b = read("LISTED");
    expect(b.inputs[0]).toMatchObject({ description: "how many" });
    expect(b.outputs[0]).toMatchObject({ description: "the count" });
    expect(b.docKept).toEqual([]);
  });

  it("F-303 step 3 UX-41 LA-34: directive choices are every non-deprecated catalogue directive; storeDir isn't one", async () => {
    const { state } = await load();
    const pack = installedPacks.find((p) => p.version === version);
    const rules = await pack?.loadConfigRules();
    if (!rules) throw new Error("no rules");
    const choices = formChoices(state.catalogue, rules);
    const expected = state.catalogue.directives
      .filter((d) => !d.deprecated)
      .map((d) => d.name)
      .sort();
    expect(choices.directives.map((d) => d.name)).toEqual(expected);
    expect(choices.directives.map((d) => d.name)).not.toContain("storeDir");
    expect(choices.stage.map((s) => s.name)).toEqual([
      "env",
      "stageAs",
      "stdin",
    ]);
    expect(choices.types).toContain("Duration");
    expect(choices.types).toContain("Path");
    expect(choices.types.some((t) => t.startsWith("shim."))).toBe(false);
  });

  it("F-303 UX-41: type suggestions include the documented standard types the generated catalogue lacks", async () => {
    const { state } = await load();
    const pack = installedPacks.find((p) => p.version === version);
    const rules = await pack?.loadConfigRules();
    if (!rules) throw new Error("no rules");
    const { types } = formChoices(
      state.catalogue,
      rules,
      [],
      pack?.standardTypes,
    );
    for (const name of ["Boolean", "Record", "Tuple"])
      expect(types).toContain(name);
    expect(types.filter((t) => t === "Boolean")).toHaveLength(1);
  });

  it("F-303 UX-41: the type suggestions include VersionNumber once", async () => {
    const { state } = await load();
    const pack = installedPacks.find((p) => p.version === version);
    const rules = await pack?.loadConfigRules();
    if (!rules) throw new Error("no rules");
    const { types } = formChoices(
      state.catalogue,
      rules,
      [],
      pack?.standardTypes,
    );
    expect(types.filter((t) => t === "VersionNumber")).toHaveLength(1);
  });

  it("F-303 UX-41: each directive choice's kind and default come from its catalogue type", async () => {
    const { state } = await load();
    const pack = installedPacks.find((p) => p.version === version);
    const rules = await pack?.loadConfigRules();
    if (!rules) throw new Error("no rules");
    const by = new Map(
      formChoices(state.catalogue, rules).directives.map((d) => [d.name, d]),
    );
    const of = (n: string) => [by.get(n)?.kind, by.get(n)?.defaultArgs];
    expect(of("cpus")).toEqual(["integer", "1"]);
    expect(of("memory")).toEqual(["memory", "1.GB"]);
    expect(of("time")).toEqual(["duration", "1.h"]);
    expect(of("debug")).toEqual(["boolean", "true"]);
    expect(of("container")).toEqual(["string", ""]);
  });
});

describe("F-710 keptOutput", () => {
  const source = (output: string): string => `nextflow.enable.types = true

process P {
    output:
${output}

    script:
    ""
}
`;
  const outputs = async (output: string) => {
    const state = await createEditState(version, [
      { path: "main.nf", text: source(output) },
    ]);
    const file = state.model.file("main.nf")?.source as ScriptSourceFile;
    const declaration = state.model.file("main.nf")?.declarations.get("P")
      ?.declaration as TypedProcess;
    return processForm(file, declaration, state.catalogue).outputs;
  };

  it("F-710 step 3 UX-41: an unnamed record(...) output is edited field by field; tuple(...) is kept as written; named outputs and file(...) outputs are not", async () => {
    const [record] = await outputs(
      "    record(\n        id: id,\n        reports: files('*.html'),\n    )",
    );
    expect(keptOutput(record as OutputRow)).toBeNull();
    expect((record as OutputRow).fields).toEqual([
      { name: "id", mode: "expression", value: "id" },
      { name: "reports", mode: "files", value: "*.html" },
    ]);
    const [tuple] = await outputs("    tuple('a', file('b.txt'))");
    expect(keptOutput(tuple as OutputRow)).toBe("tuple('a', file('b.txt'))");
    const [file] = await outputs("    file('x.txt')");
    expect(keptOutput(file as OutputRow)).toBeNull();
    const [named] = await outputs("    x: Path = file('x.txt')");
    expect(keptOutput(named as OutputRow)).toBeNull();
    expect(
      keptOutput({
        origin: null,
        name: "",
        type: "",
        mode: "expression",
        value: "record  (a: 1)",
        description: "",
      }),
    ).toBe("record  (a: 1)");
    expect(
      keptOutput({
        origin: null,
        name: "",
        type: "",
        mode: "file",
        value: "record(a: 1)",
        description: "",
      }),
    ).toBeNull();
  });
});
