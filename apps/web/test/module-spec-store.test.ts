import {
  EMPTY_HISTORY,
  type EngineApi,
  type ModuleSpecView,
  type ProjectSummary,
  type WorkflowRef,
} from "@nf-builder/engine";
import { describe, expect, it } from "vitest";
import { createCanvasStore } from "../src/canvas/canvas-store";
import { createModuleSpecStore } from "../src/module-spec/module-spec-store";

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
const PATH = "modules/local/a/meta.yml";
const viewAt = (marker: number): ModuleSpecView => ({
  path: PATH,
  kind: "Process",
  name: `m${marker}`,
  description: null,
  keywords: [],
  authors: [],
  maintainers: [],
  tools: [],
  inputs: [],
  outputs: [],
  topics: [],
  editable: true,
  update: { available: true, definition: "A", differs: false },
});

function setup(refuse = false) {
  const calls: string[] = [];
  const commands: { kind: string }[] = [];
  let revision = 1;
  const engine = {
    open: async () => summaryAt(revision),
    project: async () => ({
      revision,
      projection: { workflow: entry, nodes: [], edges: [], statements: [] },
    }),
    history: async () => EMPTY_HISTORY,
    moduleSpecView: async (path: string) => {
      calls.push(`view ${path}`);
      return { revision, view: viewAt(revision) };
    },
    apply: async (command: { kind: string }) => {
      commands.push(command);
      return refuse
        ? {
            ok: false,
            code: "invalid",
            message: "No main.nf.",
            revision,
            path: null,
            problems: [],
          }
        : {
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
  const store = createModuleSpecStore({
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
  workspace.getState().registerFlush(async () => {
    calls.push("flush");
  });
  const bump = async () => {
    revision += 1;
    await workspace.getState().changed({
      revision,
      workflows: [entry],
      files: [{ path: PATH, text: "x" }],
      remodelled: [],
      history: EMPTY_HISTORY,
    } as never);
  };
  return { workspace, store, calls, commands, settle, bump };
}

describe("F-604 module spec store", () => {
  it("F-604 AR-30: pulls one view per revision; set and update send one command each; refusals become notices", async () => {
    const { workspace, store, calls, commands, settle, bump } = setup();
    await workspace.getState().show(summaryAt(1));
    await workspace.getState().openFile(PATH);
    expect(workspace.getState().tabs.find((t) => t.path === PATH)?.kind).toBe(
      "moduleSpec",
    );
    await settle();
    expect(store.getState().tabs[PATH]).toMatchObject({
      status: "ready",
      revision: 1,
    });
    await settle();
    expect(calls.filter((c) => c.startsWith("view"))).toHaveLength(1);
    await bump();
    await settle();
    expect(store.getState().tabs[PATH]?.revision).toBe(2);
    expect(calls.filter((c) => c.startsWith("view"))).toHaveLength(2);

    const before = calls.length;
    await store.getState().set(PATH, ["description"], "New");
    expect(calls.slice(before)[0]).toBe("flush");
    expect(commands).toEqual([
      {
        kind: "setModuleSpecField",
        path: PATH,
        field: ["description"],
        value: "New",
      },
    ]);
    expect(store.getState().tabs[PATH]?.notice).toBe("Edit meta.yml");
    await store.getState().update(PATH);
    expect(commands[1]).toEqual({ kind: "updateModuleSpec", path: PATH });
    expect(store.getState().tabs[PATH]?.notice).toBe(
      "Update meta.yml from process",
    );
  });

  it("F-604 AR-30: a refused command shows the engine's message as the notice", async () => {
    const { workspace, store, settle } = setup(true);
    await workspace.getState().show(summaryAt(1));
    await workspace.getState().openFile(PATH);
    await settle();
    const outcome = await store.getState().update(PATH);
    expect(outcome?.ok).toBe(false);
    expect(store.getState().tabs[PATH]?.notice).toBe("No main.nf.");
  });
});
