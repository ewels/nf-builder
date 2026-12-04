import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EditRefusal } from "../../src/edit/refusal";
import { planRegistryInsert } from "../../src/edit/registry-insert-plan";
import { readTree } from "../model/read-tree";
import { accepted, commit, stateFor } from "./helpers";
import { bundleOf } from "./registry-bundles";

const templates = new URL("../../../lang-2610/templates/", import.meta.url)
  .pathname;
const template = (name: string) =>
  Object.fromEntries(
    readTree(join(templates, name)).map((f) => [f.path, f.text]),
  );
const entry = { path: "main.nf", workflow: null };
const request = {
  module: "nf-core/fastqc",
  component: "FASTQC",
  target: entry,
};

const refusal = (run: () => unknown): string => {
  try {
    run();
  } catch (error) {
    if (error instanceof EditRefusal) return error.message;
    throw error;
  }
  throw new Error("expected a refusal");
};

describe("planRegistryInsert", () => {
  it("F-504 IO-32: a fresh module is planned as an insert and a call, needing the bundle", async () => {
    const state = await stateFor(template("hello-world"));
    const plan = planRegistryInsert(state, request);
    expect(plan).toMatchObject({
      name: "FASTQC",
      folder: "modules/nf-core/fastqc",
      present: false,
      needsBundle: true,
      include: "new",
      label: "Insert module nf-core/fastqc",
      path: "modules/nf-core/fastqc/main.nf",
      node: { key: "main.nf#/FASTQC@1" },
    });
    expect(plan.commands.map((c) => c.kind)).toEqual([
      "insertRegistryModule",
      "addCall",
    ]);
    expect(plan.summary).toBe(
      "Inserted nf-core/fastqc as FASTQC in the entry workflow.",
    );
  });

  it("F-504 step 2 IO-32: a present folder is reused: present true, no bundle needed", async () => {
    const state = await stateFor(template("hello-world"));
    commit(
      state,
      accepted(state, {
        kind: "insertRegistryModule",
        caller: "main.nf",
        module: "nf-core/fastqc",
        component: "FASTQC",
        alias: null,
        bundle: bundleOf("nf-core/fastqc"),
      }),
    );
    commit(
      state,
      accepted(state, { kind: "addCall", target: entry, callee: "FASTQC" }),
    );
    // F-111: the workflow already calls FASTQC, so the plan names FASTQC_2 with a new alias include
    const plan = planRegistryInsert(state, request);
    expect(plan).toMatchObject({
      name: "FASTQC_2",
      present: true,
      needsBundle: false,
      include: "new",
    });
    expect(plan.commands[0]).toMatchObject({
      kind: "insertRegistryModule",
      alias: "FASTQC_2",
      bundle: null,
    });
    expect(plan.summary).toContain(
      "was already in the project, so it was reused",
    );
    commit(state, accepted(state, plan.commands[0] as never));
    commit(state, accepted(state, plan.commands[1] as never));
    // a third drop continues the numbering
    expect(planRegistryInsert(state, request).name).toBe("FASTQC_3");
  });

  it("F-504: included but not yet called gives include existing and the component name", async () => {
    const state = await stateFor(template("hello-world"));
    commit(
      state,
      accepted(state, {
        kind: "insertRegistryModule",
        caller: "main.nf",
        module: "nf-core/fastqc",
        component: "FASTQC",
        alias: null,
        bundle: bundleOf("nf-core/fastqc"),
      }),
    );
    const plan = planRegistryInsert(state, request);
    expect(plan).toMatchObject({
      name: "FASTQC",
      include: "existing",
      needsBundle: false,
    });
    expect(plan.commands.map((c) => c.kind)).toEqual(["addCall"]);
  });

  it("F-504: in samplesheet-multiqc (local FASTQC included) the plan names FASTQC_2 and folder modules/nf-core/fastqc", async () => {
    const state = await stateFor(template("samplesheet-multiqc"));
    const plan = planRegistryInsert(state, request);
    expect(plan).toMatchObject({
      name: "FASTQC_2",
      folder: "modules/nf-core/fastqc",
      include: "new",
    });
  });

  it("F-504: a folder with main.nf but no meta.yml, or other files in the folder, is refused as incomplete", async () => {
    const cases: Record<string, string>[] = [
      { "modules/nf-core/fastqc/main.nf": "process FASTQC {}\n" },
      { "modules/nf-core/fastqc/notes.txt": "x" },
    ];
    for (const files of cases) {
      const state = await stateFor({ ...template("hello-world"), ...files });
      expect(refusal(() => planRegistryInsert(state, request))).toContain(
        "exists but isn't a complete registry module",
      );
    }
  });

  it("F-504 ADR-0034: from a caller under modules/, the folder is nested under the caller's directory", async () => {
    const state = await stateFor({
      "main.nf": "nextflow.enable.types = true\n\nworkflow {\n}\n",
      "modules/nf-core/sub/main.nf":
        "workflow SUB {\n    main:\n    println 'x'\n}\n",
      "modules/nf-core/sub/meta.yml": "name: sub\n",
    });
    const plan = planRegistryInsert(state, {
      ...request,
      target: { path: "modules/nf-core/sub/main.nf", workflow: "SUB" },
    });
    expect(plan.folder).toBe("modules/nf-core/sub/modules/nf-core/fastqc");
  });

  it("F-504: an invalid component is refused", async () => {
    const state = await stateFor(template("hello-world"));
    expect(
      refusal(() => planRegistryInsert(state, { ...request, component: "" })),
    ).toContain("doesn't say which name");
  });
});
