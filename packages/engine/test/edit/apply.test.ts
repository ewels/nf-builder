import {
  type CommandResult,
  EDIT_COMMAND_KINDS,
  type EditCommand,
} from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { applyCommand, commit, patchSequence } from "../../src/edit/apply";
import { applyPatches, PatchError } from "../../src/edit/patches";
import { stateFor, texts } from "./helpers";

const proc = "process B {\n    script:\n    'B'\n}\n";
const files = {
  "nextflow.config": "docker.enabled = false\n",
  "main.nf": `include { B } from './b.nf'\n\nworkflow {\n    B()\n}\n`,
  "b.nf": proc,
};
const target = { path: "main.nf", workflow: null };
const port = { node: "n", port: "p" };
const commands: Record<EditCommand["kind"], EditCommand> = {
  createProcess: { kind: "createProcess", name: "HELLO", caller: "main.nf" },
  addCall: { kind: "addCall", target, callee: "B" },
  addStatements: { kind: "addStatements", target, text: "x = 1" },
  connect: { kind: "connect", target, from: port, to: port },
  disconnect: { kind: "disconnect", target, port },
  addInclude: {
    kind: "addInclude",
    caller: "main.nf",
    name: "B",
    alias: "B_2",
    source: "./b.nf",
  },
  deleteNode: { kind: "deleteNode", target, node: "n" },
  deleteNodes: { kind: "deleteNodes", target, nodes: ["n"] },
  renameDeclaration: {
    kind: "renameDeclaration",
    path: "b.nf",
    name: "B",
    newName: "C",
  },
  replaceFileText: { kind: "replaceFileText", path: "main.nf", text: "" },
  setConfigOption: {
    kind: "setConfigOption",
    path: "nextflow.config",
    context: { profile: null, selector: null },
    option: ["docker", "enabled"],
    value: { kind: "boolean", value: true },
  },
  removeConfigOption: {
    kind: "removeConfigOption",
    path: "nextflow.config",
    context: { profile: null, selector: null },
    option: ["docker", "enabled"],
  },
  addConfigBlock: {
    kind: "addConfigBlock",
    path: "nextflow.config",
    context: { profile: null, selector: null },
    scope: ["docker"],
  },
  addConfigPlugin: {
    kind: "addConfigPlugin",
    path: "nextflow.config",
    id: "nf-schema@2.5.1",
  },
  removeConfigPlugin: {
    kind: "removeConfigPlugin",
    path: "nextflow.config",
    id: "nf-schema@2.5.1",
  },
  createFile: { kind: "createFile", path: "notes.txt" },
  createWorkflow: { kind: "createWorkflow", name: "SUB", caller: "main.nf" },
  addTake: {
    kind: "addTake",
    target: { path: "main.nf", workflow: null },
    name: "x",
    type: null,
  },
  addEmit: {
    kind: "addEmit",
    target: { path: "main.nf", workflow: null },
    name: "x",
    type: null,
  },
  removeTake: {
    kind: "removeTake",
    target: { path: "main.nf", workflow: null },
    name: "x",
  },
  removeEmit: {
    kind: "removeEmit",
    target: { path: "main.nf", workflow: null },
    name: "x",
  },
  updateDeclaration: {
    kind: "updateDeclaration",
    path: "b.nf",
    name: "B",
    form: {
      kind: "typedProcess",
      name: "B",
      description: "",
      docKept: [],
      inputs: [],
      stage: [],
      outputs: [],
      topics: [],
      directives: [],
      script: { label: "script", text: "'B'" },
      stub: null,
      kept: [],
    },
  },
  replaceDeclaration: {
    kind: "replaceDeclaration",
    at: { kind: "declaration", path: "b.nf", name: "B" },
    text: "process B {\n}",
  },
  moveFile: { kind: "moveFile", path: "b.nf", newPath: "moved/b.nf" },
  addFactory: { kind: "addFactory", target, factory: "of" },
  createRecord: {
    kind: "createRecord",
    path: "main.nf",
    name: "R",
    type: "record",
  },
  createFunction: { kind: "createFunction", path: "main.nf", name: "f" },
  updateParams: {
    kind: "updateParams",
    path: "main.nf",
    params: [{ origin: null, name: "p", type: "String", value: "''" }],
  },
  addDocsPublishing: { kind: "addDocsPublishing" },
  addMetroMap: { kind: "addMetroMap" },
  regenerateMetroMap: { kind: "regenerateMetroMap" },
  updateMetroMap: { kind: "updateMetroMap", style: "seqera" },
  updateSchema: {
    kind: "updateSchema",
    path: "nextflow_schema.json",
    form: { groups: [], ungrouped: [] },
  },
  updateSamplesheetSchema: {
    kind: "updateSamplesheetSchema",
    path: "assets/schema_input.json",
    form: { columns: [] },
  },
  createSamplesheet: {
    kind: "createSamplesheet",
    param: "p",
    path: "assets/schema_p.json",
    columns: "blank",
  },
  linkSamplesheet: {
    kind: "linkSamplesheet",
    param: "p",
    path: "assets/schema_p.json",
  },
  unlinkSamplesheet: { kind: "unlinkSamplesheet", param: "p" },
  updateOutputs: {
    kind: "updateOutputs",
    path: "main.nf",
    outputs: [{ origin: null, name: "o", type: "Channel<Path>", path: "o" }],
  },
  createAgent: { kind: "createAgent", name: "AGENT", caller: "main.nf" },
  deleteFile: { kind: "deleteFile", path: "b.nf" },
  insertOperator: {
    kind: "insertOperator",
    target,
    to: port,
    operator: "filter",
  },
  updateStatement: {
    kind: "updateStatement",
    target,
    node: "main.nf#/x",
    form: { kind: "chain", receiver: "x", steps: [] },
  },
  updateInclude: {
    kind: "updateInclude",
    path: "main.nf",
    index: 0,
    form: {
      kind: "include",
      source: "./a.nf",
      sourceReadOnly: false,
      entriesReadOnly: false,
      entries: [{ origin: 0, name: "x", alias: "" }],
    },
  },
  migrateProcess: {
    kind: "migrateProcess",
    path: "main.nf",
    name: "P",
    types: [],
  },
  insertRegistryModule: {
    kind: "insertRegistryModule",
    caller: "main.nf",
    module: "nf-core/fastqc",
    component: "FASTQC",
    alias: null,
    bundle: null,
  },
  makeLocalCopy: { kind: "makeLocalCopy", folder: "modules/nf-core/fastqc" },
  addIncludeConfig: {
    kind: "addIncludeConfig",
    path: "nextflow.config",
    source: "nextflow.config",
  },
  importFolder: {
    kind: "importFolder",
    folder: "pipelines/x",
    files: [{ path: "main.nf", text: "workflow {\n}\n" }],
  },
  editDocs: {
    kind: "editDocs",
    target: {
      kind: "declaration",
      path: "b.nf",
      declaration: "process",
      name: "B",
      field: { kind: "description" },
    },
    text: "Says B.",
  },
  setModuleSpecField: {
    kind: "setModuleSpecField",
    path: "modules/local/hello/meta.yml",
    field: ["description"],
    value: "Says hello",
  },
  updateModuleSpec: {
    kind: "updateModuleSpec",
    path: "modules/local/hello/meta.yml",
  },
  updateRegistryModule: {
    kind: "updateRegistryModule",
    folder: "modules/nf-core/fastqc",
    bundle: {
      name: "nf-core/fastqc",
      version: "0.0.0-x",
      files: [],
      requires: [],
    },
  },
};

