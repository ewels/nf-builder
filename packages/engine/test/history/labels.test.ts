import { EDIT_COMMAND_KINDS, type EditCommand } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { commandLabel } from "../../src/history/labels";

const target = { path: "main.nf", workflow: null };
const port = { node: "n", port: "p" };
const samples: Record<EditCommand["kind"], [EditCommand, string]> = {
  createProcess: [
    { kind: "createProcess", name: "REPORT", caller: "main.nf" },
    "Create process REPORT",
  ],
  addCall: [{ kind: "addCall", target, callee: "ALIGN" }, "Add call to ALIGN"],
  addStatements: [
    { kind: "addStatements", target, text: "x = 1" },
    "Add statements",
  ],
  connect: [{ kind: "connect", target, from: port, to: port }, "Connect"],
  disconnect: [{ kind: "disconnect", target, port }, "Disconnect"],
  addInclude: [
    {
      kind: "addInclude",
      caller: "main.nf",
      name: "ALIGN",
      alias: "ALIGN_2",
      source: "./a.nf",
    },
    "Include ALIGN as ALIGN_2",
  ],
  deleteNode: [{ kind: "deleteNode", target, node: "n" }, "Delete node"],
  deleteNodes: [
    { kind: "deleteNodes", target, nodes: ["a", "b"] },
    "Delete 2 nodes",
  ],
  renameDeclaration: [
    {
      kind: "renameDeclaration",
      path: "a.nf",
      name: "COUNT",
      newName: "COUNT_LINES",
    },
    "Rename COUNT to COUNT_LINES",
  ],
  replaceFileText: [
    { kind: "replaceFileText", path: "main.nf", text: "" },
    "Edit main.nf",
  ],
  setConfigOption: [
    {
      kind: "setConfigOption",
      path: "nextflow.config",
      context: { profile: null, selector: null },
      option: ["process", "memory"],
      value: { kind: "memory", amount: 8, unit: "GB" },
    },
    "Set process.memory",
  ],
  removeConfigOption: [
    {
      kind: "removeConfigOption",
      path: "nextflow.config",
      context: { profile: null, selector: null },
      option: ["docker", "enabled"],
    },
    "Remove docker.enabled",
  ],
  addConfigBlock: [
    {
      kind: "addConfigBlock",
      path: "nextflow.config",
      context: { profile: null, selector: null },
      scope: ["docker"],
    },
    "Add docker",
  ],
  addConfigPlugin: [
    { kind: "addConfigPlugin", path: "nextflow.config", id: "nf-schema@2.5.1" },
    "Add plugin nf-schema@2.5.1",
  ],
  removeConfigPlugin: [
    {
      kind: "removeConfigPlugin",
      path: "nextflow.config",
      id: "nf-schema@2.5.1",
    },
    "Remove plugin nf-schema@2.5.1",
  ],
  createFile: [
    { kind: "createFile", path: "notes/a.txt" },
    "Create notes/a.txt",
  ],
  createWorkflow: [
    { kind: "createWorkflow", name: "ALIGN", caller: "main.nf" },
    "Create workflow ALIGN",
  ],
  // F-307 AR-23: addTake and addEmit are labelled "Add take <n> to <WF>" / "Add emit <n> to <WF>"
  addTake: [
    {
      kind: "addTake",
      target: { path: "a.nf", workflow: "ALIGN" },
      name: "index",
      type: "Channel<String>",
    },
    "Add take index to ALIGN",
  ],
  addEmit: [
    {
      kind: "addEmit",
      target: { path: "a.nf", workflow: "ALIGN" },
      name: "log",
      type: null,
    },
    "Add emit log to ALIGN",
  ],
  // F-316 AR-23: removeTake and removeEmit are labelled "Remove take <n> from <WF>" / "Remove emit <n> from <WF>"
  removeTake: [
    {
      kind: "removeTake",
      target: { path: "a.nf", workflow: "ALIGN" },
      name: "index",
    },
    "Remove take index from ALIGN",
  ],
  removeEmit: [
    {
      kind: "removeEmit",
      target: { path: "a.nf", workflow: "SORT" },
      name: "report",
    },
    "Remove emit report from SORT",
  ],
  // F-303 AR-23: updateDeclaration is labelled "Edit process <name>"
  updateDeclaration: [
    {
      kind: "updateDeclaration",
      path: "modules/local/align/main.nf",
      name: "ALIGN",
      form: {
        kind: "typedProcess",
        name: "ALIGN",
        description: "",
        docKept: [],
        inputs: [],
        stage: [],
        outputs: [],
        topics: [],
        directives: [],
        script: { label: "script", text: "'x'" },
        stub: null,
        kept: [],
      },
    },
    "Edit process ALIGN",
  ],
  // F-304 AR-23: replaceDeclaration is labelled "Edit process <name>", or "Edit workflow <name>" when the text is a workflow (F-316)
  replaceDeclaration: [
    {
      kind: "replaceDeclaration",
      at: {
        kind: "declaration",
        path: "modules/local/align/main.nf",
        name: "ALIGN",
      },
      text: "process ALIGN {\n}",
    },
    "Edit process ALIGN",
  ],
  // F-303 AR-23: moveFile is labelled with both paths
  moveFile: [
    {
      kind: "moveFile",
      path: "modules/local/a",
      newPath: "modules/shared/a",
    },
    "Move modules/local/a to modules/shared/a",
  ],
  // F-313 AR-23: deleteFile is labelled with the path, a folder with a trailing slash (see the test below)
  deleteFile: [
    { kind: "deleteFile", path: "docs/notes.txt" },
    "Delete docs/notes.txt",
  ],
  // F-314 AR-23
  addFactory: [
    { kind: "addFactory", target, factory: "of" },
    "Add factory channel.of",
  ],
  createRecord: [
    {
      kind: "createRecord",
      path: "main.nf",
      name: "NewRecord",
      type: "record",
    },
    "Create record NewRecord",
  ],
  createFunction: [
    { kind: "createFunction", path: "main.nf", name: "new_function" },
    "Create function new_function",
  ],
  updateParams: [
    {
      kind: "updateParams",
      path: "main.nf",
      params: [
        { origin: "a", name: "a", type: "String", value: null },
        { origin: null, name: "new_param", type: "String", value: "''" },
      ],
    },
    "Add param new_param",
  ],
  addDocsPublishing: [{ kind: "addDocsPublishing" }, "Add docs publishing"],
  addMetroMap: [{ kind: "addMetroMap" }, "Add metro map"],
  regenerateMetroMap: [{ kind: "regenerateMetroMap" }, "Regenerate metro map"],
  updateMetroMap: [
    { kind: "updateMetroMap", style: "seqera" },
    "Change metro map style",
  ],
  updateSchema: [
    {
      kind: "updateSchema",
      path: "nextflow_schema.json",
      form: { groups: [], ungrouped: [] },
    },
    "Edit nextflow_schema.json",
  ],
  updateSamplesheetSchema: [
    {
      kind: "updateSamplesheetSchema",
      path: "assets/schema_input.json",
      form: { columns: [] },
    },
    "Edit assets/schema_input.json",
  ],
  createSamplesheet: [
    {
      kind: "createSamplesheet",
      param: "reads",
      path: "assets/schema_reads.json",
      columns: "blank",
    },
    "Add samplesheet assets/schema_reads.json",
  ],
  linkSamplesheet: [
    {
      kind: "linkSamplesheet",
      param: "reads",
      path: "assets/schema_input.json",
    },
    "Link assets/schema_input.json to --reads",
  ],
  unlinkSamplesheet: [
    { kind: "unlinkSamplesheet", param: "reads" },
    "Unlink the samplesheet of --reads",
  ],
  updateOutputs: [
    {
      kind: "updateOutputs",
      path: "main.nf",
      outputs: [
        {
          origin: null,
          name: "new_output",
          type: "Channel<Path>",
          path: "new_output",
        },
      ],
    },
    "Add output new_output",
  ],
  createAgent: [
    { kind: "createAgent", name: "NEW_AGENT", caller: "main.nf" },
    "Create agent NEW_AGENT",
  ],
  // F-308 AR-23
  insertOperator: [
    {
      kind: "insertOperator",
      target,
      to: { node: "main.nf#/COUNT@1", port: "greeting" },
      operator: "filter",
    },
    "Insert filter",
  ],
  // F-305 AR-23
  updateStatement: [
    {
      kind: "updateStatement",
      target,
      node: "main.nf#/ch",
      form: { kind: "chain", receiver: "x", steps: [] },
    },
    "Edit operator chain",
  ],
  // F-323 AR-23
  updateInclude: [
    {
      kind: "updateInclude",
      path: "main.nf",
      index: 0,
      form: {
        kind: "include",
        source: "./x.nf",
        sourceReadOnly: false,
        entriesReadOnly: false,
        entries: [],
      },
    },
    "Edit include",
  ],
  // F-322 UX-45
  migrateProcess: [
    { kind: "migrateProcess", path: "main.nf", name: "P", types: [] },
    "Migrate P to typed",
  ],
  // F-504
  insertRegistryModule: [
    {
      kind: "insertRegistryModule",
      caller: "main.nf",
      module: "nf-core/fastqc",
      component: "FASTQC",
      alias: null,
      bundle: null,
    },
    "Insert module nf-core/fastqc",
  ],
  // F-414
  addIncludeConfig: [
    {
      kind: "addIncludeConfig",
      path: "nextflow.config",
      source: "pipelines/p/conf/base.config",
    },
    "Include config pipelines/p/conf/base.config",
  ],
  editDocs: [
    {
      kind: "editDocs",
      target: {
        kind: "declaration",
        path: "main.nf",
        declaration: "process",
        name: "FASTQC",
        field: { kind: "description" },
      },
      text: "x",
    },
    "Describe FASTQC",
  ],
  importFolder: [
    {
      kind: "importFolder",
      folder: "pipelines/greetings",
      files: [{ path: "main.nf", text: "" }],
    },
    "Import pipelines/greetings",
  ],
  // F-506
  makeLocalCopy: [
    { kind: "makeLocalCopy", folder: "modules/nf-core/fastqc" },
    "Make local copy of modules/nf-core/fastqc",
  ],
  // F-604
  setModuleSpecField: [
    {
      kind: "setModuleSpecField",
      path: "modules/local/hello/meta.yml",
      field: ["description"],
      value: "Says hello",
    },
    "Edit meta.yml",
  ],
  updateModuleSpec: [
    { kind: "updateModuleSpec", path: "modules/local/hello/meta.yml" },
    "Update meta.yml from process",
  ],
  // F-507
  updateRegistryModule: [
    {
      kind: "updateRegistryModule",
      folder: "modules/nf-core/fastqc",
      bundle: {
        name: "nf-core/fastqc",
        version: "0.0.0-6d1763b",
        files: [],
        requires: [],
      },
    },
    "Update module nf-core/fastqc to 0.0.0-6d1763b",
  ],
};

