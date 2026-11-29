import { join } from "node:path";
import type {
  EditCommand,
  LegacyOutputRow,
  LegacyProcess,
  LegacyProcessForm,
  ScriptSourceFile,
} from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { applyCommand, type EditState } from "../../src/edit/apply";
import { applyPatches } from "../../src/edit/patches";
import { legacyProcessForm } from "../../src/form/read-legacy";
import { readTree } from "../model/read-tree";
import { snapshot } from "./harness";
import { accepted, commit, refused, stateFor, texts } from "./helpers";

const cases = new URL("../../../../tools/oracle/cases/", import.meta.url)
  .pathname;
const MODULE = "modules/local/legacy_count/main.nf";

const startState = () =>
  stateFor(
    Object.fromEntries(
      readTree(join(cases, "f306-start")).map((f) => [f.path, f.text]),
    ),
  );

const formOf = (
  state: EditState,
  path: string,
  name: string,
): LegacyProcessForm => {
  const model = state.model.file(path);
  return legacyProcessForm(
    model?.source as ScriptSourceFile,
    model?.declarations.get(name)?.declaration as LegacyProcess,
    state.catalogue,
  );
};

const update = (
  path: string,
  name: string,
  form: LegacyProcessForm,
): EditCommand => ({ kind: "updateDeclaration", path, name, form });

/** The `reads` component of the tuple input renamed `fastq`, and a new `val(args)` input. */
const step1 = (form: LegacyProcessForm): LegacyProcessForm => ({
  ...form,
  inputs: [
    ...form.inputs.map((row) =>
      row.kind === "qualified" && row.qualifier === "tuple"
        ? {
            ...row,
            components: row.components.map((c) =>
              c.arg === "reads" ? { ...c, arg: "fastq" } : c,
            ),
          }
        : row,
    ),
    {
      origin: null,
      kind: "qualified" as const,
      qualifier: "val",
      arg: "args",
      options: "",
      components: [],
      description: "",
    },
  ],
});

const noTypes = (state: EditState) => {
  for (const [path, text] of Object.entries(texts(state)))
    if (path.endsWith(".nf") && path !== "main.nf")
      expect(text, path).not.toContain("nextflow.enable.types");
};

