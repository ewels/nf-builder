import {
  EMPTY_HISTORY,
  type EngineApi,
  type ProjectSummary,
  type SchemaForm,
  type SchemaParamRow,
  type SchemaView,
  type WorkflowRef,
} from "@nf-builder/engine";
import { describe, expect, it } from "vitest";
import { createCanvasStore } from "../src/canvas/canvas-store";
import { columnsAsForm } from "../src/schema/schema-ops";
import { createSchemaStore } from "../src/schema/schema-store";

const range = {
  start: 0,
  end: 0,
  line: 1,
  column: 1,
  endLine: 1,
  endColumn: 1,
};
const entry: WorkflowRef = {
  path: "main.nf",
  name: null,
  modelled: true,
  typed: true,
  range,
};
const summaryAt = (revision: number): ProjectSummary => ({
  revision,
  version: "26.10",
  files: [],
  workflows: [entry],
  layout: { state: "absent", message: null },
});
const row = (name: string, over: Partial<SchemaParamRow> = {}) =>
  ({
    origin: name,
    name,
    type: "string",
    default: null,
    description: "",
    helpText: "",
    enum: null,
    pattern: "",
    format: "",
    required: false,
    hidden: false,
    editable: true,
    ...over,
  }) satisfies SchemaParamRow;
const form: SchemaForm = {
  groups: [
    {
      origin: "io",
      key: "io",
      title: "Input and output",
      description: "",
      params: [row("greeting")],
    },
  ],
  ungrouped: [],
};
const times = row("times", { origin: null, type: "integer", default: 2 });
const viewAt = (status: SchemaView["status"] = "ok"): SchemaView => ({
  status,
  draft: "2020-12",
  form: status === "ok" ? form : { groups: [], ungrouped: [] },
  offers: [{ name: "times", entry: times, range }],
  diagnostics: [],
  ranges: {},
  mode: "params",
  rows: null,
  link: null,
  samplesheets: {},
  usedBy: [],
  meta: {},
});

function setup(options: { refuse?: boolean; view?: SchemaView } = {}) {
  const calls: string[] = [];
  const applied: unknown[] = [];
  let revision = 1;
  const engine = {
    open: async () => summaryAt(revision),
    project: async () => ({
      revision,
      projection: { workflow: entry, nodes: [], edges: [], statements: [] },
    }),
    history: async () => EMPTY_HISTORY,
    schemaKind: async (path: string) => ({
      revision,
      kind: path === SHEET ? "rows" : null,
    }),
    schemaView: async (path: string) => {
      calls.push(`view ${path}`);
      return { revision, view: options.view ?? viewAt() };
    },
    apply: async (command: { kind: string }) => {
      calls.push(`apply ${command.kind}`);
      applied.push(command);
      if (options.refuse)
        return {
          ok: false,
          revision,
          code: "invalid",
          message: "Fix the JSON in the Code view. Nothing was changed.",
          path: null,
          problems: [],
        };
      return {
        ok: true,
        revision: revision + 1,
        files: [],
        remodelled: [],
        workflows: [entry],
        history: EMPTY_HISTORY,
        patches: [],
        inverse: [],
      };
    },
  } as unknown as EngineApi;
  const workspace = createCanvasStore(() => engine);
  const queue: (() => void)[] = [];
  const schema = createSchemaStore({
    engine: () => engine,
    workspace,
    schedule: (fn) => queue.push(fn),
  });
  const settle = async () => {
    for (let i = 0; i < 20; i++) {
      while (queue.length > 0) queue.shift()?.();
      await new Promise((r) => setTimeout(r, 0));
    }
  };
  const bump = async () => {
    revision += 1;
    await workspace.getState().changed({
      revision,
      workflows: [entry],
      files: [{ path: "nextflow_schema.json", text: "{}" }],
      remodelled: [],
      history: EMPTY_HISTORY,
    } as never);
  };
  workspace.getState().registerFlush(async () => {
    calls.push("flush");
  });
  return { workspace, schema, calls, applied, settle, bump };
}

const PATH = "nextflow_schema.json";
const SHEET = "assets/schema_input.json";

describe("F-720 schema store watched paths", () => {
  const views = (calls: string[]) => calls.filter((c) => c.startsWith("view"));

  it("F-720 step 1 ADR-0132: watch pulls a path with no tab at each new revision, until every watch is released", async () => {
    const { workspace, schema, calls, settle, bump } = setup();
    await workspace.getState().show(summaryAt(1));
    await settle();
    const first = schema.getState().watch(PATH);
    const second = schema.getState().watch(PATH);
    expect(schema.getState().tabs[PATH]?.status).toBe("loading");
    await settle();
    expect(schema.getState().tabs[PATH]?.status).toBe("ready");
    expect(views(calls)).toHaveLength(1);
    expect(workspace.getState().tabs.map((t) => t.path)).not.toContain(PATH);
    first();
    first();
    await bump();
    await settle();
    expect(views(calls)).toHaveLength(2);
    second();
    await bump();
    await settle();
    expect(views(calls)).toHaveLength(2);
    expect(schema.getState().tabs[PATH]?.revision).toBe(2);
  });
});

