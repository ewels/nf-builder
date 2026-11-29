import type {
  ScriptSourceFile,
  WorkflowDef,
  WorkflowForm,
} from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { createEditState } from "../../src/edit/apply";
import { formAt } from "../../src/form/read-form";
import { workflowForm } from "../../src/form/read-workflow";
import { version } from "../edit/helpers";

const read = async (text: string, name = "W"): Promise<WorkflowForm> => {
  const state = await createEditState(version, [{ path: "w.nf", text }]);
  const model = state.model.file("w.nf");
  return workflowForm(
    model?.source as ScriptSourceFile,
    model?.declarations.get(name)?.declaration as WorkflowDef,
  );
};

const TYPED = `nextflow.enable.types = true

/**
 * Aligns reads.
 *
 * @param reads The reads
 * @param ghost Names no take
 * @return bam The alignments
 * @since 1.0
 */
workflow W {
    take:
    reads: Channel<String>
    index: Value<Path>

    main:
    sorted = reads.map { r -> r }

    emit:
    bam: Channel<String> = sorted
    again: Channel<String>
}
`;

describe("F-316 read a workflow form", () => {
  it("F-316 UX-46 LA-22: a form lists takes and emits with types and descriptions from @param and @return", async () => {
    const form = await read(TYPED);
    expect(form).toMatchObject({
      kind: "workflow",
      name: "W",
      typed: true,
      description: "Aligns reads.",
    });
    expect(form.takes).toEqual([
      {
        origin: 0,
        name: "reads",
        type: "Channel<String>",
        description: "The reads",
      },
      { origin: 1, name: "index", type: "Value<Path>", description: "" },
    ]);
    expect(form.emits).toEqual([
      {
        origin: 0,
        kind: "named",
        name: "bam",
        type: "Channel<String>",
        value: "sorted",
        description: "The alignments",
      },
      {
        origin: 1,
        kind: "named",
        name: "again",
        type: "Channel<String>",
        value: "again",
        description: "",
      },
    ]);
    // tags with no row stay as written (ADR 0072)
    expect(form.docKept).toEqual(["@param ghost Names no take", "@since 1.0"]);
    expect(structuredClone(form)).toEqual(form);
  });

  it("F-316 LA-10: a legacy workflow's rows have empty types, and a bare emit expression is a code row", async () => {
    const form = await read(
      "workflow W {\n    take:\n    reads\n\n    main:\n    s = reads.map { r -> r }\n\n    emit:\n    s.first()\n}\n",
    );
    expect(form.typed).toBe(false);
    expect(form.takes).toEqual([
      { origin: 0, name: "reads", type: "", description: "" },
    ]);
    expect(form.emits).toEqual([
      { origin: 0, kind: "code", text: "s.first()" },
    ]);
  });

  it("F-316: formAt reads a workflow's form with its text, and refuses what has none", async () => {
    const state = await createEditState(version, [
      { path: "w.nf", text: TYPED },
    ]);
    const found = formAt(state, {
      kind: "declaration",
      path: "w.nf",
      name: "W",
    });
    expect("form" in found && found.form.kind).toBe("workflow");
    expect("source" in found && found.source.text.startsWith("/**")).toBe(true);
    for (const at of [
      { kind: "declaration", path: "w.nf", name: "NOPE" },
      { kind: "declaration", path: "nope.nf", name: "W" },
      { kind: "params", path: "w.nf" },
    ] as const)
      expect(formAt(state, at)).toBeInstanceOf(Error);
  });
});