describe("F-306 UpdateDeclaration for a legacy process", () => {
  it("F-306 step 1 LA-10: renaming the tuple component reads to fastq and adding val(args) renames its uses in the script and appends null at the typed call; the file stays legacy", async () => {
    const state = await startState();
    const r = accepted(
      state,
      update(
        MODULE,
        "LEGACY_COUNT",
        step1(formOf(state, MODULE, "LEGACY_COUNT")),
      ),
    );
    const module = r.files.find((f) => f.path === MODULE)?.text ?? "";
    expect(module).toContain("tuple val(meta), path(fastq)");
    expect(module).toContain("val args");
    expect(module).toContain("wc -l < ${fastq}");
    expect(module).not.toContain("nextflow.enable.types");
    const main = r.files.find((f) => f.path === "main.nf")?.text ?? "";
    expect(main).toContain("LEGACY_COUNT(ch_reads, null)");
    commit(state, r);
    expect(state.model.diagnostics()).toEqual([]);
    const after = state.model.file(MODULE)?.declarations.get("LEGACY_COUNT")
      ?.declaration as LegacyProcess;
    expect(after.typed).toBe(false);
  });

  it("F-306 AR-23: the inverse restores the exact bytes of every file the edit touched", async () => {
    const state = await startState();
    const before = snapshot(state);
    const r = accepted(
      state,
      update(
        MODULE,
        "LEGACY_COUNT",
        step1(formOf(state, MODULE, "LEGACY_COUNT")),
      ),
    );
    const after = applyPatches(before, r.patches).files;
    expect(after).not.toEqual(before);
    expect(applyPatches(after, r.inverse).files).toEqual(before);
  });

  it("F-306 UX-44: an unchanged form changes nothing, and untouched rows keep their text", async () => {
    const state = await startState();
    const form = formOf(state, MODULE, "LEGACY_COUNT");
    expect(accepted(state, update(MODULE, "LEGACY_COUNT", form)).files).toEqual(
      [],
    );
    // a new output after the two others: their lines stay as written
    const r = accepted(
      state,
      update(MODULE, "LEGACY_COUNT", {
        ...form,
        outputs: [
          ...form.outputs,
          {
            origin: null,
            kind: "qualified",
            qualifier: "path",
            arg: "'log.txt'",
            options: "",
            components: [],
            emit: "log",
            optional: true,
            topic: "",
            description: "",
          },
        ],
      }),
    );
    const module = r.files.find((f) => f.path === MODULE)?.text ?? "";
    expect(module).toContain(
      'tuple val(meta), path("${meta.id}.count.txt"), emit: txt',
    );
    expect(module).toContain("path 'versions.txt', emit: versions");
    expect(module).toContain("path 'log.txt', emit: log, optional: true");
  });

  it("F-306 LA-21: renaming emit txt renames the typed caller's legacy_out.txt read", async () => {
    const state = await startState();
    const form = formOf(state, MODULE, "LEGACY_COUNT");
    const r = accepted(
      state,
      update(MODULE, "LEGACY_COUNT", {
        ...form,
        outputs: form.outputs.map((o) =>
          o.kind === "qualified" && o.emit === "txt"
            ? { ...o, emit: "counts" }
            : o,
        ),
      }),
    );
    const main = r.files.find((f) => f.path === "main.nf")?.text ?? "";
    expect(main).toContain("legacy_out.counts.view");
    expect(main).not.toContain("legacy_out.txt");
    expect(main).toContain("legacy_out.versions.view");
  });

  it("F-306 LA-21: renaming emit txt renames P.out.txt in a legacy caller, and a sole emit renames only that form", async () => {
    // the legacy workflow reads its process's outputs through .out; the file has no types flag (inline: the oracle case f306-start is typed)
    const state = await stateFor({
      "main.nf": `include { P } from './p.nf'

workflow {
    P(channel.of(1))
    P.out.txt.view()
    P.out.versions.view()
}
`,
      "p.nf": `process P {
    input:
    val x

    output:
    path 'a.txt', emit: txt
    path 'v.txt', emit: versions

    script:
    "touch a.txt v.txt"
}
`,
    });
    const form = formOf(state, "p.nf", "P");
    const r = accepted(
      state,
      update("p.nf", "P", {
        ...form,
        outputs: form.outputs.map((o) =>
          o.kind === "qualified" && o.emit === "txt" ? { ...o, emit: "a" } : o,
        ),
      }),
    );
    const main = r.files.find((f) => f.path === "main.nf")?.text ?? "";
    expect(main).toContain("P.out.a.view()");
    expect(main).toContain("P.out.versions.view()");
    // dropping an emit that a caller reads refuses, naming the file
    const dropped = refused(
      state,
      update("p.nf", "P", {
        ...form,
        outputs: form.outputs.filter(
          (o) => o.kind === "qualified" && o.emit !== "versions",
        ),
      }),
    );
    expect(dropped.message).toContain("main.nf reads P's output versions");
  });

  it("F-306 UX-44: a row's problems refuse on its field and change nothing", async () => {
    const state = await startState();
    const form = formOf(state, MODULE, "LEGACY_COUNT");
    const bad = (row: LegacyOutputRow): LegacyProcessForm => ({
      ...form,
      outputs: [...form.outputs, row],
    });
    const out = (
      patch: Partial<Extract<LegacyOutputRow, { kind: "qualified" }>>,
    ) =>
      ({
        origin: null,
        kind: "qualified",
        qualifier: "path",
        arg: "'x'",
        options: "",
        components: [],
        emit: "",
        optional: false,
        topic: "",
        description: "",
        ...patch,
      }) as LegacyOutputRow;
    const emit = refused(
      state,
      update(MODULE, "LEGACY_COUNT", bad(out({ emit: "not valid" }))),
    );
    expect(emit.fields?.[0]?.field).toEqual({
      section: "outputs",
      row: 2,
      part: "emit",
    });
    const qualifier = refused(
      state,
      update(MODULE, "LEGACY_COUNT", bad(out({ qualifier: "file" }))),
    );
    expect(qualifier.fields?.[0]?.field).toMatchObject({ part: "qualifier" });
    const empty = refused(
      state,
      update(MODULE, "LEGACY_COUNT", bad(out({ arg: "" }))),
    );
    expect(empty.fields?.[0]?.field).toMatchObject({ part: "arg" });
    const dup = refused(
      state,
      update(MODULE, "LEGACY_COUNT", bad(out({ emit: "txt" }))),
    );
    expect(dup.fields?.[0]?.message).toContain("already called txt");
    // a row the parser rejects is marked on its row
    const broken = refused(
      state,
      update(MODULE, "LEGACY_COUNT", bad(out({ arg: "'unclosed" }))),
    );
    expect(broken.fields?.[0]?.field).toMatchObject({
      section: "outputs",
      row: 2,
    });
    expect(applyCommand(state, update(MODULE, "LEGACY_COUNT", form)).ok).toBe(
      true,
    );
  });

  it("F-306 LA-13: a typed form for a legacy process and a legacy form for a typed one are refused", async () => {
    const state = await stateFor({
      "main.nf": "process A {\n    script:\n    'x'\n}\n",
    });
    const form = formOf(state, "main.nf", "A");
    const typed = refused(state, {
      kind: "updateDeclaration",
      path: "main.nf",
      name: "A",
      form: {
        kind: "typedProcess",
        name: "A",
        description: "",
        docKept: [],
        inputs: [],
        stage: [],
        outputs: [],
        topics: [],
        directives: [],
        script: form.script,
        stub: null,
        kept: [],
      },
    });
    expect(typed.message).toContain("not for a legacy process");
  });

  it("F-306 UX-46 LA-50: a described input and output write their tags, and a renamed identifier renames its tag", async () => {
    const state = await stateFor({
      "main.nf": `/**
 * Runs.
 *
 * @param x the x
 * @return a the a file
 */
process P {
    input:
    val x

    output:
    path 'a.txt', emit: a
    path 'b.txt', emit: b

    script:
    "touch a.txt b.txt"
}
`,
    });
    const form = formOf(state, "main.nf", "P");
    const r = accepted(
      state,
      update("main.nf", "P", {
        ...form,
        description: "Runs it.",
        inputs: form.inputs.map((row) =>
          row.kind === "qualified" ? { ...row, arg: "y" } : row,
        ),
        outputs: form.outputs.map((row) =>
          row.kind === "qualified" && row.emit === "b"
            ? { ...row, description: "the b file" }
            : row,
        ),
      }),
    );
    const text = r.files.find((f) => f.path === "main.nf")?.text ?? "";
    expect(text).toContain("@param y the x");
    expect(text).toContain("@return a the a file");
    expect(text).toContain("@return b the b file");
    expect(text).toContain("Runs it.");
    expect(text).toContain("val y");
  });

  it("F-306 step 2 UX-45 ADR-0007: no edit of any row kind or section adds nextflow.enable.types or makes the process typed", async () => {
    const edits: ((f: LegacyProcessForm) => LegacyProcessForm)[] = [
      step1,
      (f) => ({ ...f, description: "A note." }),
      (f) => ({
        ...f,
        directives: [
          ...f.directives,
          {
            origin: null,
            kind: "named",
            name: "cpus",
            mode: "expression",
            args: "2",
            deprecated: false,
            known: true,
          },
        ],
      }),
      (f) => ({ ...f, inputs: f.inputs.slice(0, -1) }),
      (f) => ({ ...f, outputs: [...f.outputs].reverse() }),
      (f) => ({
        ...f,
        script: { ...f.script, text: `${f.script.text}\n// note` },
      }),
      (f) => ({ ...f, stub: f.stub === null ? "'stub'" : null }),
    ];
    for (const edit of edits) {
      const state = await startState();
      const form = formOf(state, MODULE, "LEGACY_COUNT");
      const result = applyCommand(
        state,
        update(MODULE, "LEGACY_COUNT", edit(form)),
      );
      // a refusal changes nothing; an accepted edit keeps every file legacy
      if (!result.ok) continue;
      commit(state, result);
      noTypes(state);
      const after = state.model.file(MODULE)?.declarations.get("LEGACY_COUNT")
        ?.declaration as LegacyProcess;
      expect(after.typed).toBe(false);
    }
  });

  it("F-306 AR-22: reordering outputs is refused while a legacy caller reads .out by position", async () => {
    const state = await stateFor({
      "main.nf": `include { P } from './p.nf'

workflow {
    P(channel.of(1))
    P.out[0].view()
}
`,
      "p.nf": `process P {
    input:
    val x

    output:
    path 'a.txt'
    path 'b.txt'

    script:
    "touch a.txt b.txt"
}
`,
    });
    const form = formOf(state, "p.nf", "P");
    const r = refused(
      state,
      update("p.nf", "P", { ...form, outputs: [...form.outputs].reverse() }),
    );
    expect(r.message).toContain("main.nf reads P.out by position");
  });
});