const context = (
  profile: string | null,
  kind: "withName" | "withLabel" | null = null,
  pattern = "big_mem",
) => ({ profile, selector: kind === null ? null : { kind, pattern } });

describe("F-601 config labels", () => {
  it("F-601 F-209: config commands have labels naming the option, context or plugin", () => {
    const set = (c: ReturnType<typeof context>): EditCommand => ({
      kind: "setConfigOption",
      path: "nextflow.config",
      context: c,
      option: ["process", "memory"],
      value: { kind: "memory", amount: 8, unit: "GB" },
    });
    expect(commandLabel(set(context(null, "withLabel")))).toBe(
      "Set process.memory for withLabel: big_mem",
    );
    expect(commandLabel(set(context("test")))).toBe(
      "Set process.memory in profile test",
    );
    expect(commandLabel(set(context("test", "withName", "A")))).toBe(
      "Set process.memory for withName: A in profile test",
    );
    const block = (
      c: ReturnType<typeof context>,
      scope: string[],
    ): EditCommand => ({
      kind: "addConfigBlock",
      path: "nextflow.config",
      context: c,
      scope,
    });
    expect(commandLabel(block(context(null, "withLabel"), []))).toBe(
      "Add selector withLabel: big_mem",
    );
    expect(commandLabel(block(context("test"), []))).toBe("Add profile test");
    expect(commandLabel(block(context("test"), ["docker"]))).toBe(
      "Add docker in profile test",
    );
    expect(
      commandLabel({
        kind: "removeConfigOption",
        path: "nextflow.config",
        context: context("t"),
        option: ["docker", "enabled"],
      }),
    ).toBe("Remove docker.enabled in profile t");
  });
});

