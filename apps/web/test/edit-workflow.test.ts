import {
  createEngineService,
  installedPackVersions,
  type WorkflowForm,
} from "@nf-builder/engine";
import { describe, expect, it } from "vitest";
import { createCanvasStore } from "../src/canvas/canvas-store";

const ALIGN = "subworkflows/local/align/main.nf";
const SORT = "subworkflows/local/sort/main.nf";
const files = {
  "main.nf": `nextflow.enable.types = true

include { ALIGN } from './subworkflows/local/align/main.nf'

workflow {
    reads = channel.of('a', 'b')
    aligned = ALIGN(reads, reads)
    aligned.view()
}
`,
  [ALIGN]: `nextflow.enable.types = true

include { SORT } from '../sort/main.nf'

workflow ALIGN {
    take:
    reads: Channel<String>
    index: Channel<String>

    main:
    sorted = SORT(reads).sorted

    emit:
    bam: Channel<String> = sorted
}
`,
  [SORT]: `nextflow.enable.types = true

workflow SORT {
    take:
    reads: Channel<String>

    main:
    sorted = reads.map { r -> r.toUpperCase() }
    report = reads.map { r -> "sorted \${r}" }

    emit:
    sorted: Channel<String> = sorted
    report: Channel<String> = report
}
`,
};

async function setup(readOnly = false) {
  const service = createEngineService();
  const store = createCanvasStore(
    () => service,
    () => readOnly,
  );
  await store.getState().open({
    version: installedPackVersions()[0] as string,
    files: Object.entries(files).map(([path, text]) => ({ path, text })),
  });
  const formOf = async (path: string, name: string) => {
    const result = await service.formAt({ kind: "declaration", path, name });
    if (!("form" in result)) throw new Error("no form");
    return result;
  };
  return { service, store, formOf };
}

describe("F-316 editDeclaration of a workflow with the real engine", () => {
  it("F-316 step 1 UX-51 AR-23: removing a take is one undo step labelled Edit workflow; undo restores every file", async () => {
    const { service, store, formOf } = await setup();
    const read = await formOf(ALIGN, "ALIGN");
    const form = read.form as WorkflowForm;
    const outcome = await store.getState().editDeclaration({
      at: read.at,
      revision: store.getState().summary?.revision ?? 0,
      form: { ...form, takes: form.takes.filter((t) => t.name !== "index") },
      node: null,
    });
    expect(outcome.ok).toBe(true);
    expect(await service.readFile("main.nf")).toContain("ALIGN(reads)");
    expect(store.getState().history).toMatchObject({
      undo: "Edit workflow ALIGN",
      undoCount: 1,
    });
    await store.getState().undo();
    expect(await service.readFile("main.nf")).toBe(files["main.nf"]);
    expect(await service.readFile(ALIGN)).toBe(files[ALIGN]);
  });

  it("F-316 LA-12: renaming a workflow moves its subworkflows folder when it is alone in it", async () => {
    const { service, store, formOf } = await setup();
    const read = await formOf(SORT, "SORT");
    const outcome = await store.getState().editDeclaration({
      at: read.at,
      revision: store.getState().summary?.revision ?? 0,
      form: { ...(read.form as WorkflowForm), name: "ORDER" },
      node: null,
    });
    expect(outcome.ok).toBe(true);
    expect(
      await service.readFile("subworkflows/local/order/main.nf"),
    ).toContain("workflow ORDER {");
    expect(await service.readFile(ALIGN)).toContain(
      "include { ORDER } from '../order/main.nf'",
    );
  });

  it("F-316 ADR-0056: read-only refuses the edit, the pill delete and the commands without calling the engine", async () => {
    const { store, formOf } = await setup(true);
    const read = await formOf(ALIGN, "ALIGN");
    const refused = await store.getState().editDeclaration({
      at: read.at,
      revision: store.getState().summary?.revision ?? 0,
      form: { ...(read.form as WorkflowForm), description: "x" },
      node: null,
    });
    expect(refused.ok).toBe(false);
    const removed = await store.getState().apply({
      kind: "removeTake",
      target: { path: ALIGN, workflow: "ALIGN" },
      name: "index",
    });
    expect(removed.ok).toBe(false);
    expect(store.getState().history.undoCount).toBe(0);
  });

  it("F-316 UX-51: Delete on a take pill removes the take and its arguments as one step", async () => {
    const { service, store } = await setup();
    await store.getState().openWorkflow(ALIGN, "ALIGN");
    const projection = await service.project(ALIGN, "ALIGN");
    if (!("projection" in projection) || projection.projection === null)
      throw new Error("no projection");
    const pill = projection.projection.nodes.find(
      (n) => n.kind === "take" && n.label === "index",
    );
    if (!pill) throw new Error("no take pill");
    await store.getState().selectNodes([pill.id]);
    const outcome = await store.getState().deleteSelection();
    expect(outcome.ok).toBe(true);
    expect(await service.readFile(ALIGN)).not.toContain("index");
    expect(await service.readFile("main.nf")).toContain("ALIGN(reads)");
    expect(store.getState().history.undoCount).toBe(1);
  });
});
