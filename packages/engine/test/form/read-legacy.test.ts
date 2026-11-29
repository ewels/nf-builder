import type { LegacyProcess, ScriptSourceFile } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { createEditState } from "../../src/edit/apply";
import { legacyInputName, legacyProcessForm } from "../../src/form/read-legacy";
import { formChoices } from "../../src/form/read-process";
import { version } from "../edit/helpers";

const COUNT = `/**
 * Counts reads.
 *
 * @param args the arguments
 * @return txt the count file
 */
process LEGACY_COUNT {
    tag "\${meta.id}"
    cpus 2

    input:
    tuple val(meta), path(reads)
    val args

    output:
    tuple val(meta), path("\${meta.id}.count.txt"), emit: txt
    path 'versions.txt', emit: versions, optional: true

    when:
    task.ext.when == null || task.ext.when

    script:
    """
    wc -l < \${reads} > \${meta.id}.count.txt
    """

    stub:
    """
    touch \${meta.id}.count.txt
    """
}
`;

const ODD = `process ODD {
    input:
    path x, stageAs: 'y*'
    path(z, arity: '1', stageAs: 'z*')
    file old
    each v
    each path(w)
    bogus thing
    stdin

    output:
    val x, topic: foo
    stdout
    path "*.txt"
    eval 'tool --version'

    script:
    "echo"
}
`;

const load = async (text: string, name: string) => {
  const state = await createEditState(version, [{ path: "main.nf", text }]);
  const file = state.model.file("main.nf")?.source as ScriptSourceFile;
  const declaration = state.model.file("main.nf")?.declarations.get(name)
    ?.declaration as LegacyProcess;
  return { state, file, declaration };
};

describe("F-306 read legacy process", () => {
  it("F-306 UX-41 LA-21: LEGACY_COUNT reads as a tuple input and a val input, and two outputs with emit txt and versions", async () => {
    const { state, file, declaration } = await load(COUNT, "LEGACY_COUNT");
    const form = legacyProcessForm(file, declaration, state.catalogue);
    expect(form.kind).toBe("legacyProcess");
    expect(form.name).toBe("LEGACY_COUNT");
    expect(form.description).toBe("Counts reads.");
    expect(form.docKept).toEqual([]);
    expect(form.inputs).toEqual([
      {
        origin: 0,
        kind: "qualified",
        qualifier: "tuple",
        arg: "",
        options: "",
        components: [
          { qualifier: "val", arg: "meta", options: "" },
          { qualifier: "path", arg: "reads", options: "" },
        ],
        description: "",
      },
      {
        origin: 1,
        kind: "qualified",
        qualifier: "val",
        arg: "args",
        options: "",
        components: [],
        description: "the arguments",
      },
    ]);
    expect(form.outputs).toEqual([
      {
        origin: 0,
        kind: "qualified",
        qualifier: "tuple",
        arg: "",
        options: "",
        components: [
          { qualifier: "val", arg: "meta", options: "" },
          { qualifier: "path", arg: '"${meta.id}.count.txt"', options: "" },
        ],
        emit: "txt",
        optional: false,
        topic: "",
        description: "the count file",
      },
      {
        origin: 1,
        kind: "qualified",
        qualifier: "path",
        arg: "'versions.txt'",
        options: "",
        components: [],
        emit: "versions",
        optional: true,
        topic: "",
        description: "",
      },
    ]);
    expect(form.directives.map((d) => d.kind === "named" && d.name)).toEqual([
      "tag",
      "cpus",
    ]);
    expect(form.kept).toEqual(["when: section"]);
    expect(form.script.label).toBe("script");
    expect(form.script.text).toContain("wc -l");
    expect(form.stub).toContain("touch");
  });

  it("F-306: a named option stays in options, `each` keeps its inner qualifier, and deprecated, unknown and unparseable rows are code rows", async () => {
    const { state, file, declaration } = await load(ODD, "ODD");
    const form = legacyProcessForm(file, declaration, state.catalogue);
    expect(form.inputs[0]).toMatchObject({
      kind: "qualified",
      qualifier: "path",
      arg: "x",
      options: "stageAs: 'y*'",
    });
    expect(form.inputs[1]).toMatchObject({
      qualifier: "path",
      arg: "z",
      options: "arity: '1', stageAs: 'z*'",
    });
    // deprecated `file` and an unknown qualifier are kept as written
    expect(form.inputs[2]).toEqual({
      origin: 2,
      kind: "code",
      text: "file old",
    });
    expect(form.inputs[3]).toMatchObject({ qualifier: "each", arg: "v" });
    expect(form.inputs[4]).toMatchObject({ qualifier: "each", arg: "path(w)" });
    expect(form.inputs[5]).toEqual({
      origin: 5,
      kind: "code",
      text: "bogus thing",
    });
    expect(form.inputs[6]).toMatchObject({
      qualifier: "stdin",
      arg: "",
      options: "",
    });
    expect(form.outputs[0]).toMatchObject({
      qualifier: "val",
      arg: "x",
      topic: "foo",
      emit: "",
      optional: false,
    });
    expect(form.outputs[1]).toMatchObject({ qualifier: "stdout", arg: "" });
    expect(form.outputs[2]).toMatchObject({
      qualifier: "path",
      arg: '"*.txt"',
    });
    expect(form.outputs[3]).toMatchObject({
      qualifier: "eval",
      arg: "'tool --version'",
    });
  });

  it("F-306 LA-50: a line that declares one identifier is described by its @param; the tags of tuple components and of nothing are kept", async () => {
    const { state, file, declaration } = await load(
      `/**
 * Runs.
 *
 * @param meta the meta map
 * @param x the x
 * @param gone nothing declares this
 */
process P {
    input:
    tuple val(meta), path(reads)
    val x
    each path(w)

    output:
    path 'a', emit: a

    script:
    "echo"
}
`,
      "P",
    );
    const form = legacyProcessForm(file, declaration, state.catalogue);
    expect(
      form.inputs.map((r) => r.kind === "qualified" && r.description),
    ).toEqual(["", "the x", ""]);
    expect(form.docKept).toEqual([
      "@param meta the meta map",
      "@param gone nothing declares this",
    ]);
    expect(
      form.inputs.map((r) =>
        r.kind === "qualified" ? legacyInputName(r) : "",
      ),
    ).toEqual(["", "x", "w"]);
  });

  it("F-306 UX-41: the choices list the catalogue's qualifiers without the deprecated ones", async () => {
    const { state } = await load(COUNT, "LEGACY_COUNT");
    const choices = formChoices(state.catalogue, {
      valueKind: () => "string",
    } as never);
    expect(choices.qualifiers?.inputs).toEqual([
      "each",
      "env",
      "path",
      "stdin",
      "tuple",
      "val",
    ]);
    expect(choices.qualifiers?.outputs).toEqual([
      "env",
      "eval",
      "path",
      "stdout",
      "tuple",
      "val",
    ]);
  });

  it("F-306 UX-45 LA-50: an env line declares no name, bare or quoted", () => {
    for (const arg of ["FOO", "'FOO'"])
      expect(legacyInputName({ qualifier: "env", arg, components: [] })).toBe(
        "",
      );
    expect(
      legacyInputName({
        qualifier: "tuple",
        arg: "",
        components: [{ qualifier: "env", arg: "FOO", options: "" }],
      }),
    ).toBe("");
  });
});