describe("F-602 schema store", () => {
  it("F-602 FI-10: opening the schema tab pulls its view once per revision", async () => {
    const { workspace, schema, calls, settle, bump } = setup();
    await workspace.getState().show(summaryAt(1));
    await settle();
    expect(calls.filter((c) => c.startsWith("view"))).toEqual([]);
    await workspace.getState().openFile(PATH);
    expect(schema.getState().tabs[PATH]?.status).toBe("loading");
    await settle();
    expect(schema.getState().tabs[PATH]).toMatchObject({
      status: "ready",
      revision: 1,
    });
    await settle();
    expect(calls.filter((c) => c.startsWith("view"))).toHaveLength(1);
    await bump();
    await settle();
    expect(schema.getState().tabs[PATH]?.revision).toBe(2);
    expect(calls.filter((c) => c.startsWith("view"))).toHaveLength(2);
  });

  it("F-602 FI-10: apply sends the pending code edits first, then one updateSchema, and keeps the label as the notice", async () => {
    const { workspace, schema, calls, applied, settle } = setup();
    await workspace.getState().show(summaryAt(1));
    await workspace.getState().openFile(PATH);
    await settle();
    const outcome = await schema
      .getState()
      .apply(PATH, form, "Edited greeting");
    expect(outcome?.ok).toBe(true);
    expect(calls.slice(-2)).toEqual(["flush", "apply updateSchema"]);
    expect(applied).toEqual([{ kind: "updateSchema", path: PATH, form }]);
    expect(schema.getState().tabs[PATH]?.notice).toBe("Edited greeting");
  });

  it("F-603 FI-13: apply on a rows-mode view sends updateSamplesheetSchema with the columns, and addColumnOffer appends the offered one", async () => {
    const column = { ...row("id"), exists: false, errorMessage: "" };
    const offered = {
      ...row("lane"),
      origin: null,
      exists: false,
      errorMessage: "",
    };
    const view = {
      ...viewAt(),
      mode: "rows" as const,
      form: null,
      rows: { columns: [column] },
      offers: [{ name: "lane", entry: offered, range }],
    };
    const { workspace, schema, calls, applied, settle } = setup({ view });
    await workspace.getState().show(summaryAt(1));
    await workspace.getState().openFile(SHEET);
    await settle();
    const outcome = await schema
      .getState()
      .apply(SHEET, columnsAsForm({ columns: [column] }), "Edited id");
    expect(outcome?.ok).toBe(true);
    expect(calls.slice(-2)).toEqual(["flush", "apply updateSamplesheetSchema"]);
    expect(applied.at(-1)).toEqual({
      kind: "updateSamplesheetSchema",
      path: SHEET,
      form: { columns: [column] },
    });
    expect(schema.getState().tabs[SHEET]?.notice).toBe("Edited id");
    await schema.getState().addColumnOffer(SHEET, "lane");
    expect(applied.at(-1)).toEqual({
      kind: "updateSamplesheetSchema",
      path: SHEET,
      form: { columns: [column, offered] },
    });
    expect(schema.getState().tabs[SHEET]?.selected).toBe("lane");
  });

  it("F-602 FI-12: a refused change shows the refusal and pulls the view again", async () => {
    const { workspace, schema, calls, settle } = setup({ refuse: true });
    await workspace.getState().show(summaryAt(1));
    await workspace.getState().openFile(PATH);
    await settle();
    await schema.getState().apply(PATH, form, "x");
    await settle();
    expect(schema.getState().tabs[PATH]?.notice).toContain(
      "Nothing was changed",
    );
    expect(calls.filter((c) => c.startsWith("view"))).toHaveLength(2);
  });

  it("F-602 FI-10: a renamed param keeps its selection and open editor", async () => {
    const { workspace, schema, settle } = setup();
    await workspace.getState().show(summaryAt(1));
    await workspace.getState().openFile(PATH);
    await settle();
    schema.getState().select(PATH, "greeting");
    const renamed: SchemaForm = {
      ...form,
      groups: [
        {
          ...(form.groups[0] as SchemaForm["groups"][number]),
          params: [row("greeting", { name: "salutation" })],
        },
      ],
    };
    await schema.getState().apply(PATH, renamed, "Renamed");
    expect(schema.getState().tabs[PATH]).toMatchObject({
      selected: "salutation",
      expanded: ["salutation"],
    });
  });

  it("F-602 FI-10 UX-41: select opens the row and asks for a field's focus; toggle and clearFocus are per tab", async () => {
    const { workspace, schema, settle } = setup();
    await workspace.getState().show(summaryAt(1));
    await workspace.getState().openFile(PATH);
    await settle();
    schema.getState().select(PATH, "greeting", "description");
    expect(schema.getState().tabs[PATH]).toMatchObject({
      selected: "greeting",
      expanded: ["greeting"],
      focus: { name: "greeting", field: "description" },
    });
    schema.getState().clearFocus(PATH);
    schema.getState().toggle(PATH, "greeting");
    expect(schema.getState().tabs[PATH]).toMatchObject({
      focus: null,
      expanded: [],
    });
  });

  it("F-602 step 1: addOffer sends the offer's entry in the chosen group; create builds a file from the offers", async () => {
    const { workspace, schema, applied, settle } = setup();
    await workspace.getState().show(summaryAt(1));
    await workspace.getState().openFile(PATH);
    await settle();
    await schema.getState().addOffer(PATH, "times", "io");
    const sent = applied[0] as { form: SchemaForm };
    expect(sent.form.groups[0]?.params.map((p) => p.name)).toEqual([
      "greeting",
      "times",
    ]);
    expect(schema.getState().tabs[PATH]?.selected).toBe("times");
  });

  it("F-602 LA-54: create sends a file built from the offers only when the file is missing; an existing file is left alone", async () => {
    const missing = setup({ view: viewAt("missing") });
    await missing.workspace.getState().show(summaryAt(1));
    expect(await missing.schema.getState().create(PATH)).toMatchObject({
      ok: true,
    });
    const created = missing.applied[0] as { form: SchemaForm };
    expect(created.form.groups).toHaveLength(1);
    expect(created.form.groups[0]?.params).toEqual([times]);

    const there = setup();
    await there.workspace.getState().show(summaryAt(1));
    expect(await there.schema.getState().create(PATH)).toBe("exists");
    expect(there.applied).toEqual([]);
  });
});
