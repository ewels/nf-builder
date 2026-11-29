import { join } from "node:path";
import type {
  EditCommand,
  ScriptSourceFile,
  WorkflowDef,
  WorkflowForm,
} from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import type { EditState } from "../../src/edit/apply";
import { applyPatches } from "../../src/edit/patches";
import { workflowForm } from "../../src/form/read-workflow";
import { readTree } from "../model/read-tree";
import { accepted, commit, refused, stateFor, texts } from "./helpers";

const cases = new URL("../../../../tools/oracle/cases/", import.meta.url)
  .pathname;
const tree = (name: string) =>
  Object.fromEntries(readTree(join(cases, name)).map((f) => [f.path, f.text]));

const ALIGN = "subworkflows/local/align/main.nf";
const SORT = "subworkflows/local/sort/main.nf";

const formOf = (state: EditState, path: string, name: string): WorkflowForm => {
  const model = state.model.file(path);
  return workflowForm(
    model?.source as ScriptSourceFile,
    model?.declarations.get(name)?.declaration as WorkflowDef,
  );
};

const update = (
  path: string,
  name: string,
  form: WorkflowForm,
): EditCommand => ({ kind: "updateDeclaration", path, name, form });

/** The files an accepted command changes, by path. */
const changed = (r: {
  files: readonly { path: string; text: string | null }[];
}) => Object.fromEntries(r.files.map((f) => [f.path, f.text]));