describe("F-209 labels", () => {
  it("F-209 AR-21: commandLabel gives a sentence-case label for every EDIT_COMMAND_KINDS entry", () => {
    for (const kind of EDIT_COMMAND_KINDS) {
      const [command, label] = samples[kind];
      expect(commandLabel(command), kind).toBe(label);
    }
  });
});

describe("F-313 file labels", () => {
  it("F-313 AR-23: 'Rename a to b.nf', 'Move a to b', 'Delete x'", () => {
    const move = (path: string, newPath: string): EditCommand => ({
      kind: "moveFile",
      path,
      newPath,
    });
    expect(commandLabel(move("a/main.nf", "a/hello.nf"))).toBe(
      "Rename a/main.nf to hello.nf",
    );
    expect(commandLabel(move("a.nf", "b.nf"))).toBe("Rename a.nf to b.nf");
    expect(commandLabel(move("a/x.nf", "b/x.nf"))).toBe(
      "Move a/x.nf to b/x.nf",
    );
    expect(commandLabel({ kind: "deleteFile", path: "x.md" })).toBe(
      "Delete x.md",
    );
  });
});

describe("F-316 replaceDeclaration labels", () => {
  it("F-316 AR-23: the kind comes from the text's keyword, past a doc comment", () => {
    const replace = (text: string): EditCommand => ({
      kind: "replaceDeclaration",
      at: { kind: "declaration", path: "a.nf", name: "ALIGN" },
      text,
    });
    expect(
      commandLabel(
        replace("/**\n * A process word.\n */\nworkflow ALIGN {\n}"),
      ),
    ).toBe("Edit workflow ALIGN");
    expect(commandLabel(replace("// workflow\nprocess ALIGN {\n}"))).toBe(
      "Edit process ALIGN",
    );
  });
});

describe("F-723 metro map labels", () => {
  it("F-723: one setting names it, more than one says settings", () => {
    const label = (change: object) =>
      commandLabel({ kind: "updateMetroMap", ...change });
    expect(label({ title: "x" })).toBe("Change metro map title");
    expect(label({ legend: "none" })).toBe("Change metro map legend");
    expect(label({ line: { id: "main", name: "x" } })).toBe(
      "Change metro map line",
    );
    expect(label({ title: "x", style: "nfcore" })).toBe(
      "Change metro map settings",
    );
  });
});