describe("F-111 applyCommand", () => {
  it("F-111 AR-20: commands and results are plain data, and applyCommand is pure", async () => {
    const state = await stateFor(files);
    const before = texts(state);
    for (const kind of EDIT_COMMAND_KINDS) {
      const command = commands[kind];
      expect(structuredClone(command)).toEqual(command);
      const one = applyCommand(state, command);
      const two = applyCommand(state, command);
      expect(one, kind).toEqual(two);
      expect(structuredClone(one), kind).toEqual(one);
      expect(typeof one.ok, kind).toBe("boolean");
    }
    expect(texts(state)).toEqual(before);
  });

  it("F-111 AR-23: the inverse of an accepted result restores the exact files, and commit writes the model", async () => {
    const state = await stateFor(files);
    const before = texts(state);
    const result = applyCommand(state, commands.createProcess);
    if (!result.ok) throw new Error(result.message);
    const remodelled = commit(state, result);
    expect(remodelled).toContain("main.nf");
    expect(state.model.paths()).toContain("modules/local/hello/main.nf");
    const undone = applyPatches(new Map(Object.entries(texts(state))), [
      ...result.inverse,
    ]);
    expect(Object.fromEntries(undone.files)).toEqual(before);
    // commit of the inverse's files returns the model to the start
    const back: CommandResult = {
      ok: true,
      patches: result.inverse,
      inverse: result.patches,
      files: [
        { path: "modules/local/hello/main.nf", text: null },
        { path: "main.nf", text: before["main.nf"] as string },
      ],
    };
    commit(state, back);
    expect(texts(state)).toEqual(before);
  });

  it("F-111 AR-24: a refused command returns a message and no patches", async () => {
    const state = await stateFor(files);
    const r = applyCommand(state, {
      kind: "createProcess",
      name: "not valid",
      caller: "main.nf",
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.message.length).toBeGreaterThan(10);
    expect(r).not.toHaveProperty("patches");
  });

  it("F-111 AR-20: createEditState passes a trace option to the model", async () => {
    const { createEditState } = await import("../../src/edit/apply");
    const events: string[] = [];
    await createEditState("26.10", [{ path: "main.nf", text: "" }], {
      trace: (e) => events.push(`${e.kind}:${e.path}`),
    });
    expect(events).toEqual(["parse:main.nf", "model:main.nf"]);
  });

  it("F-209 F-111: CreateProcess then AddCall touch main.nf twice, so their concatenated inverses throw PatchError, while patchSequence applies them in order", async () => {
    const state = await stateFor(files);
    const before = texts(state);
    const one = applyCommand(state, commands.createProcess);
    if (!one.ok) throw new Error(one.message);
    commit(state, one);
    const two = applyCommand(state, {
      kind: "addCall",
      target,
      callee: "HELLO",
    });
    if (!two.ok) throw new Error(two.message);
    commit(state, two);
    const after = texts(state);
    // the two inverses both patch main.nf
    expect(() =>
      applyPatches(new Map(Object.entries(after)), [
        ...two.inverse,
        ...one.inverse,
      ]),
    ).toThrow(PatchError);
    const back = patchSequence(state.model, [two.inverse, one.inverse]);
    commit(state, { files: back });
    expect(texts(state)).toEqual(before);
    const forward = patchSequence(state.model, [one.patches, two.patches]);
    commit(state, { files: forward });
    expect(texts(state)).toEqual(after);
  });

  it("F-209 AR-23: patchSequence returns each touched path's final text, null when deleted, omits a path created then deleted, and throws without changing the model", async () => {
    const state = await stateFor(files);
    const before = texts(state);
    const result = patchSequence(state.model, [
      [{ kind: "create", path: "tmp.nf", text: "// tmp\n" }],
      [{ kind: "delete", path: "tmp.nf" }],
      [{ kind: "delete", path: "b.nf" }],
      [
        {
          kind: "edit",
          path: "main.nf",
          edits: [{ start: 0, end: 0, text: "// one\n" }],
        },
      ],
      [
        {
          kind: "edit",
          path: "main.nf",
          edits: [{ start: 0, end: 0, text: "// two\n" }],
        },
      ],
    ]);
    expect(result).toHaveLength(2);
    expect(result.find((f) => f.path === "b.nf")?.text).toBeNull();
    expect(result.find((f) => f.path === "main.nf")?.text).toBe(
      `// two\n// one\n${files["main.nf"]}`,
    );
    expect(result.some((f) => f.path === "tmp.nf")).toBe(false);
    expect(() =>
      patchSequence(state.model, [
        [{ kind: "delete", path: "b.nf" }],
        [{ kind: "delete", path: "b.nf" }],
      ]),
    ).toThrow(PatchError);
    expect(texts(state)).toEqual(before);
  });
});