describe("F-316 UpdateDeclaration on a workflow", () => {
  it("F-316 step 1 UX-51 AR-23: removing ALIGN's take index drops the second argument at both call sites in one patch set; the inverse restores bytes", async () => {
    const files = tree("f316-start");
    const state = await stateFor(files);
    const form = formOf(state, ALIGN, "ALIGN");
    expect(form.takes.map((t) => t.name)).toEqual(["reads", "index"]);
    const result = accepted(
      state,
      update(ALIGN, "ALIGN", {
        ...form,
        takes: form.takes.filter((t) => t.name !== "index"),
      }),
    );
    expect(Object.keys(changed(result)).sort()).toEqual(
      [ALIGN, "main.nf"].sort(),
    );
    commit(state, result);
    // the same as the start tree without the take (the f307 tree)
    expect(texts(state)["main.nf"]).toContain("ALIGN(reads)");
    expect(texts(state)["main.nf"]).toContain("MAP(reads)");
    expect(texts(state)["main.nf"]).not.toContain("reads, reads");
    expect(texts(state)[ALIGN]).not.toContain("index");
    // AR-23: the inverse patches restore every byte
    const back = applyPatches(
      new Map(Object.entries(texts(state))),
      result.inverse,
    );
    expect(Object.fromEntries(back.files)).toEqual(files);
  });

  it("F-316 UX-51: removing a take that main or emit still reads is refused on the takes section", async () => {
    const state = await stateFor(tree("f316-start"));
    const form = formOf(state, ALIGN, "ALIGN");
    const r = refused(
      state,
      update(ALIGN, "ALIGN", {
        ...form,
        takes: form.takes.filter((t) => t.name !== "reads"),
      }),
    );
    expect(r.message).toContain("reads is still used in ALIGN");
    expect(r.message).toContain("Disconnect its uses first");
    expect(r.fields?.[0]?.field.section).toBe("takes");
  });

  it("F-316 UX-51: a take renamed in the form is renamed where the body reads it", async () => {
    const state = await stateFor(tree("f316-start"));
    const form = formOf(state, ALIGN, "ALIGN");
    const result = accepted(
      state,
      update(ALIGN, "ALIGN", {
        ...form,
        takes: form.takes.map((t) =>
          t.name === "reads" ? { ...t, name: "fastq" } : t,
        ),
      }),
    );
    const text = changed(result)[ALIGN] as string;
    expect(text).toContain("fastq: Channel<String>");
    expect(text).toContain("SORT(fastq).sorted");
    expect(text).not.toContain("reads");
  });

  it("F-316 step 2 UX-51: renaming SORT's emit sorted to upper renames SORT(reads).sorted in ALIGN", async () => {
    const state = await stateFor(tree("f307-workflow-tabs"));
    const form = formOf(state, SORT, "SORT");
    const result = accepted(
      state,
      update(SORT, "SORT", {
        ...form,
        emits: form.emits.map((e) =>
          e.kind === "named" && e.name === "sorted"
            ? { ...e, name: "upper" }
            : e,
        ),
      }),
    );
    const out = changed(result);
    expect(Object.keys(out).sort()).toEqual([ALIGN, SORT].sort());
    expect(out[SORT]).toContain("upper: Channel<String> = sorted");
    expect(out[ALIGN]).toContain("sorted = SORT(reads).upper");
  });

  it("F-316 UX-51 ADR-0068: removing report leaves one emit and rewrites typed readers of sorted to the call result; a caller reading report refuses naming the file", async () => {
    const state = await stateFor(tree("f307-workflow-tabs"));
    const form = formOf(state, SORT, "SORT");
    const withoutReport = {
      ...form,
      emits: form.emits.filter(
        (e) => e.kind !== "named" || e.name !== "report",
      ),
    };
    const result = accepted(state, update(SORT, "SORT", withoutReport));
    const out = changed(result);
    expect(out[SORT]).not.toContain("report:");
    expect(out[ALIGN]).toContain("sorted = SORT(reads)\n");
    expect(out[ALIGN]).not.toContain("SORT(reads).sorted");

    const files = tree("f307-workflow-tabs");
    files[ALIGN] = (files[ALIGN] as string).replace(
      "SORT(reads).sorted",
      "SORT(reads).report",
    );
    const reads = await stateFor(files);
    const r = refused(reads, update(SORT, "SORT", withoutReport));
    expect(r.message).toContain(ALIGN);
    expect(r.message).toContain("report");
  });

  it("F-316 UX-51: removing the last emit is refused when take has nothing after it", async () => {
    const state = await stateFor({
      "w.nf":
        "nextflow.enable.types = true\n\nworkflow W {\n    take:\n    x: Channel<String>\n\n    emit:\n    y: Channel<String> = x\n}\n",
    });
    const form = formOf(state, "w.nf", "W");
    const r = refused(state, update("w.nf", "W", { ...form, emits: [] }));
    expect(r.message).toContain("needs a step or an emit");
  });

  const DOC =
    "nextflow.enable.types = true\n\n/**\n * Sorts.\n *\n * @param reads The reads\n * @param extra Unused\n * @return sorted The sorted reads\n * @return report The report\n */\nworkflow W {\n    take:\n    reads: Channel<String>\n    extra: Channel<String>\n\n    main:\n    s = reads.map { r -> r }\n    rep = reads.map { r -> r }\n\n    emit:\n    sorted: Channel<String> = s\n    report: Channel<String> = rep\n}\n";

  it("F-316 LA-52: take and emit renames and removals keep @param and @return in step", async () => {
    const state = await stateFor({ "w.nf": DOC });
    const form = formOf(state, "w.nf", "W");
    expect(form.takes.map((t) => t.description)).toEqual([
      "The reads",
      "Unused",
    ]);
    expect(
      form.emits.map((e) => (e.kind === "named" ? e.description : "")),
    ).toEqual(["The sorted reads", "The report"]);
    const result = accepted(
      state,
      update("w.nf", "W", {
        ...form,
        takes: form.takes
          .filter((t) => t.name !== "extra")
          .map((t) => (t.name === "reads" ? { ...t, name: "fastq" } : t)),
        emits: form.emits
          .filter((e) => e.kind !== "named" || e.name !== "report")
          .map((e) =>
            e.kind === "named" && e.name === "sorted"
              ? { ...e, name: "ordered" }
              : e,
          ),
      }),
    );
    const text = changed(result)["w.nf"] as string;
    expect(text).toContain("@param fastq The reads");
    expect(text).not.toContain("@param extra");
    expect(text).toContain("@return ordered The sorted reads");
    expect(text).not.toContain("@return report");
    expect(text).toContain("Sorts.");
  });

  it("F-316 UX-46 LA-50: take and emit descriptions are written as tags", async () => {
    const state = await stateFor({
      "w.nf":
        "nextflow.enable.types = true\n\nworkflow W {\n    take:\n    reads: Channel<String>\n\n    main:\n    s = reads.map { r -> r }\n\n    emit:\n    out: Channel<String> = s\n}\n",
    });
    const form = formOf(state, "w.nf", "W");
    const result = accepted(
      state,
      update("w.nf", "W", {
        ...form,
        description: "Passes reads through.",
        takes: form.takes.map((t) => ({ ...t, description: "The reads" })),
        emits: form.emits.map((e) =>
          e.kind === "named" ? { ...e, description: "The same reads" } : e,
        ),
      }),
    );
    const text = changed(result)["w.nf"] as string;
    expect(text).toContain(
      "/**\n * Passes reads through.\n *\n * @param reads The reads\n * @return out The same reads\n */\nworkflow W {",
    );
    const bad = refused(
      state,
      update("w.nf", "W", {
        ...form,
        takes: form.takes.map((t) => ({ ...t, description: "x */ y" })),
      }),
    );
    expect(bad.fields?.[0]?.field).toEqual({
      section: "takes",
      row: 0,
      part: "description",
    });
  });

  it("F-316 UX-51: rows added in the form follow AddTake and AddEmit (a take is unfed, a second emit is refused, log is refused)", async () => {
    const state = await stateFor(tree("f307-workflow-tabs"));
    const form = formOf(state, ALIGN, "ALIGN");
    const added = accepted(
      state,
      update(ALIGN, "ALIGN", {
        ...form,
        takes: [
          ...form.takes,
          {
            origin: null,
            name: "index",
            type: "Channel<String>",
            description: "",
          },
        ],
      }),
    );
    const out = changed(added);
    expect(out[ALIGN]).toContain("index: Channel<String>");
    // the calls keep one argument: lint then reports the arity, as after AddTake
    expect(out["main.nf"]).toBeUndefined();

    const sort = formOf(state, SORT, "SORT");
    const newEmit = (name: string) => ({
      origin: null,
      kind: "named" as const,
      name,
      type: "Channel<String>",
      value: null,
      description: "",
    });
    const log = refused(
      state,
      update(SORT, "SORT", { ...sort, emits: [...sort.emits, newEmit("log")] }),
    );
    expect(log.message).toContain("log");
    // a take needs a type in a typed workflow, and a valid name
    refused(
      state,
      update(ALIGN, "ALIGN", {
        ...form,
        takes: [
          ...form.takes,
          { origin: null, name: "x", type: "", description: "" },
        ],
      }),
    );
    refused(
      state,
      update(ALIGN, "ALIGN", {
        ...form,
        takes: [
          ...form.takes,
          {
            origin: null,
            name: "1x",
            type: "Channel<String>",
            description: "",
          },
        ],
      }),
    );

    // a workflow with exactly one emit refuses a second
    const one = await stateFor(tree("f316-start"));
    const align = formOf(one, ALIGN, "ALIGN");
    const second = refused(
      one,
      update(ALIGN, "ALIGN", {
        ...align,
        emits: [...align.emits, newEmit("extra")],
      }),
    );
    expect(second.message).toContain("only emit");
  });

  it("F-316 UX-51: a new emit is written = null", async () => {
    const state = await stateFor({
      "w.nf":
        "nextflow.enable.types = true\n\nworkflow W {\n    take:\n    reads: Channel<String>\n\n    main:\n    reads.view()\n}\n",
    });
    const form = formOf(state, "w.nf", "W");
    const result = accepted(
      state,
      update("w.nf", "W", {
        ...form,
        emits: [
          {
            origin: null,
            kind: "named",
            name: "out",
            type: "Channel<String>",
            value: null,
            description: "",
          },
        ],
      }),
    );
    expect(changed(result)["w.nf"]).toContain(
      "emit:\n    out: Channel<String> = null",
    );
  });

  it("F-316 AR-22: other declarations and files are unchanged", async () => {
    const state = await stateFor(tree("f307-workflow-tabs"));
    const form = formOf(state, SORT, "SORT");
    const result = accepted(
      state,
      update(SORT, "SORT", {
        ...form,
        emits: form.emits.map((e) =>
          e.kind === "named" && e.name === "report"
            ? { ...e, name: "summary" }
            : e,
        ),
      }),
    );
    // nothing reads report: only SORT's own file changes, and only its emit line
    expect(Object.keys(changed(result))).toEqual([SORT]);
    const was = (tree("f307-workflow-tabs")[SORT] as string).split("\n");
    const now = (changed(result)[SORT] as string).split("\n");
    expect(now.filter((l, i) => l !== was[i])).toEqual([
      "    summary: Channel<String> = report",
    ]);
  });

  it("F-316 LA-10: a legacy workflow's rows have no types, and a type on a legacy row is refused", async () => {
    const state = await stateFor({
      "w.nf":
        "workflow W {\n    take:\n    reads\n\n    main:\n    s = reads.map { r -> r }\n\n    emit:\n    out = s\n    more = s\n}\n",
    });
    const form = formOf(state, "w.nf", "W");
    expect(form.typed).toBe(false);
    expect(form.takes[0]).toMatchObject({ name: "reads", type: "" });
    const r = refused(
      state,
      update("w.nf", "W", {
        ...form,
        takes: form.takes.map((t) => ({ ...t, type: "Channel<String>" })),
      }),
    );
    expect(r.message).toContain("legacy workflow");
    const ok = accepted(
      state,
      update("w.nf", "W", {
        ...form,
        emits: form.emits.map((e) =>
          e.kind === "named" && e.name === "out" ? { ...e, name: "first" } : e,
        ),
      }),
    );
    expect(changed(ok)["w.nf"]).toContain("first = s");
  });

  it("F-316 UX-51: removing the only emit is accepted when no caller uses the result", async () => {
    const state = await stateFor({
      "w.nf":
        "nextflow.enable.types = true\n\nworkflow W {\n    take:\n    x: Channel<String>\n\n    main:\n    x.view()\n\n    emit:\n    y: Channel<String> = x\n}\n",
      "main.nf":
        "nextflow.enable.types = true\n\ninclude { W } from './w.nf'\n\nworkflow {\n    W(channel.of('a'))\n}\n",
    });
    const form = formOf(state, "w.nf", "W");
    const result = accepted(state, update("w.nf", "W", { ...form, emits: [] }));
    expect(changed(result)["w.nf"]).not.toContain("emit:");
  });

  it("F-316 UX-51 ADR-0068: removing an emit while renaming the one left collapses typed readers and renames legacy ones", async () => {
    const state = await stateFor({
      "w.nf":
        "nextflow.enable.types = true\n\nworkflow W {\n    take:\n    x: Channel<String>\n\n    emit:\n    a: Channel<String> = x\n    b: Channel<String> = x\n}\n",
      "main.nf":
        "nextflow.enable.types = true\n\ninclude { W } from './w.nf'\n\nworkflow {\n    r = W(channel.of('a'))\n    r.a.view()\n}\n",
      "old.nf":
        "include { W } from './w.nf'\n\nworkflow {\n    W(channel.of('e'))\n    W.out.a.view()\n}\n",
    });
    const form = formOf(state, "w.nf", "W");
    const result = accepted(
      state,
      update("w.nf", "W", {
        ...form,
        emits: form.emits
          .filter((e) => e.kind !== "named" || e.name !== "b")
          .map((e) =>
            e.kind === "named" && e.name === "a" ? { ...e, name: "only" } : e,
          ),
      }),
    );
    const out = changed(result);
    expect(out["main.nf"]).toContain("r.view()");
    expect(out["main.nf"]).not.toContain("r.a");
    expect(out["old.nf"]).toContain("W.out.only.view()");
  });

  it("F-316 UX-51 AR-23: swapping takes writes null for an interior hole, so a call that passed one argument keeps its wiring", async () => {
    const state = await stateFor({
      "w.nf":
        "nextflow.enable.types = true\n\nworkflow W {\n    take:\n    a: Channel<String>\n    b: Channel<String>\n\n    main:\n    a.view()\n    b.view()\n}\n",
      "main.nf":
        "nextflow.enable.types = true\n\ninclude { W } from './w.nf'\n\nworkflow {\n    ch = channel.of('x')\n    W(ch)\n    W(ch, ch)\n}\n",
    });
    const form = formOf(state, "w.nf", "W");
    const result = accepted(
      state,
      update("w.nf", "W", { ...form, takes: [...form.takes].reverse() }),
    );
    const main = changed(result)["main.nf"] as string;
    expect(main).toContain("W(null, ch)");
    expect(main).toContain("W(ch, ch)");
  });

  it("F-316 UX-51 ADR-0078: removing the last emit is refused while a legacy caller reads W.out", async () => {
    const state = await stateFor({
      "w.nf":
        "workflow W {\n    take:\n    x\n\n    main:\n    x.view()\n\n    emit:\n    y = x\n}\n",
      "old.nf":
        "include { W } from './w.nf'\n\nworkflow {\n    W(channel.of('a'))\n    W.out.view()\n}\n",
    });
    const form = formOf(state, "w.nf", "W");
    const r = refused(state, update("w.nf", "W", { ...form, emits: [] }));
    expect(r.message).toContain("old.nf");
  });

  it("F-316 UX-51 ADR-0078: removing an emit is refused while a legacy caller reads W.out by position", async () => {
    const state = await stateFor({
      "w.nf":
        "workflow W {\n    take:\n    x\n\n    main:\n    x.view()\n\n    emit:\n    a = x\n    b = x\n}\n",
      "old.nf":
        "include { W } from './w.nf'\n\nworkflow {\n    W(channel.of('a'))\n    W.out[1].view()\n}\n",
    });
    const form = formOf(state, "w.nf", "W");
    const r = refused(
      state,
      update("w.nf", "W", { ...form, emits: form.emits.slice(1) }),
    );
    expect(r.message).toContain("by position");
  });

  it("F-316 UX-51: renaming a take that a pass-through emit names keeps the emit's name and points it at the new take", async () => {
    const state = await stateFor({
      "w.nf":
        "nextflow.enable.types = true\n\nworkflow W {\n    take:\n    reads: Channel<String>\n\n    emit:\n    reads: Channel<String>\n}\n",
    });
    const form = formOf(state, "w.nf", "W");
    const result = accepted(
      state,
      update("w.nf", "W", {
        ...form,
        takes: form.takes.map((t) => ({ ...t, name: "fastq" })),
      }),
    );
    const text = changed(result)["w.nf"] as string;
    expect(text).toContain("fastq: Channel<String>");
    expect(text).toContain("reads: Channel<String> = fastq");
  });
});
