import {
  canvasView,
  defaultWorkflowRef,
  EMPTY_HISTORY,
  type EngineApi,
  type EngineRefusal,
  type LayoutWrite,
  type PortDropResult,
  type Positions,
  type ProjectChange,
  type Projection,
  type ProjectionResult,
  type ProjectSummary,
  type WorkflowRef,
} from "@nf-builder/engine";
import { describe, expect, it, vi } from "vitest";
import {
  CHANGES_TAB_ID,
  changesTabFor,
  closesTab,
  createCanvasStore,
  fileTabFor,
  tabFor,
} from "../src/canvas/canvas-store";
import { toastStore } from "../src/ui/toast-store";

/** The text of the newest toast (F-319): what used to be a notice in the store. */
const lastToast = (): string | undefined =>
  toastStore.getState().toasts.at(-1)?.text.trim();

const range = {
  start: 0,
  end: 0,
  line: 1,
  column: 1,
  endLine: 1,
  endColumn: 1,
};
const ref = (path: string, name: string | null): WorkflowRef => ({
  path,
  name,
  modelled: true,
  typed: true,
  range,
});
const projectionOf = (workflow: WorkflowRef): Projection => ({
  workflow,
  nodes: [],
  edges: [],
  statements: [],
});
const summaryOf = (workflows: WorkflowRef[], revision = 1): ProjectSummary => ({
  revision,
  version: "26.10",
  files: [],
  workflows,
  layout: { state: "absent", message: null },
});

/** A fake engine; `project` answers from `answers` or waits on `gates`. */
/** The pages as the canvas store sees them. */
const pageSpies = () => ({
  show: vi.fn(),
  reset: vi.fn(),
  openFile: vi.fn(),
  reveal: vi.fn(() => false),
  follow: vi.fn(),
});

function fake(
  workflows: WorkflowRef[],
  options: {
    refuse?: boolean;
    nullFor?: string;
    /** The revision the engine answers with (default 1); change it between calls to simulate an edit. */
    revision?: number;
    gates?: Map<string, Promise<void>>;
    details?: (node: string) => Promise<unknown>;
    /** The stored positions `project` answers with. */
    positions?: Positions;
    /** The ids of the projection's nodes (default none); a function is asked at each `project`. */
    nodes?: string[] | (() => string[]);
    /** What `setLayout` answers with (default: the sidecar was written, status ok). */
    setLayout?: (write: LayoutWrite) => Promise<unknown>;
    /** The files `readFile` answers with; any other path is null. */
    files?: Record<string, string>;
    /** The binary files `readBytes` answers with (F-407); `readFile` answers null for them. */
    binary?: Record<string, Uint8Array>;
    /** The paths `schemaKind` answers "rows" for (F-603); any other path answers null. */
    sheets?: string[];
  } = {},
) {
  const calls: string[] = [];
  const writes: LayoutWrite[] = [];
  const engine = {
    open: async () => summaryOf(workflows),
    readFile: async (path: string) => options.files?.[path] ?? null,
    readBytes: async () => {
      throw new Error("openPath must not read bytes");
    },
    schemaKind: async (path: string) => ({
      revision: 1,
      kind: options.sheets?.includes(path) ? "rows" : null,
    }),
    listFiles: async () => ({
      revision: 1,
      files: Object.entries(options.binary ?? {}).map(([path, bytes]) => ({
        path,
        language: "text",
        status: "plain",
        problems: 0,
        binary: true,
        size: bytes.byteLength,
      })),
      registry: [],
    }),
    project: async (
      path: string,
      workflow: string | null,
    ): Promise<ProjectionResult | EngineRefusal> => {
      const key = `${path}#${workflow ?? ""}`;
      calls.push(key);
      await options.gates?.get(key);
      if (options.refuse)
        return {
          ok: false,
          revision: null,
          code: "no-project",
          message: "No project is open.",
          path: null,
          problems: [],
        };
      const found = workflows.find(
        (w) => w.path === path && w.name === workflow,
      );
      return {
        revision: options.revision ?? 1,
        projection:
          found === undefined || key === options.nullFor
            ? null
            : {
                ...projectionOf(found),
                nodes: (typeof options.nodes === "function"
                  ? options.nodes()
                  : (options.nodes ?? [])
                ).map((id) => ({ id })) as never,
              },
        positions: options.positions ?? {},
      };
    },
    setLayout: async (write: LayoutWrite) => {
      writes.push(write);
      return options.setLayout === undefined
        ? {
            revision: 1,
            files: [{ path: ".nf-builder/layout.json", text: "{}" }],
            layout: { state: "ok", message: null },
          }
        : options.setLayout(write);
    },
    details: async (_path: string, _workflow: string | null, node: string) =>
      options.details === undefined
        ? {
            revision: options.revision ?? 1,
            details: {
              node,
              declaration: {
                path: null,
                line: null,
                description: null,
                ports: { inputs: {}, outputs: {} },
                directives: [],
                topics: [],
                operators: [],
                preview: null,
              },
              diagnostics: [],
            },
          }
        : options.details(node),
  } as unknown as EngineApi;
  return { engine, calls, writes };
}

const request = { version: "26.10", files: [] };

describe("F-205 canvas store", () => {
  it("F-205 UX-20: opening a project opens main.nf's entry workflow as the only tab and loads its projection", async () => {
    const wf = [ref("lib.nf", "LIB"), ref("main.nf", null)];
    const store = createCanvasStore(() => fake(wf).engine);
    await store.getState().open(request);
    const s = store.getState();
    expect(s.tabs.map((t) => t.id)).toEqual(["main.nf#"]);
    expect(s.activeTab).toBe("main.nf#");
    expect(s.content.status).toBe("ready");
    expect(s.summary?.revision).toBe(1);
  });

  it("F-205 UX-20: the default tab falls back to another entry workflow, then the first named one; none gives no tab", () => {
    expect(
      defaultWorkflowRef([ref("a.nf", "A"), ref("sub/x.nf", null)])?.path,
    ).toBe("sub/x.nf");
    expect(defaultWorkflowRef([ref("a.nf", "A"), ref("b.nf", "B")])?.name).toBe(
      "A",
    );
    expect(defaultWorkflowRef([])).toBeNull();
  });

  it("F-307 F-210 UX-50: closesTab lets file tabs close, and a workflow tab unless it is the default workflow's", () => {
    const workflows = [ref("main.nf", null), ref("a.nf", "A")];
    const tab = (path: string, name: string | null) => tabFor({ path, name });
    expect(closesTab(tab("main.nf", null), workflows, 2)).toBe(false);
    expect(closesTab(tab("a.nf", "A"), workflows, 2)).toBe(true);
    expect(closesTab(tab("main.nf", null), [], 2)).toBe(false);
    expect(closesTab(fileTabFor("a.txt"), workflows, 2)).toBe(true);
  });

  it("F-714 step 2 UX-20: closesTab lets the default workflow's tab close only when it is the only tab", () => {
    const workflows = [ref("main.nf", null), ref("a.nf", "A")];
    const main = tabFor({ path: "main.nf", name: null });
    expect(closesTab(main, workflows, 1)).toBe(true);
    expect(closesTab(main, workflows, 2)).toBe(false);
    expect(closesTab(tabFor({ path: "a.nf", name: "A" }), workflows, 1)).toBe(
      true,
    );
    // with no workflow there is no default one to keep
    expect(closesTab(main, [], 1)).toBe(false);
  });

  it("F-205 UX-20: a project with no workflow has no tab and no canvas", async () => {
    const store = createCanvasStore(() => fake([]).engine);
    await store.getState().open(request);
    expect(store.getState().tabs).toEqual([]);
    expect(store.getState().content.status).toBe("empty");
  });

  it("F-205 UX-20: openWorkflow adds a tab once and focuses it; selectTab loads that tab", async () => {
    const wf = [ref("main.nf", null), ref("lib.nf", "LIB")];
    const { engine, calls } = fake(wf);
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    await store.getState().openWorkflow("lib.nf", "LIB");
    await store.getState().openWorkflow("lib.nf", "LIB");
    expect(store.getState().tabs.map((t) => t.id)).toEqual([
      "main.nf#",
      "lib.nf#LIB",
    ]);
    expect(store.getState().activeTab).toBe("lib.nf#LIB");
    await store.getState().selectTab("main.nf#");
    const s = store.getState();
    expect(s.activeTab).toBe("main.nf#");
    expect(
      s.content.status === "ready" && s.content.projection.workflow.name,
    ).toBe(null);
    expect(calls.at(-1)).toBe("main.nf#");
  });

  it("F-205: a projection for a superseded tab is ignored", async () => {
    const wf = [ref("main.nf", null), ref("lib.nf", "LIB")];
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { engine } = fake(wf, { gates: new Map([["lib.nf#LIB", gate]]) });
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    const slow = store.getState().openWorkflow("lib.nf", "LIB");
    await store.getState().selectTab("main.nf#");
    release();
    await slow;
    const s = store.getState();
    expect(s.activeTab).toBe("main.nf#");
    expect(
      s.content.status === "ready" && s.content.projection.workflow.path,
    ).toBe("main.nf");
  });

  it("F-205 IO-14: a refusal or a null projection shows an unavailable message", async () => {
    const wf = [ref("main.nf", null)];
    const refused = createCanvasStore(() => fake(wf, { refuse: true }).engine);
    await refused.getState().open(request);
    expect(refused.getState().content).toEqual({
      status: "unavailable",
      message: "No project is open.",
    });
    const nulled = createCanvasStore(
      () => fake(wf, { nullFor: "main.nf#" }).engine,
    );
    await nulled.getState().open(request);
    const content = nulled.getState().content;
    expect(content.status).toBe("unavailable");
    expect(content.status === "unavailable" && content.message).toContain(
      "could not be parsed",
    );
  });

  it("F-205 UX-20: entry tabs are labelled with the file name, named workflows with their name", () => {
    expect(tabFor(ref("pipelines/main.nf", null)).label).toBe("main.nf");
    expect(tabFor(ref("modules/x.nf", "PREPARE")).label).toBe("PREPARE");
    expect(tabFor(ref("main.nf", null)).id).toBe("main.nf#");
  });

  it("F-205 UX-21: the port labels setting is session state, on by default", () => {
    const store = createCanvasStore(() => fake([]).engine);
    expect(store.getState().portLabels).toBe(true);
    store.getState().setPortLabels(false);
    expect(store.getState().portLabels).toBe(false);
  });

  it("F-205 UX-20: show opens the default workflow without calling the engine's open; the hook's open is unsaved", async () => {
    const wf = [ref("main.nf", null)];
    const store = createCanvasStore(() => fake(wf).engine);
    await store.getState().show(summaryOf(wf));
    expect(store.getState().source).toBe("project");
    expect(store.getState().content.status).toBe("ready");
    await store.getState().open(request);
    expect(store.getState().source).toBe("unsaved");
  });

  it("F-205 F-202 UX-20: projectGone resets a stored project's canvas but leaves a hook-opened one", async () => {
    const wf = [ref("main.nf", null)];
    const store = createCanvasStore(() => fake(wf).engine);
    await store.getState().open(request);
    store.getState().projectGone();
    expect(store.getState().summary).not.toBeNull();
    await store.getState().show(summaryOf(wf));
    store.getState().projectGone();
    const s = store.getState();
    expect([s.summary, s.tabs, s.activeTab, s.source]).toEqual([
      null,
      [],
      null,
      null,
    ]);
    expect(s.content.status).toBe("empty");
  });

  it("F-205 F-202: a projection still in flight when the project goes is dropped", async () => {
    const wf = [ref("main.nf", null)];
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const store = createCanvasStore(
      () => fake(wf, { gates: new Map([["main.nf#", gate]]) }).engine,
    );
    const pending = store.getState().show(summaryOf(wf));
    store.getState().projectGone();
    release();
    await pending;
    expect(store.getState().content.status).toBe("empty");
  });

  it("F-205 F-113: a change re-projects the active tab without a loading state, and opens main.nf in a blank project", async () => {
    const wf = [ref("main.nf", null)];
    const { engine, calls } = fake(wf);
    const store = createCanvasStore(() => engine);
    await store.getState().show(summaryOf([]));
    expect(store.getState().tabs).toEqual([]);
    const change = {
      revision: 2,
      files: [],
      remodelled: [],
      history: EMPTY_HISTORY,
      workflows: wf,
    };
    await store.getState().changed(change);
    expect(store.getState().tabs.map((t) => t.id)).toEqual(["main.nf#"]);
    expect(store.getState().content.status).toBe("ready");
    const seen: string[] = [];
    store.subscribe((s) => seen.push(s.content.status));
    await store.getState().changed({ ...change, revision: 3 });
    expect(seen).not.toContain("loading");
    expect(calls).toEqual(["main.nf#", "main.nf#"]);
    expect(store.getState().summary?.revision).toBe(3);
  });

  it("F-205: a change with no project shown does nothing", async () => {
    const store = createCanvasStore(() => fake([]).engine);
    await store.getState().changed({
      revision: 1,
      files: [],
      remodelled: [],
      history: EMPTY_HISTORY,
      workflows: [],
    });
    expect(store.getState().summary).toBeNull();
  });
});

describe("F-719 pages", () => {
  const spies = pageSpies;
  const withPages = (
    engine: EngineApi,
    pages: ReturnType<typeof spies>,
  ): ReturnType<typeof createCanvasStore> =>
    createCanvasStore(
      () => engine,
      () => false,
      undefined,
      undefined,
      pages,
    );
  const changeOf = (files: ProjectChange["files"]): ProjectChange => ({
    revision: 2,
    files,
    remodelled: [],
    workflows: [],
    history: EMPTY_HISTORY,
  });

  it("F-719 step 4 ADR-0131: opening a tab, a callee, a reveal and a focus request each show Workflow", async () => {
    const wf = [ref("main.nf", null), ref("lib.nf", "LIB")];
    const { engine } = fake(wf);
    Object.assign(engine, {
      calleeWorkflow: async () => ({ path: "lib.nf", workflow: "LIB" }),
    });
    const pages = spies();
    const store = withPages(engine, pages);
    await store.getState().open(request);
    expect(pages.show).not.toHaveBeenCalled();
    const once = async (act: () => unknown) => {
      pages.show.mockClear();
      await act();
      expect(pages.show).toHaveBeenCalledTimes(1);
    };
    await once(() => store.getState().openWorkflow("lib.nf", "LIB"));
    await once(() => store.getState().selectTab("main.nf#"));
    await once(() => store.getState().openCallee("n"));
    await once(() => store.getState().revealCode("main.nf", range));
    await once(() => store.getState().focusOn("n"));
    pages.show.mockClear();
    await store.getState().selectTab("nope");
    await store.getState().changed({ ...changeOf([]), workflows: wf });
    expect(pages.show).not.toHaveBeenCalled();
  });

  it("F-719 ADR-0131: opening and closing a project reset the page", async () => {
    const pages = spies();
    const store = withPages(fake([]).engine, pages);
    await store.getState().open(request);
    expect(pages.reset).toHaveBeenCalledTimes(1);
    // a hook-opened project doesn't go
    store.getState().projectGone();
    expect(pages.reset).toHaveBeenCalledTimes(1);
    await store.getState().show(summaryOf([]));
    store.getState().projectGone();
    expect(pages.reset).toHaveBeenCalledTimes(3);
  });

  it("F-719 step 1: summary.files follows a created, deleted and moved file", async () => {
    const main = {
      path: "main.nf",
      language: "nextflow" as const,
      status: "modelled" as const,
      problems: 2,
    };
    const store = createCanvasStore(() => fake([]).engine);
    await store.getState().show({ ...summaryOf([]), files: [main] });
    const paths = () => store.getState().summary?.files.map((f) => f.path);
    const change = (files: ProjectChange["files"]) =>
      store.getState().changed(changeOf(files));
    await change([
      { path: "main.nf", text: "workflow {}" },
      { path: "assets/metro_map.mmd", text: "graph LR" },
      { path: "logo.png", text: null, bytes: new Uint8Array(3) },
    ]);
    expect(store.getState().summary?.files).toEqual([
      main,
      {
        path: "assets/metro_map.mmd",
        language: "text",
        status: "plain",
        problems: 0,
      },
      {
        path: "logo.png",
        language: "text",
        status: "plain",
        problems: 0,
        binary: true,
        size: 3,
      },
    ]);
    // undoing the create arrives as a null text
    await change([{ path: "assets/metro_map.mmd", text: null }]);
    expect(paths()).toEqual(["main.nf", "logo.png"]);
    // a move arrives as a null for the old path and the text or bytes at the new one
    await change([
      { path: "main.nf", text: null },
      { path: "flow.nf", text: "workflow {}" },
      { path: "logo.png", text: null },
      { path: "docs/logo.png", text: null, bytes: new Uint8Array(3) },
    ]);
    expect(paths()).toEqual(["flow.nf", "docs/logo.png"]);
  });
});

describe("F-411 Changes tab", () => {
  it("F-411 UX-20 UX-63: openChanges opens one closable Changes tab and makes it active; a second call focuses it; an edit keeps it; opening another project drops it", async () => {
    const wf = [ref("main.nf", null)];
    const { engine } = fake(wf);
    const store = createCanvasStore(() => engine);
    // no project, no tab
    await store.getState().openChanges();
    expect(store.getState().tabs).toEqual([]);
    await store.getState().show(summaryOf(wf));
    await store.getState().openChanges();
    expect(store.getState().tabs.map((t) => t.id)).toEqual([
      "main.nf#",
      CHANGES_TAB_ID,
    ]);
    expect(store.getState().activeTab).toBe(CHANGES_TAB_ID);
    expect(changesTabFor().kind).toBe("changes");
    expect(store.getState().content.status).toBe("empty");
    await store.getState().selectTab("main.nf#");
    await store.getState().openChanges();
    expect(store.getState().tabs).toHaveLength(2);
    expect(store.getState().activeTab).toBe(CHANGES_TAB_ID);
    // an edit that moves and deletes files leaves it alone
    await store.getState().changed({
      revision: 2,
      files: [{ path: "main.nf", text: null }],
      moves: [{ from: "main.nf", to: "other.nf" }],
      remodelled: [],
      history: EMPTY_HISTORY,
      workflows: wf,
    } as never);
    expect(store.getState().tabs.map((t) => t.id)).toContain(CHANGES_TAB_ID);
    expect(store.getState().activeTab).toBe(CHANGES_TAB_ID);
    // closable
    await store.getState().closeTab(CHANGES_TAB_ID);
    expect(store.getState().tabs.map((t) => t.id)).not.toContain(
      CHANGES_TAB_ID,
    );
    await store.getState().openChanges();
    await store.getState().show(summaryOf(wf));
    expect(store.getState().tabs.map((t) => t.id)).toEqual(["main.nf#"]);
  });
});

describe("F-208 view mode per tab", () => {
  it("F-208 UX-27 AR-30: tabs open in Graph mode; setMode changes only that tab, and selecting a tab keeps its mode", async () => {
    const wf = [ref("main.nf", null), ref("lib.nf", "LIB")];
    const store = createCanvasStore(() => fake(wf).engine);
    await store.getState().open(request);
    await store.getState().openWorkflow("lib.nf", "LIB");
    const modes = () => store.getState().tabs.map((t) => t.mode);
    expect(modes()).toEqual(["graph", "graph"]);
    store.getState().setMode("lib.nf#LIB", "code");
    expect(modes()).toEqual(["graph", "code"]);
    store.getState().setMode("main.nf#", "split");
    await store.getState().selectTab("lib.nf#LIB");
    expect(modes()).toEqual(["split", "code"]);
    await store.getState().selectTab("main.nf#");
    expect(modes()).toEqual(["split", "code"]);
    // an unknown tab changes nothing
    store.getState().setMode("none#", "code");
    expect(modes()).toEqual(["split", "code"]);
  });
});

describe("UX-27 ADR-0127 new tabs open in the last chosen mode", () => {
  const wf = [ref("main.nf", null), ref("lib.nf", "LIB"), ref("two.nf", "TWO")];
  const modeOf = (store: ReturnType<typeof createCanvasStore>, id: string) =>
    store.getState().tabs.find((t) => t.id === id)?.mode;

  it("UX-27 ADR-0127: after chooseMode split, new workflow, meta.yml and Markdown tabs open in Split; open tabs keep theirs; a code-only file stays code", async () => {
    const store = createCanvasStore(() => fake(wf).engine);
    await store.getState().open(request);
    await store.getState().openWorkflow("lib.nf", "LIB");
    expect(store.getState().preferredMode).toBeNull();
    store.getState().chooseMode("lib.nf#LIB", "split");
    expect(store.getState().preferredMode).toBe("split");
    await store.getState().openWorkflow("two.nf", "TWO");
    expect(modeOf(store, "main.nf#")).toBe("graph");
    expect(modeOf(store, "lib.nf#LIB")).toBe("split");
    expect(modeOf(store, "two.nf#TWO")).toBe("split");
    // an open tab selected again keeps its mode
    await store.getState().selectTab("main.nf#");
    expect(modeOf(store, "main.nf#")).toBe("graph");
    await store.getState().openWorkflow("lib.nf", "LIB");
    expect(modeOf(store, "lib.nf#LIB")).toBe("split");
    // the other kinds, by position
    await store.getState().openFile("modules/local/a/meta.yml");
    await store.getState().openFile("README.md");
    await store.getState().openFile("notes.txt");
    expect(modeOf(store, "meta:modules/local/a/meta.yml")).toBe("split");
    expect(modeOf(store, "file:README.md")).toBe("split");
    expect(modeOf(store, "file:notes.txt")).toBe("code");
  });

  it("UX-27 ADR-0127: Code carries too, and choosing the first mode returns new tabs to their defaults", async () => {
    const store = createCanvasStore(() => fake(wf).engine);
    await store.getState().open(request);
    store.getState().chooseMode("main.nf#", "code");
    expect(store.getState().preferredMode).toBe("code");
    await store.getState().openWorkflow("lib.nf", "LIB");
    expect(modeOf(store, "lib.nf#LIB")).toBe("code");
    store.getState().chooseMode("lib.nf#LIB", "graph");
    expect(store.getState().preferredMode).toBeNull();
    await store.getState().openWorkflow("two.nf", "TWO");
    expect(modeOf(store, "two.nf#TWO")).toBe("graph");
  });

  it("UX-27 ADR-0127: a mode the tab refuses is not remembered, and setMode alone never changes what new tabs open in", async () => {
    const store = createCanvasStore(() => fake(wf).engine);
    await store.getState().open(request);
    await store.getState().openFile("notes.txt");
    store.getState().chooseMode("file:notes.txt", "split");
    expect(store.getState().preferredMode).toBeNull();
    store.getState().setMode("main.nf#", "split");
    expect(store.getState().preferredMode).toBeNull();
    await store.getState().openWorkflow("lib.nf", "LIB");
    expect(modeOf(store, "lib.nf#LIB")).toBe("graph");
  });

  it("UX-27 ADR-0127: the choice lasts across projects, and the next project's first tab opens in it", async () => {
    const store = createCanvasStore(() => fake(wf).engine);
    await store.getState().open(request);
    store.getState().chooseMode("main.nf#", "split");
    await store.getState().open(request);
    expect(store.getState().preferredMode).toBe("split");
    expect(modeOf(store, "main.nf#")).toBe("split");
  });
});

/** A fake whose `apply` answers from `outcome`, recording the revisions it was called with. */
function applying(workflows: WorkflowRef[], outcome: unknown) {
  const base = fake(workflows);
  const revisions: number[] = [];
  const engine = {
    ...base.engine,
    apply: async (_command: unknown, revision: number) => {
      revisions.push(revision);
      return outcome;
    },
  } as unknown as EngineApi;
  return { engine, revisions, calls: base.calls };
}

const command = {
  kind: "replaceFileText",
  path: "main.nf",
  text: "workflow {}\n",
} as const;

describe("F-208 apply", () => {
  it("F-208 step 2: apply sends the command at the current revision, then adopts the new revision, records the changed paths and reloads the active projection", async () => {
    const wf = [ref("main.nf", null)];
    const change = {
      ok: true,
      revision: 2,
      files: [{ path: "main.nf", text: "x" }],
      remodelled: ["main.nf"],
      workflows: wf,
      patches: [],
      inverse: [],
    };
    const { engine, revisions, calls } = applying(wf, change);
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    expect(store.getState().lastChange).toBeNull();
    const outcome = await store.getState().apply(command);
    expect(outcome.ok).toBe(true);
    expect(revisions).toEqual([1]);
    expect(store.getState().summary?.revision).toBe(2);
    expect(store.getState().lastChange).toEqual({
      revision: 2,
      paths: ["main.nf"],
    });
    expect(calls).toEqual(["main.nf#", "main.nf#"]);
  });

  it("F-208 step 2 AR-24: a refused command leaves the revision and projection unchanged", async () => {
    const wf = [ref("main.nf", null)];
    const refusal = {
      ok: false,
      revision: 1,
      code: "does-not-parse",
      message: "no",
      path: "main.nf",
      problems: [],
    };
    const { engine, calls } = applying(wf, refusal);
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    const before = store.getState().content;
    const outcome = await store.getState().apply(command);
    expect(outcome).toEqual(refusal);
    expect(store.getState().summary?.revision).toBe(1);
    expect(store.getState().content).toBe(before);
    expect(store.getState().lastChange).toBeNull();
    expect(calls).toEqual(["main.nf#"]);
  });

  it("F-208: a refusal reporting a newer revision adopts it and reloads the projection", async () => {
    const wf = [ref("main.nf", null)];
    const { engine, calls } = applying(wf, {
      ok: false,
      revision: 5,
      code: "stale",
      message: "stale",
      path: null,
      problems: [],
    });
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    await store.getState().apply(command);
    expect(store.getState().summary?.revision).toBe(5);
    expect(calls).toEqual(["main.nf#", "main.nf#"]);
  });

  it("F-208: with no project apply answers no-project", async () => {
    const store = createCanvasStore(() => fake([]).engine);
    const outcome = await store.getState().apply(command);
    expect(outcome.ok === false && outcome.code).toBe("no-project");
  });

  it("F-208 ADR-0004 IO-01: show and projectGone start a new session, and an apply from an old one never reaches the engine", async () => {
    const wf = [ref("main.nf", null)];
    const { engine, revisions } = applying(wf, { ok: true });
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    const first = store.getState().session;
    await store.getState().show(summaryOf(wf), "project");
    const second = store.getState().session;
    expect(second).toBeGreaterThan(first);
    const stale = await store.getState().apply(command, first);
    expect(stale.ok === false && stale.code).toBe("no-project");
    expect(revisions).toEqual([]);
    store.getState().projectGone();
    expect(store.getState().session).toBeGreaterThan(second);
    await store.getState().show(summaryOf(wf), "project");
    await store.getState().apply(command, store.getState().session);
    expect(revisions).toEqual([1]);
  });
});

describe("F-206 selection", () => {
  const wf = [ref("main.nf", null), ref("lib.nf", "LIB")];

  it("F-206 UX-30 AR-30: selecting a node stores it and loads its details", async () => {
    const store = createCanvasStore(() => fake(wf).engine);
    await store.getState().open(request);
    expect(store.getState().selected).toBeNull();
    expect(store.getState().details).toEqual({ status: "idle" });
    const pending = store.getState().select("main.nf#/a");
    expect(store.getState().selected).toBe("main.nf#/a");
    expect(store.getState().details).toEqual({
      status: "loading",
      node: "main.nf#/a",
    });
    await pending;
    const d = store.getState().details;
    expect(d.status === "ready" && [d.node, d.revision]).toEqual([
      "main.nf#/a",
      1,
    ]);
  });

  it("F-206 UX-31: clearing the selection drops pending details", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const store = createCanvasStore(
      () =>
        fake(wf, {
          details: async (node) => {
            await gate;
            return { revision: 1, details: { node } };
          },
        }).engine,
    );
    await store.getState().open(request);
    const pending = store.getState().select("main.nf#/a");
    await store.getState().select(null);
    release();
    await pending;
    expect(store.getState().selected).toBeNull();
    expect(store.getState().details).toEqual({ status: "idle" });
  });

  it("F-206 UX-30: a details result for an older selection, tab or revision is ignored or marked unavailable; a null result clears the selection", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const store = createCanvasStore(
      () =>
        fake(wf, {
          details: async (node) => {
            if (node === "slow") await gate;
            if (node === "gone") return { revision: 1, details: null };
            if (node === "old") return { revision: 0, details: { node } };
            if (node === "refused")
              return { ok: false, code: "no-project", message: "No project." };
            return { revision: 1, details: { node } };
          },
        }).engine,
    );
    await store.getState().open(request);
    const slow = store.getState().select("slow");
    await store.getState().select("fast");
    release();
    await slow;
    expect(store.getState().selected).toBe("fast");
    const fastDetails = store.getState().details;
    expect(fastDetails.status === "ready" && fastDetails.node).toBe("fast");
    await store.getState().select("old");
    expect(store.getState().details).toEqual({
      status: "unavailable",
      node: "old",
      message: "The project changed. Select the node again.",
    });
    await store.getState().select("refused");
    expect(store.getState().details).toEqual({
      status: "unavailable",
      node: "refused",
      message: "No project.",
    });
    await store.getState().select("gone");
    expect(store.getState().selected).toBeNull();
    expect(store.getState().details).toEqual({ status: "idle" });
    // a tab switch while a request is in flight drops the result
    const again = store.getState().select("slow");
    await store.getState().openWorkflow("lib.nf", "LIB");
    await again;
    expect(store.getState().selected).toBeNull();
    expect(store.getState().details).toEqual({ status: "idle" });
  });

  it("F-206 UX-30 UX-31: opening a project, opening a workflow or switching tabs clears the selection", async () => {
    const store = createCanvasStore(() => fake(wf).engine);
    await store.getState().open(request);
    await store.getState().select("a");
    await store.getState().openWorkflow("lib.nf", "LIB");
    expect(store.getState().selected).toBeNull();
    await store.getState().select("b");
    await store.getState().selectTab("main.nf#");
    expect(store.getState().selected).toBeNull();
    await store.getState().select("c");
    await store.getState().open(request);
    expect(store.getState().selected).toBeNull();
    expect(store.getState().details).toEqual({ status: "idle" });
  });

  it("F-206 UX-30: a refresh keeps the selection and loads its details again at the new revision", async () => {
    const options: Parameters<typeof fake>[1] = {};
    const store = createCanvasStore(() => fake(wf, options).engine);
    await store.getState().open(request);
    await store.getState().select("a");
    options.revision = 2;
    await store.getState().changed({
      revision: 2,
      files: [],
      remodelled: [],
      history: EMPTY_HISTORY,
      workflows: wf,
    });
    expect(store.getState().selected).toBe("a");
    const d = store.getState().details;
    expect(d.status === "ready" && d.revision).toBe(2);
  });

  it("F-206 UX-30: details at a newer revision than the canvas show loading, not a stale-selection message", async () => {
    const options: Parameters<typeof fake>[1] = {};
    const store = createCanvasStore(() => fake(wf, options).engine);
    await store.getState().open(request);
    options.revision = 2;
    await store.getState().select("a");
    expect(store.getState().selected).toBe("a");
    expect(store.getState().details).toEqual({ status: "loading", node: "a" });
    await store.getState().changed({
      revision: 2,
      files: [],
      remodelled: [],
      history: EMPTY_HISTORY,
      workflows: wf,
    });
    const d = store.getState().details;
    expect(d.status === "ready" && d.revision).toBe(2);
  });

  it("F-206 UX-30: a refresh that leaves no canvas (unparseable) clears the selection", async () => {
    const options: Parameters<typeof fake>[1] = {};
    const store = createCanvasStore(() => fake(wf, options).engine);
    await store.getState().open(request);
    await store.getState().select("a");
    options.nullFor = "main.nf#";
    await store.getState().changed({
      revision: 2,
      files: [],
      remodelled: [],
      history: EMPTY_HISTORY,
      workflows: wf,
    });
    expect(store.getState().content.status).toBe("unavailable");
    expect(store.getState().selected).toBeNull();
    expect(store.getState().details).toEqual({ status: "idle" });
  });

  describe("F-207 positions", () => {
    const wf = [ref("main.nf", null)];
    const stored: Positions = { a: { x: 1, y: 2 }, b: { x: 30, y: 40 } };
    const tab = "main.nf#";

    it("F-207 IO-02: the stored positions of the projection come with it, with no notice", async () => {
      const store = createCanvasStore(
        () => fake(wf, { positions: stored }).engine,
      );
      await store.getState().open(request);
      const c = store.getState().content;
      if (c.status !== "ready") throw new Error("not ready");
      expect(c.positions).toEqual(stored);
      expect(c.notice).toBeNull();
    });

    it("F-207 IO-02: an unreadable sidecar's message is the layout notice, and once the file is replaced it says so in the past tense", async () => {
      const store = createCanvasStore(
        () =>
          ({
            ...fake(wf, { positions: stored }).engine,
            open: async () => ({
              ...summaryOf(wf),
              layout: {
                state: "invalid",
                message: "The layout file couldn't be read (x).",
              },
            }),
          }) as unknown as EngineApi,
      );
      await store.getState().open(request);
      expect(store.getState().layoutNotice).toBe(
        "The layout file couldn't be read (x).",
      );
      await store.getState().moveNodes({ a: { x: 5, y: 5 } });
      expect(store.getState().summary?.layout.state).toBe("ok");
      expect(store.getState().layoutNotice).toBe(
        "The layout file couldn't be read and was replaced.",
      );
      // later saves leave it as it is
      await store.getState().moveNodes({ a: { x: 6, y: 6 } });
      expect(store.getState().layoutNotice).toBe(
        "The layout file couldn't be read and was replaced.",
      );
    });

    it("F-207 IO-02: a notice about entries dropped from the sidecar stays after the next save", async () => {
      const dropped = "2 layout entries couldn't be read and were dropped.";
      const store = createCanvasStore(
        () =>
          ({
            ...fake(wf, { positions: stored }).engine,
            open: async () => ({
              ...summaryOf(wf),
              layout: { state: "ok", message: dropped },
            }),
          }) as unknown as EngineApi,
      );
      await store.getState().open(request);
      expect(store.getState().layoutNotice).toBe(dropped);
      await store.getState().moveNodes({ a: { x: 5, y: 5 } });
      expect(store.getState().layoutNotice).toBe(dropped);
    });

    it("F-207 step 2: a drag updates positions locally and sends one setLayout with rounded coordinates", async () => {
      const { engine, writes } = fake(wf, { positions: stored });
      const store = createCanvasStore(() => engine);
      await store.getState().open(request);
      await store.getState().moveNodes({ a: { x: 10.4, y: 20.6 } });
      const c = store.getState().content;
      if (c.status !== "ready") throw new Error("not ready");
      expect(c.positions).toEqual({ a: { x: 10, y: 21 }, b: stored.b });
      expect(writes).toEqual([
        {
          revision: 1,
          path: "main.nf",
          workflow: null,
          positions: { a: { x: 10, y: 21 } },
          replace: false,
        },
      ]);
      // the same place again is no move at all
      await store.getState().moveNodes({ a: { x: 10.2, y: 20.8 } });
      expect(writes).toHaveLength(1);
    });

    it("F-207 IO-02: the sidecar's status from a save is kept on the summary, and a refused save shows a notice", async () => {
      const refusal = {
        ok: false,
        revision: null,
        code: "invalid",
        message: "no such node",
        path: null,
        problems: [],
      };
      let answer: unknown = {
        revision: 1,
        files: [],
        layout: { state: "newer", message: "from a newer nf-builder" },
      };
      const store = createCanvasStore(
        () =>
          fake(wf, { positions: stored, setLayout: async () => answer }).engine,
      );
      await store.getState().open(request);
      await store.getState().moveNodes({ a: { x: 5, y: 5 } });
      expect(store.getState().summary?.layout).toEqual({
        state: "newer",
        message: "from a newer nf-builder",
      });
      expect(store.getState().layoutNotice).toBe("from a newer nf-builder");
      answer = refusal;
      await store.getState().moveNodes({ a: { x: 6, y: 6 } });
      const c = store.getState().content;
      if (c.status !== "ready") throw new Error("not ready");
      expect(c.notice).toBe("The positions couldn't be saved (no such node).");
    });

    it("F-207 AR-11: a move the engine refuses as stale is dropped quietly, with no notice", async () => {
      const stale = {
        ok: false,
        revision: 2,
        code: "stale",
        message:
          "The project changed (revision 2, not 1). Nothing was changed.",
        path: null,
        problems: [],
      };
      const { engine, writes } = fake(wf, {
        positions: stored,
        setLayout: async () => stale,
      });
      const store = createCanvasStore(() => engine);
      await store.getState().open(request);
      await store.getState().moveNodes({ a: { x: 5, y: 5 } });
      expect(writes).toHaveLength(1);
      expect(writes[0]?.revision).toBe(1);
      const c = store.getState().content;
      if (c.status !== "ready") throw new Error("not ready");
      expect(c.notice).toBeNull();
    });

    const staleAnswer = {
      ok: false,
      revision: 2,
      code: "stale",
      message: "The project changed (revision 2, not 1). Nothing was changed.",
      path: null,
      problems: [],
    };
    const change = {
      revision: 2,
      files: [],
      remodelled: [],
      history: EMPTY_HISTORY,
      workflows: wf,
    };
    const NOTICE =
      "Your last move couldn't be saved because the workflow changed. Move the node again.";

    it("F-207 AR-11: a move refused as stale is sent again once after the next refresh, when its nodes are still there", async () => {
      let revision = 1;
      let calls = 0;
      const { engine, writes } = fake(wf, {
        positions: stored,
        nodes: ["a", "b"],
        get revision() {
          return revision;
        },
        setLayout: async () => (++calls === 1 ? staleAnswer : { ...ok() }),
      });
      const store = createCanvasStore(() => engine);
      await store.getState().open(request);
      await store.getState().moveNodes({ a: { x: 5, y: 5 } });
      expect(writes).toHaveLength(1);
      revision = 2;
      await store.getState().changed(change);
      expect(writes).toHaveLength(2);
      expect(writes[1]).toEqual({
        revision: 2,
        path: "main.nf",
        workflow: null,
        positions: { a: { x: 5, y: 5 } },
        replace: false,
      });
      const c = store.getState().content;
      if (c.status !== "ready") throw new Error("not ready");
      expect(c.positions.a).toEqual({ x: 5, y: 5 });
      expect(c.notice).toBeNull();
      // sent once only
      await store.getState().changed({ ...change, revision: 3 });
      expect(writes).toHaveLength(2);
    });

    it("F-207 AR-11: a stale move whose node is gone after the refresh shows a notice and isn't sent again", async () => {
      let present = ["a", "b"];
      const { engine, writes } = fake(wf, {
        positions: stored,
        nodes: () => present,
        revision: 2,
        setLayout: async () => staleAnswer,
      });
      const store = createCanvasStore(() => engine);
      await store.getState().open(request);
      await store.getState().moveNodes({ a: { x: 5, y: 5 } });
      present = ["b"];
      await store.getState().changed(change);
      expect(writes).toHaveLength(1);
      const c = store.getState().content;
      if (c.status !== "ready") throw new Error("not ready");
      expect(c.notice).toBe(NOTICE);
    });

    it("F-207 AR-11: a move refused as stale twice shows the notice", async () => {
      const { engine, writes } = fake(wf, {
        positions: stored,
        nodes: ["a", "b"],
        revision: 2,
        setLayout: async () => staleAnswer,
      });
      const store = createCanvasStore(() => engine);
      await store.getState().open(request);
      await store.getState().moveNodes({ a: { x: 5, y: 5 } });
      await store.getState().changed(change);
      expect(writes).toHaveLength(2);
      const c = store.getState().content;
      if (c.status !== "ready") throw new Error("not ready");
      expect(c.notice).toBe(NOTICE);
    });

    it("F-207 ADR-0008: a placement keeps the positions the user set while the layout ran", async () => {
      const { engine, writes } = fake(wf, {
        positions: stored,
        nodes: ["a", "b", "c"],
      });
      const store = createCanvasStore(() => engine);
      await store.getState().open(request);
      // the layout run started here, then the user moved a
      await store.getState().moveNodes({ a: { x: 5, y: 5 } });
      await store.getState().placeNodes(
        { tab, revision: 1 },
        {
          positions: {
            a: { x: 1, y: 2 },
            b: { x: 30, y: 40 },
            c: { x: 9, y: 9 },
          },
          saved: { c: { x: 9, y: 9 } },
          replace: false,
          notice: null,
        },
      );
      const c = store.getState().content;
      if (c.status !== "ready") throw new Error("not ready");
      expect(c.positions).toEqual({
        a: { x: 5, y: 5 },
        b: stored.b,
        c: { x: 9, y: 9 },
      });
      expect(writes.at(-1)?.positions).toEqual({ c: { x: 9, y: 9 } });
    });

    it("F-207 ADR-0008: a placement is stored and saved; with nothing added nothing is sent, and a replace sends the whole set", async () => {
      const { engine, writes } = fake(wf);
      const store = createCanvasStore(() => engine);
      await store.getState().open(request);
      const at = { tab, revision: 1 };
      await store.getState().placeNodes(at, {
        positions: stored,
        saved: stored,
        replace: false,
        notice: null,
      });
      expect(writes).toHaveLength(1);
      await store.getState().placeNodes(at, {
        positions: stored,
        saved: {},
        replace: false,
        notice: "Automatic layout isn't available (x).",
      });
      expect(writes).toHaveLength(1);
      const c = store.getState().content;
      if (c.status !== "ready") throw new Error("not ready");
      expect(c.notice).toBe("Automatic layout isn't available (x).");
      await store.getState().placeNodes(at, {
        positions: stored,
        saved: stored,
        replace: true,
        notice: null,
      });
      expect(writes[1]?.replace).toBe(true);
    });

    it("F-207: a placement for a superseded revision or tab is dropped", async () => {
      const { engine, writes } = fake(wf);
      const store = createCanvasStore(() => engine);
      await store.getState().open(request);
      const placement = {
        positions: stored,
        saved: stored,
        replace: false,
        notice: null,
      };
      await store.getState().placeNodes({ tab, revision: 0 }, placement);
      await store
        .getState()
        .placeNodes({ tab: "other#", revision: 1 }, placement);
      expect(writes).toEqual([]);
      const c = store.getState().content;
      if (c.status !== "ready") throw new Error("not ready");
      expect(c.positions).toEqual({});
    });
  });
});

const ok = () => ({
  revision: 1,
  files: [],
  layout: { state: "ok", message: null },
});

const statusOf = (undoCount: number, redoCount = 0) => ({
  undo: undoCount > 0 ? "Edit main.nf" : null,
  redo: redoCount > 0 ? "Edit main.nf" : null,
  undoCount,
  redoCount,
});

/** A fake whose `apply`, `undo`, `redo` and `history` answer from scripts, logging every call in order. */
function historic(
  workflows: WorkflowRef[],
  script: {
    apply?: (revision: number, options: unknown) => Promise<unknown>;
    undo?: (revision: number) => Promise<unknown>;
    redo?: (revision: number) => Promise<unknown>;
    history?: () => Promise<unknown>;
  },
) {
  const base = fake(workflows);
  const log: string[] = [];
  const engine = {
    ...base.engine,
    apply: async (_c: unknown, revision: number, options: unknown) => {
      log.push(`apply@${revision}`);
      return script.apply?.(revision, options);
    },
    undo: async (revision: number) => {
      log.push(`undo@${revision}`);
      return script.undo?.(revision);
    },
    redo: async (revision: number) => {
      log.push(`redo@${revision}`);
      return script.redo?.(revision);
    },
    history: async () => {
      log.push("history");
      return script.history?.() ?? EMPTY_HISTORY;
    },
  } as unknown as EngineApi;
  return { engine, log, calls: base.calls };
}

const changeAt = (
  revision: number,
  workflows: WorkflowRef[],
  history = statusOf(1),
  extra: object = {},
) => ({
  ok: true,
  revision,
  files: [{ path: "main.nf", text: "x" }],
  remodelled: ["main.nf"],
  workflows,
  history,
  ...extra,
});

describe("F-209 history", () => {
  it("F-209 AR-23: undo and redo send the store's revision, adopt the new revision and history, record the changed paths and reload the active projection", async () => {
    const wf = [ref("main.nf", null)];
    const { engine, log, calls } = historic(wf, {
      undo: async (r) =>
        changeAt(r + 1, wf, statusOf(0, 1), { label: "Edit main.nf" }),
      redo: async (r) =>
        changeAt(r + 1, wf, statusOf(1), { label: "Edit main.nf" }),
    });
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    expect(store.getState().history).toEqual(EMPTY_HISTORY);
    const undone = await store.getState().undo();
    expect(undone.ok).toBe(true);
    expect(log).toEqual(["undo@1"]);
    expect(store.getState().summary?.revision).toBe(2);
    expect(store.getState().history).toEqual(statusOf(0, 1));
    expect(store.getState().lastChange).toEqual({
      revision: 2,
      paths: ["main.nf"],
    });
    expect(store.getState().historyNotice).toBe("Undone: Edit main.nf");
    expect(calls).toEqual(["main.nf#", "main.nf#"]);
    await store.getState().redo();
    expect(log).toEqual(["undo@1", "redo@2"]);
    expect(store.getState().history).toEqual(statusOf(1));
    expect(store.getState().historyNotice).toBe("Redone: Edit main.nf");
  });

  it("F-209: apply, undo and redo run one at a time, each at the revision the previous one produced", async () => {
    const wf = [ref("main.nf", null)];
    const gate: { open: () => void } = { open: () => undefined };
    const held = new Promise<void>((resolve) => {
      gate.open = resolve;
    });
    const { engine, log } = historic(wf, {
      apply: async (r) => {
        await held;
        return changeAt(r + 1, wf);
      },
      undo: async (r) => changeAt(r + 1, wf, statusOf(0, 1), { label: "x" }),
      redo: async (r) => changeAt(r + 1, wf, statusOf(1), { label: "x" }),
    });
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    const all = Promise.all([
      store.getState().apply(command),
      store.getState().undo(),
      store.getState().redo(),
    ]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(log).toEqual(["apply@1"]);
    gate.open();
    await all;
    expect(log).toEqual(["apply@1", "undo@2", "redo@3"]);
    expect(store.getState().summary?.revision).toBe(4);
  });

  it("F-209 F-208: undo and redo first await the registered code-pane flushes, and a flush that apply queues does not deadlock", async () => {
    const wf = [ref("main.nf", null)];
    const { engine, log } = historic(wf, {
      apply: async (r) => changeAt(r + 1, wf),
      undo: async (r) => changeAt(r + 1, wf, statusOf(0, 1), { label: "x" }),
      redo: async (r) => changeAt(r + 1, wf, statusOf(1), { label: "x" }),
    });
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    const unregister = store.getState().registerFlush(async () => {
      log.push("flush");
      await store.getState().apply(command, store.getState().session);
    });
    await store.getState().undo();
    expect(log).toEqual(["flush", "apply@1", "undo@2"]);
    unregister();
    await store.getState().redo();
    expect(log).toEqual(["flush", "apply@1", "undo@2", "redo@3"]);
  });

  it("F-209 ADR-0004 IO-01: an undo or redo from a project that is no longer shown never reaches the engine", async () => {
    const wf = [ref("main.nf", null)];
    const { engine, log } = historic(wf, {});
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    const first = store.getState().session;
    await store.getState().show(summaryOf(wf), "project");
    const a = await store.getState().undo(first);
    const b = await store.getState().redo(first);
    expect(a.ok === false && a.code).toBe("no-project");
    expect(b.ok === false && b.code).toBe("no-project");
    expect(log).toEqual([]);
    const none = createCanvasStore(() => engine);
    const c = await none.getState().undo();
    expect(c.ok === false && c.code).toBe("no-project");
  });

  it("F-209: a stale or no-history refusal adopts a newer revision, refreshes the history, sets the notice and isn't retried", async () => {
    const wf = [ref("main.nf", null)];
    const { engine, log, calls } = historic(wf, {
      undo: async () => ({
        ok: false,
        revision: 4,
        code: "stale",
        message: "The project changed.",
        path: null,
        problems: [],
      }),
      redo: async () => ({
        ok: false,
        revision: 4,
        code: "no-history",
        message: "There is nothing to redo.",
        path: null,
        problems: [],
      }),
      history: async () => statusOf(2),
    });
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    const outcome = await store.getState().undo();
    expect(outcome.ok === false && outcome.code).toBe("stale");
    expect(log).toEqual(["undo@1", "history"]);
    expect(store.getState().summary?.revision).toBe(4);
    expect(store.getState().history).toEqual(statusOf(2));
    expect(store.getState().historyNotice).toBe("The project changed.");
    expect(calls).toEqual(["main.nf#", "main.nf#"]);
    await store.getState().redo();
    expect(store.getState().historyNotice).toBe("There is nothing to redo.");
    expect(log.filter((l) => l.startsWith("undo"))).toHaveLength(1);
  });

  it("F-209 AR-23: a worker failure on undo or redo becomes an internal refusal and a notice, not a rejection", async () => {
    const wf = [ref("main.nf", null)];
    const { engine, log } = historic(wf, {
      undo: async () => {
        throw new Error("worker died");
      },
      redo: async (r) => changeAt(r + 1, wf, statusOf(1), { label: "x" }),
    });
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    const outcome = await store.getState().undo();
    expect(outcome.ok === false && outcome.code).toBe("internal");
    expect(store.getState().historyNotice).toBe("worker died");
    // the queue still works afterwards
    const next = await store.getState().redo();
    expect(next.ok).toBe(true);
    expect(log).toContain("redo@1");
  });

  it("F-209 ADR-0004 IO-01: a key press made while a flush is pending does not act on a project opened meanwhile", async () => {
    const wf = [ref("main.nf", null)];
    const { engine, log } = historic(wf, {
      undo: async (r) => changeAt(r + 1, wf, statusOf(0, 1), { label: "x" }),
    });
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    store.getState().registerFlush(() => gate);
    const pending = store.getState().undo();
    await store.getState().show(summaryOf(wf), "project");
    release();
    const outcome = await pending;
    expect(outcome.ok === false && outcome.code).toBe("no-project");
    expect(log.filter((l) => l.startsWith("undo"))).toEqual([]);
  });

  it("F-209 AR-23: an internal refusal from apply refreshes the history", async () => {
    const wf = [ref("main.nf", null)];
    const { engine, log } = historic(wf, {
      apply: async () => ({
        ok: false,
        revision: 3,
        code: "internal",
        message: "boom",
        path: null,
        problems: [],
      }),
      history: async () => EMPTY_HISTORY,
    });
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    await store.getState().changed({
      revision: 1,
      files: [],
      remodelled: [],
      history: statusOf(2),
      workflows: wf,
    });
    expect(store.getState().history.undoCount).toBe(2);
    await store.getState().apply(command);
    expect(log).toEqual(["apply@1", "history"]);
    expect(store.getState().summary?.revision).toBe(3);
    expect(store.getState().history).toEqual(EMPTY_HISTORY);
  });

  it("F-209 F-301: apply passes group and label to the engine; opening a project resets the history and notice", async () => {
    const wf = [ref("main.nf", null)];
    const seen: unknown[] = [];
    const { engine } = historic(wf, {
      apply: async (r, options) => {
        seen.push(options);
        return changeAt(r + 1, wf, statusOf(1));
      },
      undo: async (r) => changeAt(r + 1, wf, statusOf(0, 1), { label: "x" }),
    });
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    await store
      .getState()
      .apply(command, undefined, { group: "g", label: "Add module" });
    expect(seen).toEqual([{ group: "g", label: "Add module" }]);
    expect(store.getState().history.undoCount).toBe(1);
    await store.getState().undo();
    expect(store.getState().historyNotice).not.toBeNull();
    await store.getState().show(summaryOf(wf), "project");
    expect(store.getState().history).toEqual(EMPTY_HISTORY);
    expect(store.getState().historyNotice).toBeNull();
  });

  it("F-209 F-207: undoing a workflow rename keeps its tab, which follows the name back", async () => {
    const before = [ref("main.nf", null), ref("lib.nf", "OLD")];
    const after = [ref("main.nf", null), ref("lib.nf", "NEW")];
    const { engine } = historic(before, {
      undo: async (r) =>
        changeAt(r + 1, before, statusOf(0, 1), { label: "x" }),
      redo: async (r) => changeAt(r + 1, after, statusOf(1), { label: "x" }),
    });
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    await store.getState().openWorkflow("lib.nf", "OLD");
    store.getState().setMode("lib.nf#OLD", "split");
    // the engine now holds the renamed workflow
    await store.getState().changed({
      revision: 2,
      files: [],
      remodelled: [],
      history: statusOf(1),
      workflows: after,
    });
    const tabs = () => store.getState().tabs.map((t) => [t.id, t.mode]);
    expect(tabs()).toEqual([
      ["main.nf#", "graph"],
      ["lib.nf#NEW", "split"],
    ]);
    expect(store.getState().activeTab).toBe("lib.nf#NEW");
    await store.getState().undo();
    expect(tabs()).toEqual([
      ["main.nf#", "graph"],
      ["lib.nf#OLD", "split"],
    ]);
    expect(store.getState().activeTab).toBe("lib.nf#OLD");
  });

  it("F-209 F-207: a rename onto an id that a stale tab already holds leaves one tab with that id, keeping the renamed tab's mode", async () => {
    const before = [ref("main.nf", null), ref("lib.nf", "OLD")];
    const after = [ref("main.nf", null), ref("lib.nf", "NEW")];
    const { engine } = historic(before, {});
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    await store.getState().openWorkflow("lib.nf", "OLD");
    store.getState().setMode("lib.nf#OLD", "split");
    await store.getState().openWorkflow("lib.nf", "NEW");
    await store.getState().selectTab("lib.nf#OLD");
    await store.getState().changed({
      revision: 2,
      files: [],
      remodelled: [],
      history: statusOf(1),
      workflows: after,
    });
    const tabs = store.getState().tabs.map((t) => [t.id, t.mode]);
    expect(tabs).toEqual([
      ["main.nf#", "graph"],
      ["lib.nf#NEW", "split"],
    ]);
    expect(store.getState().activeTab).toBe("lib.nf#NEW");
  });

  it("F-309 F-209: applyFix runs in the store queue after the registered code-pane flushes, at the given revision, and adopts the result like apply", async () => {
    const wf = [ref("main.nf", null)];
    const { engine, log } = historic(wf, {
      apply: async (r) => changeAt(r + 1, wf),
    });
    const fixes: unknown[][] = [];
    (engine as unknown as Record<string, unknown>).applyFix = async (
      ...args: unknown[]
    ) => {
      log.push(`applyFix@${args[1]}`);
      fixes.push(args);
      return changeAt(3, wf, statusOf(1), { label: "Fix it" });
    };
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    store.getState().registerFlush(async () => {
      log.push("flush");
      await store.getState().apply(command, store.getState().session);
    });
    const fix = { title: "Fix it", path: "main.nf", edits: [] };
    const outcome = await store
      .getState()
      .applyFix(fix, 1, store.getState().session, { label: "Fix it" });
    expect(outcome.ok).toBe(true);
    expect(log).toEqual(["flush", "apply@1", "applyFix@1"]);
    expect(fixes[0]?.[2]).toEqual({ label: "Fix it" });
    expect(store.getState().summary?.revision).toBe(3);
    expect(store.getState().history).toEqual(statusOf(1));
    // a fix from a project that is no longer shown never reaches the engine
    const old = store.getState().session;
    await store.getState().show(summaryOf(wf), "project");
    const refused = await store.getState().applyFix(fix, 1, old);
    expect(refused.ok === false && refused.code).toBe("no-project");
    expect(log.filter((l) => l.startsWith("applyFix"))).toHaveLength(1);
  });

  it("F-309 UX-20: openFile adds one Code-only file tab per path; activating it loads no projection and clears the selection", async () => {
    const wf = [ref("main.nf", null)];
    const { engine, calls } = fake(wf);
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    await store.getState().select("main.nf#/x");
    expect(store.getState().selected).not.toBeNull();
    const before = calls.length;
    await store.getState().openFile("modules/local/legacy_count/main.nf");
    await store.getState().openFile("modules/local/legacy_count/main.nf");
    const s = store.getState();
    const files = s.tabs.filter((t) => t.kind === "file");
    expect(files).toEqual([
      {
        id: "file:modules/local/legacy_count/main.nf",
        kind: "file",
        path: "modules/local/legacy_count/main.nf",
        workflow: null,
        label: "legacy_count/main.nf",
        title: "modules/local/legacy_count/main.nf",
        mode: "code",
        readOnly: null,
      },
    ]);
    expect(s.activeTab).toBe(files[0]?.id);
    expect(s.content.status).toBe("empty");
    expect(s.selected).toBeNull();
    expect(calls).toHaveLength(before);
    // back to the workflow tab loads it again; the file tab stays
    await store.getState().selectTab("main.nf#");
    expect(store.getState().content.status).toBe("ready");
    expect(store.getState().tabs.map((t) => t.id)).toEqual([
      "main.nf#",
      "file:modules/local/legacy_count/main.nf",
    ]);
    // another file name is the label as it is
    await store.getState().openFile("notes.txt");
    expect(store.getState().tabs.at(-1)?.label).toBe("notes.txt");
  });

  it("F-309 UX-20: openFile on a .nf file that has a workflow opens that workflow's canvas tab instead", async () => {
    const wf = [ref("main.nf", null), ref("lib.nf", "LIB")];
    const store = createCanvasStore(() => fake(wf).engine);
    await store.getState().open(request);
    await store.getState().openFile("lib.nf");
    expect(store.getState().activeTab).toBe("lib.nf#LIB");
    expect(store.getState().tabs.some((t) => t.kind === "file")).toBe(false);
    expect(store.getState().content.status).toBe("ready");
  });

  it("F-309: a change with a file tab active re-projects nothing", async () => {
    const wf = [ref("main.nf", null)];
    const { engine, calls } = fake(wf);
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    await store.getState().openFile("conf/base.txt");
    const before = calls.length;
    await store.getState().changed({
      revision: 2,
      workflows: wf,
      files: [{ path: "conf/base.txt" }],
      history: EMPTY_HISTORY,
    } as never);
    expect(calls).toHaveLength(before);
    expect(store.getState().activeTab).toBe("file:conf/base.txt");
    expect(store.getState().summary?.revision).toBe(2);
  });

  it("F-309 UX-20 F-209: a change that deletes a file closes its file tab, and the previous tab takes over when it was active", async () => {
    const wf = [ref("main.nf", null)];
    const store = createCanvasStore(() => fake(wf).engine);
    await store.getState().open(request);
    await store.getState().openFile("modules/a.nf");
    await store.getState().openFile("modules/b.nf");
    const change = (files: { path: string; text: string | null }[]) =>
      ({
        revision: 2,
        workflows: wf,
        files,
        history: EMPTY_HISTORY,
      }) as never;
    // a background file tab goes without moving the active one
    await store
      .getState()
      .changed(change([{ path: "modules/a.nf", text: null }]));
    expect(store.getState().tabs.map((t) => t.id)).toEqual([
      "main.nf#",
      "file:modules/b.nf",
    ]);
    expect(store.getState().activeTab).toBe("file:modules/b.nf");
    // an edited (not deleted) file keeps its tab
    await store
      .getState()
      .changed(change([{ path: "modules/b.nf", text: "x" }]));
    expect(store.getState().tabs).toHaveLength(2);
    // the active file tab goes: the previous tab, with its canvas, takes over
    await store
      .getState()
      .changed(change([{ path: "modules/b.nf", text: null }]));
    expect(store.getState().tabs.map((t) => t.id)).toEqual(["main.nf#"]);
    expect(store.getState().activeTab).toBe("main.nf#");
    expect(store.getState().content.status).toBe("ready");
  });

  it("F-313 UX-20: a deleted script's workflow and file tabs close, and a moved file's tab follows", async () => {
    const wf = [ref("main.nf", null), ref("flows/sub.nf", "SUB")];
    const store = createCanvasStore(() => fake(wf).engine);
    await store.getState().open(request);
    await store.getState().openWorkflow("flows/sub.nf", "SUB");
    await store.getState().openFile("notes/a.md");
    await store.getState().openFile("flows/helper.nf");
    await store.getState().changed({
      revision: 2,
      workflows: [ref("main.nf", null)],
      files: [
        { path: "flows/sub.nf", text: null },
        { path: "flows/helper.nf", text: null },
      ],
      history: EMPTY_HISTORY,
    } as never);
    expect(store.getState().tabs.map((t) => t.id)).toEqual([
      "main.nf#",
      "file:notes/a.md",
    ]);
    // a move: the file tab follows the file
    await store.getState().changed({
      revision: 3,
      workflows: [ref("main.nf", null)],
      files: [
        { path: "notes/a.md", text: null },
        { path: "docs/a.md", text: "x" },
      ],
      moves: [{ from: "notes/a.md", to: "docs/a.md" }],
      history: EMPTY_HISTORY,
    } as never);
    expect(store.getState().tabs.map((t) => t.id)).toEqual([
      "main.nf#",
      "file:docs/a.md",
    ]);
  });

  it("F-720 F-303: a change's moves and deletions reach the pages, and a file tab renamed to a page file is dropped", async () => {
    const wf = [ref("main.nf", null)];
    const { engine } = fake(wf, { files: { "notes.json": "{}" } });
    const pages = pageSpies();
    const store = createCanvasStore(
      () => engine,
      undefined,
      undefined,
      undefined,
      pages,
    );
    await store.getState().open(request);
    await store.getState().openFile("notes.json");
    await store.getState().changed({
      revision: 2,
      workflows: wf,
      files: [
        { path: "notes.json", text: null },
        { path: "nextflow_schema.json", text: "{}" },
      ],
      moves: [{ from: "notes.json", to: "nextflow_schema.json" }],
      history: EMPTY_HISTORY,
    } as never);
    expect(pages.follow).toHaveBeenLastCalledWith(
      [{ from: "notes.json", to: "nextflow_schema.json" }],
      new Set(["notes.json"]),
    );
    expect(store.getState().tabs.map((t) => t.id)).toEqual(["main.nf#"]);
    expect(store.getState().activeTab).toBe("main.nf#");
  });

  it("F-313 UX-20: a moved script's workflow tab follows it", async () => {
    const wf = [ref("main.nf", null), ref("flows/sub.nf", "SUB")];
    const store = createCanvasStore(() => fake(wf).engine);
    await store.getState().open(request);
    await store.getState().openWorkflow("flows/sub.nf", "SUB");
    await store.getState().changed({
      revision: 2,
      workflows: [ref("main.nf", null), ref("lib/sub.nf", "SUB")],
      files: [
        { path: "flows/sub.nf", text: null },
        { path: "lib/sub.nf", text: "x" },
      ],
      moves: [{ from: "flows", to: "lib" }],
      history: EMPTY_HISTORY,
    } as never);
    expect(store.getState().tabs.map((t) => t.id)).toEqual([
      "main.nf#",
      "lib/sub.nf#SUB",
    ]);
    expect(store.getState().activeTab).toBe("lib/sub.nf#SUB");
  });

  it("F-210 UX-20: closeTab closes a file tab and activates its previous neighbour, else the next, else none; workflow tabs stay", async () => {
    const wf = [ref("main.nf", null)];
    const { engine, calls } = fake(wf);
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    await store.getState().openFile("a.txt");
    await store.getState().openFile("b.txt");
    await store.getState().openFile("c.txt");
    // a background tab goes without moving the active one
    await store.getState().closeTab("file:a.txt");
    expect(store.getState().activeTab).toBe("file:c.txt");
    // the active tab goes: the previous tab takes over
    await store.getState().closeTab("file:c.txt");
    expect(store.getState().activeTab).toBe("file:b.txt");
    // a workflow tab can't be closed here
    await store.getState().closeTab("main.nf#");
    expect(store.getState().tabs.map((t) => t.id)).toEqual([
      "main.nf#",
      "file:b.txt",
    ]);
    await store.getState().closeTab("file:b.txt");
    expect(store.getState().activeTab).toBe("main.nf#");
    expect(store.getState().content.status).toBe("ready");
    // the first tab goes when it is active: the next takes over, and with none left nothing is active
    await store.getState().openFile("d.txt");
    await store.getState().selectTab("file:d.txt");
    await store.getState().closeTab("file:d.txt");
    expect(store.getState().activeTab).toBe("main.nf#");
    expect(calls.length).toBeGreaterThan(0);
  });

  it("F-319 UX-27: a viewport is kept per tab for the session, and cleared when a tab closes and when a project opens or closes", async () => {
    const wf = [ref("main.nf", null)];
    const store = createCanvasStore(() => fake(wf).engine);
    await store.getState().open(request);
    await store.getState().openFile("a.txt");
    store.getState().setViewport("main.nf#", { x: 10, y: 20, zoom: 0.5 }, true);
    store.getState().setViewport("file:a.txt", { x: 1, y: 2, zoom: 1 }, false);
    expect(store.getState().viewports.get("main.nf#")).toEqual({
      x: 10,
      y: 20,
      zoom: 0.5,
      user: true,
    });
    // switching away and back keeps it
    await store.getState().selectTab("file:a.txt");
    await store.getState().selectTab("main.nf#");
    expect(store.getState().viewports.get("main.nf#")?.zoom).toBe(0.5);
    await store.getState().closeTab("file:a.txt");
    expect(store.getState().viewports.has("file:a.txt")).toBe(false);
    expect(store.getState().viewports.has("main.nf#")).toBe(true);
    store.getState().projectGone();
    await store.getState().open(request);
    expect(store.getState().viewports.size).toBe(0);
  });

  it("F-601 UX-20 ADR-0132: openFile opens a .config file on its page, not in a tab, and other files as file tabs", async () => {
    const wf = [ref("main.nf", null)];
    const { engine, calls } = fake(wf);
    const pages = pageSpies();
    const store = createCanvasStore(
      () => engine,
      undefined,
      undefined,
      undefined,
      pages,
    );
    await store.getState().open(request);
    const before = calls.length;
    await store.getState().openFile("conf/base.config");
    expect(pages.openFile).toHaveBeenLastCalledWith(
      "config",
      "conf/base.config",
    );
    // a config file is never projected
    expect(calls).toHaveLength(before);
    expect(store.getState().tabs.map((t) => t.id)).toEqual(["main.nf#"]);
    await store.getState().openFile("notes.txt");
    expect(store.getState().tabs.map((t) => [t.id, t.kind, t.mode])).toEqual([
      ["main.nf#", "workflow", "graph"],
      ["file:notes.txt", "file", "code"],
    ]);
  });

  it("F-603 FI-13 ADR-0132: a .json file the engine calls a samplesheet schema opens on its page; a null answer, or no answer, opens a file tab", async () => {
    const wf = [ref("main.nf", null)];
    const { engine } = fake(wf, {
      files: { "assets/schema_input.json": "{}", "data/other.json": "{}" },
      sheets: ["assets/schema_input.json"],
    });
    const pages = pageSpies();
    const store = createCanvasStore(
      () => engine,
      undefined,
      undefined,
      undefined,
      pages,
    );
    await store.getState().open(request);
    await store.getState().openFile("assets/schema_input.json");
    expect(pages.openFile).toHaveBeenLastCalledWith(
      "samplesheets",
      "assets/schema_input.json",
    );
    expect(await store.getState().openPath("assets/schema_input.json")).toBe(
      "page",
    );
    expect(await store.getState().openPath("data/other.json")).toBe("file");
    expect(store.getState().tabs.map((t) => [t.id, t.kind, t.mode])).toEqual([
      ["main.nf#", "workflow", "graph"],
      ["file:data/other.json", "file", "code"],
    ]);
    // an engine that throws leaves a file tab
    const broken = createCanvasStore(
      () =>
        ({
          ...engine,
          schemaKind: async () => {
            throw new Error("gone");
          },
        }) as never,
    );
    await broken.getState().open(request);
    await broken.getState().openPath("assets/schema_input.json");
    expect(broken.getState().tabs.at(-1)?.kind).toBe("file");
  });

  it("F-602 UX-20 ADR-0132: openFile and openPath open the root nextflow_schema.json on the Parameters page, never as a tab; another JSON file is a file tab", async () => {
    const wf = [ref("main.nf", null)];
    const { engine, calls } = fake(wf, {
      files: { "nextflow_schema.json": "{}", "data/other.json": "{}" },
    });
    const pages = pageSpies();
    const store = createCanvasStore(
      () => engine,
      undefined,
      undefined,
      undefined,
      pages,
    );
    await store.getState().open(request);
    const before = calls.length;
    const tabs = store.getState().tabs;
    const content = store.getState().content;
    pages.show.mockClear();
    await store.getState().openFile("nextflow_schema.json");
    expect(await store.getState().openPath("nextflow_schema.json")).toBe(
      "page",
    );
    expect(pages.openFile.mock.calls).toEqual([
      ["params", "nextflow_schema.json"],
      ["params", "nextflow_schema.json"],
    ]);
    // the Workflow page is as it was, and nothing is projected
    expect(pages.show).not.toHaveBeenCalled();
    expect(store.getState().tabs).toBe(tabs);
    expect(store.getState().activeTab).toBe("main.nf#");
    expect(store.getState().content).toBe(content);
    expect(calls).toHaveLength(before);
    await store.getState().openPath("data/other.json");
    expect(store.getState().tabs.map((t) => [t.id, t.kind, t.mode])).toEqual([
      ["main.nf#", "workflow", "graph"],
      ["file:data/other.json", "file", "code"],
    ]);
  });

  it("F-716 F-720 UX-20 ADR-0132: openFile and openPath open assets/metro_map.mmd on the Metro map page, never as a tab; another .mmd is a file tab", async () => {
    const wf = [ref("main.nf", null)];
    const { engine } = fake(wf, {
      files: { "assets/metro_map.mmd": "graph LR", "docs/flow.mmd": "x" },
    });
    const pages = pageSpies();
    const store = createCanvasStore(
      () => engine,
      undefined,
      undefined,
      undefined,
      pages,
    );
    await store.getState().open(request);
    await store.getState().openFile("assets/metro_map.mmd");
    expect(await store.getState().openPath("assets/metro_map.mmd")).toBe(
      "page",
    );
    expect(pages.openFile.mock.calls).toEqual([
      ["metro", "assets/metro_map.mmd"],
      ["metro", "assets/metro_map.mmd"],
    ]);
    await store.getState().openPath("docs/flow.mmd");
    expect(store.getState().tabs.map((t) => [t.id, t.kind, t.mode])).toEqual([
      ["main.nf#", "workflow", "graph"],
      ["file:docs/flow.mmd", "file", "code"],
    ]);
  });

  it("F-724 UX-16 UX-20: openFile and openPath open another metro map on the page too; one in a module stays a tab", async () => {
    const wf = [ref("main.nf", null)];
    const metro = "%%metro title: x\ngraph LR";
    const { engine } = fake(wf, {
      files: { "docs/flow.mmd": metro, "modules/a/map.mmd": metro },
    });
    engine.listFiles = async () =>
      ({
        revision: 1,
        files: ["docs/flow.mmd", "modules/a/map.mmd"].map((path) => ({ path })),
      }) as never;
    const pages = pageSpies();
    const store = createCanvasStore(
      () => engine,
      undefined,
      undefined,
      undefined,
      pages,
    );
    await store.getState().open(request);
    await store.getState().openFile("docs/flow.mmd");
    expect(await store.getState().openPath("docs/flow.mmd")).toBe("page");
    expect(pages.openFile.mock.calls).toEqual([
      ["metro", "docs/flow.mmd"],
      ["metro", "docs/flow.mmd"],
    ]);
    await store.getState().openPath("modules/a/map.mmd");
    expect(store.getState().tabs.at(-1)?.id).toBe("file:modules/a/map.mmd");
  });

  it("F-720 ADR-0132: opening a page file closes a tab that still holds it", async () => {
    const wf = [ref("main.nf", null)];
    const sheets: string[] = [];
    const { engine } = fake(wf, {
      files: { "data/sheet.json": "{}" },
      sheets,
    });
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    await store.getState().openFile("data/sheet.json");
    expect(store.getState().activeTab).toBe("file:data/sheet.json");
    // the file became a samplesheet schema while its tab was open
    sheets.push("data/sheet.json");
    await store.getState().openFile("data/sheet.json");
    expect(store.getState().tabs.map((t) => t.id)).toEqual(["main.nf#"]);
    expect(store.getState().activeTab).toBe("main.nf#");
  });

  it("F-720 UX-03 ADR-0132: revealCode stays on a page that shows the file, else shows Workflow", async () => {
    const pages = pageSpies();
    const store = createCanvasStore(
      () => fake([]).engine,
      undefined,
      undefined,
      undefined,
      pages,
    );
    pages.reveal.mockReturnValueOnce(true);
    store.getState().revealCode("nextflow_schema.json", { start: 1, end: 2 });
    expect(pages.show).not.toHaveBeenCalled();
    expect(store.getState().reveal).toMatchObject({
      path: "nextflow_schema.json",
      start: 1,
      end: 2,
    });
    store.getState().revealCode("main.nf", { start: 0, end: 1 });
    expect(pages.show).toHaveBeenCalledTimes(1);
  });

  it("F-601 ADR-0132: changed() hands moves and deletions of config files to the pages, and a file tab renamed to a .config path goes", async () => {
    const wf = [ref("main.nf", null)];
    const { engine } = fake(wf);
    const pages = pageSpies();
    const store = createCanvasStore(
      () => engine,
      undefined,
      undefined,
      undefined,
      pages,
    );
    await store.getState().open(request);
    await store.getState().openFile("conf/a.txt");
    const moves = [{ from: "conf/a.txt", to: "conf/a.config" }];
    await store.getState().changed({
      revision: 2,
      workflows: wf,
      files: [
        { path: "conf/a.txt", text: null },
        { path: "conf/a.config", text: "x" },
      ],
      moves,
      history: EMPTY_HISTORY,
    } as never);
    expect(pages.follow).toHaveBeenLastCalledWith(
      moves,
      new Set(["conf/a.txt"]),
    );
    expect(store.getState().tabs.map((t) => t.id)).toEqual(["main.nf#"]);
    expect(store.getState().activeTab).toBe("main.nf#");
    expect(store.getState().content.status).toBe("ready");
  });

  it("F-210 IO-02: a .nf-builder/ file tab is read-only, any other is not", async () => {
    const store = createCanvasStore(() => fake([ref("main.nf", null)]).engine);
    await store.getState().open(request);
    await store.getState().openFile(".nf-builder/layout.json");
    await store.getState().openFile("README.md");
    const byPath = Object.fromEntries(
      store.getState().tabs.map((t) => [t.path, t.readOnly]),
    );
    expect(byPath).toEqual({
      "main.nf": null,
      ".nf-builder/layout.json": "managed",
      "README.md": null,
    });
  });

  it("F-309 AR-30: revealCode and focusOn record requests with rising sequence numbers, holding offsets and ids, never text", async () => {
    const store = createCanvasStore(() => fake([ref("main.nf", null)]).engine);
    await store.getState().open(request);
    expect(store.getState().reveal).toBeNull();
    store.getState().revealCode("main.nf", { start: 3, end: 9 });
    store.getState().revealCode("main.nf", { start: 3, end: 9 });
    expect(store.getState().reveal).toEqual({
      path: "main.nf",
      start: 3,
      end: 9,
      seq: 2,
    });
    store.getState().focusOn("main.nf#/x");
    store.getState().focusOn("main.nf#/x");
    expect(store.getState().focusNode).toEqual({ id: "main.nf#/x", seq: 4 });
    // sequence numbers keep rising across projects
    await store.getState().show(summaryOf([ref("main.nf", null)]));
    expect(store.getState().reveal).toBeNull();
    store.getState().revealCode("main.nf", { start: 0, end: 1 });
    expect(store.getState().reveal?.seq).toBe(5);
  });
});

describe("F-703 read-only canvas store", () => {
  const wf = [ref("main.nf", null)];
  const stored: Positions = { a: { x: 1, y: 2 }, b: { x: 3, y: 4 } };

  it("F-703 UX-04 AR-24 AR-23: read-only apply, undo and redo are refused with code read-only without calling the engine", async () => {
    const { engine, log } = historic(wf, {});
    const store = createCanvasStore(
      () => engine,
      () => true,
    );
    await store.getState().open(request);
    const outcomes = [
      await store.getState().apply(command),
      await store.getState().undo(),
      await store.getState().redo(),
    ];
    for (const o of outcomes) {
      expect(o.ok).toBe(false);
      if (o.ok) continue;
      expect(o.code).toBe("read-only");
      expect(o.message).toBe(
        "Editing needs a larger screen or a wider window.",
      );
    }
    expect(log).toEqual([]);
  });

  it("F-703 UX-04 F-309: a read-only quick fix is refused with code read-only without calling the engine", async () => {
    const calls: string[] = [];
    const engine = {
      ...fake(wf).engine,
      applyFix: async () => {
        calls.push("applyFix");
        return changeAt(2, wf);
      },
    } as unknown as EngineApi;
    const store = createCanvasStore(
      () => engine,
      () => true,
    );
    await store.getState().open(request);
    const outcome = await store
      .getState()
      .applyFix({ title: "x", path: "main.nf", edits: [] }, 1);
    expect(outcome.ok === false && outcome.code).toBe("read-only");
    expect(calls).toEqual([]);
  });

  it("F-703 UX-04 F-207: read-only placements are shown but never saved, and moves are ignored", async () => {
    const { engine, writes } = fake(wf, {
      positions: stored,
      nodes: ["a", "b", "c"],
    });
    const store = createCanvasStore(
      () => engine,
      () => true,
    );
    await store.getState().open(request);
    await store.getState().moveNodes({ a: { x: 50, y: 50 } });
    await store.getState().placeNodes(
      { tab: "main.nf#", revision: 1 },
      {
        positions: { c: { x: 9, y: 9 } },
        saved: { c: { x: 9, y: 9 } },
        replace: false,
        notice: null,
      },
    );
    const c = store.getState().content;
    if (c.status !== "ready") throw new Error("not ready");
    expect(c.positions).toEqual({ ...stored, c: { x: 9, y: 9 } });
    expect(writes).toEqual([]);
  });

  it("F-703 F-209: flushEdits awaits every registered code-pane flush, and one failing flush doesn't stop the others", async () => {
    const store = createCanvasStore(() => fake(wf).engine);
    const done: string[] = [];
    store.getState().registerFlush(async () => {
      throw new Error("boom");
    });
    store.getState().registerFlush(async () => {
      await new Promise((r) => setTimeout(r, 5));
      done.push("b");
    });
    await expect(store.getState().flushEdits()).resolves.toBeUndefined();
    expect(done).toEqual(["b"]);
  });

  it("F-703: once editable again, apply reaches the engine", async () => {
    const { engine, log } = historic(wf, {
      apply: async (r) => changeAt(r + 1, wf),
    });
    let readOnly = true;
    const store = createCanvasStore(
      () => engine,
      () => readOnly,
    );
    await store.getState().open(request);
    await store.getState().apply(command);
    expect(log).toEqual([]);
    readOnly = false;
    const outcome = await store.getState().apply(command);
    expect(outcome.ok).toBe(true);
    expect(log).toEqual(["apply@1"]);
  });

  it("F-605 FI-30 UX-20: a Markdown file tab opens in Preview and another file tab in Code; neither loads a projection", async () => {
    const wf = [ref("main.nf", null)];
    const { engine, calls } = fake(wf);
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    const before = calls.length;
    await store.getState().openFile("README.md");
    await store.getState().openFile("conf/params.yml");
    await store.getState().openFile("README.MD");
    const modes = Object.fromEntries(
      store.getState().tabs.map((t) => [t.path, t.mode]),
    );
    expect(modes).toEqual({
      "main.nf": "graph",
      "README.md": "preview",
      "conf/params.yml": "code",
      "README.MD": "code",
    });
    expect(calls).toHaveLength(before);
    // the mode of a Markdown tab is kept for the session; a plain file tab has no mode to set
    store.getState().setMode("file:README.md", "split");
    store.getState().setMode("file:conf/params.yml", "split");
    const tabs = store.getState().tabs;
    expect(tabs.find((t) => t.path === "README.md")?.mode).toBe("split");
    expect(tabs.find((t) => t.path === "conf/params.yml")?.mode).toBe("code");
  });

  it("F-605 UX-52: openPath opens a workflow file's default workflow tab, opens other files in a file tab, and reports a missing path without adding a tab", async () => {
    const wf = [ref("main.nf", null), ref("lib.nf", "LIB")];
    const store = createCanvasStore(
      () =>
        fake(wf, { files: { "README.md": "# Hi", "lib/x.nf": "def f() {}" } })
          .engine,
    );
    await store.getState().open(request);
    expect(await store.getState().openPath("lib.nf")).toBe("workflow");
    expect(store.getState().activeTab).toBe("lib.nf#LIB");
    expect(await store.getState().openPath("README.md")).toBe("file");
    expect(store.getState().activeTab).toBe("file:README.md");
    expect(
      store.getState().tabs.find((t) => t.path === "README.md")?.mode,
    ).toBe("preview");
    expect(await store.getState().openPath("lib/x.nf")).toBe("file");
    const count = store.getState().tabs.length;
    expect(await store.getState().openPath("docs/usage.md")).toBe("missing");
    expect(store.getState().tabs).toHaveLength(count);
    expect(store.getState().activeTab).toBe("file:lib/x.nf");
  });

  it("F-407 FI-32: openPath on a binary file returns binary, opens no tab and raises the notice", async () => {
    const wf = [ref("main.nf", null)];
    const store = createCanvasStore(
      () =>
        fake(wf, {
          files: { "README.md": "# Hi" },
          binary: { "assets/logo.png": new Uint8Array([137, 80, 0]) },
        }).engine,
    );
    await store.getState().open(request);
    await store.getState().openPath("README.md");
    const tabs = store.getState().tabs.length;
    expect(await store.getState().openPath("assets/logo.png")).toBe("binary");
    expect(store.getState().tabs).toHaveLength(tabs);
    expect(store.getState().activeTab).toBe("file:README.md");
    const notice = toastStore.getState().toasts.at(-1);
    expect(notice?.text).toBe(
      "logo.png is a binary file. nf-builder keeps it and exports it unchanged but can't open it.",
    );
    expect(notice?.tone).toBe("info");
  });

  it("F-605 AR-30: file tabs hold paths and modes, never text", async () => {
    const wf = [ref("main.nf", null)];
    const store = createCanvasStore(
      () => fake(wf, { files: { "README.md": "SECRET-TEXT" } }).engine,
    );
    await store.getState().open(request);
    await store.getState().openPath("README.md");
    expect(JSON.stringify(store.getState().tabs)).not.toContain("SECRET-TEXT");
  });
});

describe("F-301 addFromPalette", () => {
  const wf = [ref("main.nf", null)];
  const NODE = "main.nf#/NEW_PROCESS@1";
  const callNode = (id: string) => ({
    id,
    kind: "call",
    label: id.slice(id.indexOf("/") + 1, id.indexOf("@")),
    callee: { status: "unparsed" },
    inputs: [],
    outputs: [],
  });

  /** A fake engine where an addCall makes the node appear and bumps the revision. */
  function adding(
    options: {
      refuseCall?: boolean;
      throwCall?: boolean;
      name?: string;
      fresh?: EngineRefusal;
      node?: { kind: string; notIn: string[] };
    } = {},
  ) {
    const name = options.name ?? "NEW_PROCESS";
    const log: string[] = [];
    const applies: { command: { kind: string }; options: unknown }[] = [];
    const writes: LayoutWrite[] = [];
    const undos: unknown[] = [];
    let revision = 1;
    let called = false;
    const engine = {
      open: async () => summaryOf(wf),
      project: async (): Promise<ProjectionResult> => ({
        revision,
        projection: {
          ...projectionOf(wf[0] as WorkflowRef),
          nodes: called ? [callNode(`main.nf#/${name}@1`)] : [],
        } as never,
        positions: {},
      }),
      // the worker's plan for a process or workflow add (F-314): the same commands the page built itself before
      paletteAddPlan: async (request: {
        item: string;
        target: { path: string; workflow: string | null };
      }) => {
        log.push(`fresh:${request.item}:${request.target.path}`);
        if (options.fresh) return options.fresh;
        return {
          revision,
          label: `Add ${request.item} ${name}`,
          name,
          path: `modules/local/${name.toLowerCase()}/main.nf`,
          commands: [
            {
              kind:
                request.item === "workflow"
                  ? "createWorkflow"
                  : "createProcess",
              name,
              caller: request.target.path,
            },
            { kind: "addCall", target: request.target, callee: name },
          ],
          node: options.node ?? { key: `${request.target.path}#/${name}@1` },
          open: null,
          summary: `Added ${request.item} ${name} to the entry workflow.`,
        };
      },
      apply: async (
        command: { kind: string },
        rev: number,
        applyOptions: unknown,
      ) => {
        log.push(`${command.kind}@${rev}`);
        applies.push({ command, options: applyOptions });
        if (options.throwCall && command.kind === "addCall")
          throw new Error("The worker stopped.");
        if (options.refuseCall && command.kind === "addCall")
          return {
            ok: false,
            revision: rev,
            code: "refused",
            message: "Already called.",
            path: "main.nf",
            problems: [],
          };
        revision = rev + 1;
        if (command.kind === "addCall") called = true;
        return changeAt(revision, wf);
      },
      undo: async (rev: number, undoOptions?: unknown) => {
        log.push(`undo@${rev}`);
        undos.push(undoOptions);
        revision = rev + 1;
        called = false;
        return changeAt(revision, wf, statusOf(0, 1), { label: "x" });
      },
      history: async () => EMPTY_HISTORY,
      setLayout: async (write: LayoutWrite) => {
        log.push("setLayout");
        writes.push(write);
        return {
          revision: write.revision,
          files: [{ path: ".nf-builder/layout.json", text: "{}" }],
          layout: { state: "ok", message: null },
        };
      },
      details: async (_p: string, _w: string | null, node: string) => {
        log.push(`details:${node}`);
        return { revision, details: { node, diagnostics: [] } };
      },
    } as unknown as EngineApi;
    return { engine, log, applies, writes, undos };
  }
  const where = { x: 400, y: 300 };

  it("F-301 UX-15 AR-23: addFromPalette asks for a fresh name, then applies create and addCall under one group with the step label", async () => {
    const { engine, log, applies } = adding();
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    const out = await store
      .getState()
      .addFromPalette({ item: "process", tab: "main.nf#", at: where });
    expect(out).toEqual({
      ok: true,
      name: "NEW_PROCESS",
      path: "modules/local/new_process/main.nf",
      node: NODE,
      summary: "Added process NEW_PROCESS to the entry workflow.",
      open: null,
    });
    expect(log.slice(0, 3)).toEqual([
      "fresh:process:main.nf",
      "createProcess@1",
      "addCall@2",
    ]);
    expect(applies.map((a) => a.command)).toEqual([
      { kind: "createProcess", name: "NEW_PROCESS", caller: "main.nf" },
      {
        kind: "addCall",
        target: { path: "main.nf", workflow: null },
        callee: "NEW_PROCESS",
      },
    ]);
    const [first, second] = applies.map((a) => a.options as { group: string });
    expect(first?.group).toMatch(/^palette-/);
    expect(second?.group).toBe(first?.group);
    expect(first).toMatchObject({ label: "Add process NEW_PROCESS" });
    expect(store.getState().selected).toBe(NODE);
  });

  it("F-301 UX-15: a workflow item creates a workflow and labels the step", async () => {
    const { engine, applies } = adding({ name: "NEW_WORKFLOW" });
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    await store
      .getState()
      .addFromPalette({ item: "workflow", tab: "main.nf#", at: null });
    expect(applies[0]?.command.kind).toBe("createWorkflow");
    expect(applies[0]?.options).toMatchObject({
      label: "Add workflow NEW_WORKFLOW",
    });
  });

  it("F-301 ADR-0052: the new node's position is in content.positions in the same update as the projection, and setLayout is called with it", async () => {
    const { engine, writes } = adding();
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    const seen: { has: boolean; placed: boolean }[] = [];
    store.subscribe((state) => {
      if (state.content.status !== "ready") return;
      const has = state.content.projection.nodes.some((n) => n.id === NODE);
      seen.push({ has, placed: state.content.positions[NODE] !== undefined });
    });
    await store
      .getState()
      .addFromPalette({ item: "process", tab: "main.nf#", at: where });
    expect(seen.some((s) => s.has)).toBe(true);
    expect(seen.filter((s) => s.has && !s.placed)).toEqual([]);
    const c = store.getState().content;
    if (c.status !== "ready") throw new Error("not ready");
    const at = c.positions[NODE] as { x: number; y: number };
    // the centre of the estimated box is the drop point
    const box = canvasView(c.projection, { portLabels: true }).nodes[0];
    expect(at).toEqual({
      x: Math.round(where.x - (box?.width ?? 0) / 2),
      y: Math.round(where.y - (box?.height ?? 0) / 2),
    });
    expect(writes).toHaveLength(1);
    expect(writes[0]?.positions).toEqual({ [NODE]: at });
    expect(writes[0]?.replace).toBe(false);
  });

  it("F-301 UX-15: a placed add sets refit false; a later change sets it true again", async () => {
    const { engine } = adding();
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    const refit = () => {
      const c = store.getState().content;
      if (c.status !== "ready") throw new Error("not ready");
      return c.refit;
    };
    expect(refit()).toBe(true);
    await store
      .getState()
      .addFromPalette({ item: "process", tab: "main.nf#", at: where });
    expect(refit()).toBe(false);
    await store.getState().changed({
      revision: 9,
      files: [],
      workflows: wf,
      history: EMPTY_HISTORY,
    } as never);
    expect(refit()).toBe(true);
  });

  it("F-301: with at null no placement is recorded", async () => {
    const { engine, writes } = adding();
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    await store
      .getState()
      .addFromPalette({ item: "process", tab: "main.nf#", at: null });
    const c = store.getState().content;
    if (c.status !== "ready") throw new Error("not ready");
    expect(c.positions[NODE]).toBeUndefined();
    expect(c.refit).toBe(false);
    expect(writes).toEqual([]);
  });

  it("F-301 UX-15: no view shown while an add is pending asks for a refit, the intermediate one after createProcess included", async () => {
    const { engine } = adding();
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    const refits: boolean[] = [];
    store.subscribe((state, before) => {
      const now = state.content;
      const then = before.content;
      // a view with a new projection is what the canvas draws and may fit
      if (
        now.status === "ready" &&
        (then.status !== "ready" || now.projection !== then.projection)
      )
        refits.push(now.refit);
    });
    await store
      .getState()
      .addFromPalette({ item: "process", tab: "main.nf#", at: null });
    expect(refits.length).toBeGreaterThan(0);
    expect(refits).not.toContain(true);
  });

  it("F-301 AR-23: when addCall is refused after create, the store undoes once and returns the refusal", async () => {
    const { engine, log } = adding({ refuseCall: true });
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    const out = await store
      .getState()
      .addFromPalette({ item: "process", tab: "main.nf#", at: where });
    expect(log.slice(1)).toEqual(["createProcess@1", "addCall@2", "undo@2"]);
    expect(out).toEqual({
      ok: false,
      message: "Couldn't add NEW_PROCESS: Already called. Nothing was changed.",
    });
    expect(store.getState().selected).toBeNull();
  });

  it("F-301 AR-23: the rollback discards the half add, so Redo cannot bring it back", async () => {
    const { engine, undos } = adding({ refuseCall: true });
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    await store
      .getState()
      .addFromPalette({ item: "process", tab: "main.nf#", at: where });
    expect(undos).toEqual([{ discard: true }]);
  });

  it("F-301 AR-23: an addCall that throws after create is rolled back too, and the add reports a refusal", async () => {
    const { engine, log, undos } = adding({ throwCall: true });
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    const out = await store
      .getState()
      .addFromPalette({ item: "process", tab: "main.nf#", at: where });
    expect(log.slice(1)).toEqual(["createProcess@1", "addCall@2", "undo@2"]);
    expect(undos).toEqual([{ discard: true }]);
    expect(out).toEqual({
      ok: false,
      message:
        "Couldn't add NEW_PROCESS: The worker stopped. Nothing was changed.",
    });
  });

  it("F-301: addFromPalette refuses with no project, a file tab, an older session or an item with no action, and calls no engine method", async () => {
    const { engine, log } = adding();
    const store = createCanvasStore(() => engine);
    const add = (item: string, tab = "main.nf#", session?: number) =>
      store.getState().addFromPalette({ item, tab, at: where }, session);
    expect(await add("process")).toEqual({
      ok: false,
      message: "Open or create a project to add components.",
    });
    await store.getState().open(request);
    await store.getState().openFile("README.md");
    expect(await add("process", "file:README.md")).toEqual({
      ok: false,
      message: "Open a workflow tab to add components to it.",
    });
    expect(await add("channel:fromPath")).toEqual({
      ok: false,
      message: "That item can't be added from the palette yet.",
    });
    expect(await add("process", "main.nf#", 0)).toMatchObject({ ok: false });
    expect(log).toEqual([]);
  });

  it("F-314 ADR-0060: a placement by kind puts the first new node of that kind at the drop point and selects it", async () => {
    const { engine, writes } = adding({ node: { kind: "call", notIn: [] } });
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    const out = await store
      .getState()
      .addFromPalette({ item: "process", tab: "main.nf#", at: where });
    expect(out).toMatchObject({ ok: true, node: NODE });
    const c = store.getState().content;
    if (c.status !== "ready") throw new Error("not ready");
    expect(c.positions[NODE]).toBeDefined();
    expect(writes).toHaveLength(1);
    expect(store.getState().selected).toBe(NODE);
  });

  it("F-314 ADR-0060: a node that was already shown is not moved by a placement that names it", async () => {
    const { engine, writes } = adding({
      node: { kind: "call", notIn: [] },
    });
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    // the first add shows the node; the second finds it among the nodes shown before and moves nothing
    await store
      .getState()
      .addFromPalette({ item: "process", tab: "main.nf#", at: where });
    writes.length = 0;
    await store
      .getState()
      .addFromPalette({ item: "process", tab: "main.nf#", at: { x: 5, y: 5 } });
    expect(writes).toEqual([]);
  });

  it("F-314 ADR-0056: includeCandidates in read-only, with no project and on a file tab makes no engine call", async () => {
    const { engine, log } = adding();
    const counted = {
      ...engine,
      includeCandidates: async () => {
        log.push("includeCandidates");
        return { revision: 1, candidates: [] };
      },
    } as unknown as EngineApi;
    const open = createCanvasStore(
      () => counted,
      () => false,
    );
    expect(
      await open.getState().includeCandidates("main.nf#", "include"),
    ).toEqual({
      ok: false,
      message: "Open or create a project to add components.",
    });
    const ro = createCanvasStore(
      () => counted,
      () => true,
    );
    await ro.getState().open(request);
    expect(
      await ro.getState().includeCandidates("main.nf#", "include"),
    ).toMatchObject({
      ok: false,
    });
    await open.getState().open(request);
    await open.getState().openFile("README.md");
    expect(
      await open.getState().includeCandidates("file:README.md", "pipeline"),
    ).toEqual({
      ok: false,
      message: "Open a workflow tab to add components to it.",
    });
    expect(log).toEqual([]);
  });

  it("F-314 UX-12: a config scope is added from a file tab, which needs no workflow; other items still refuse it", async () => {
    const { engine, log } = adding();
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    await store.getState().openFile("README.md");
    const onFile = (item: string) =>
      store
        .getState()
        .addFromPalette({ item, tab: "file:README.md", at: where });
    expect(await onFile("process")).toEqual({
      ok: false,
      message: "Open a workflow tab to add components to it.",
    });
    expect(log).toEqual([]);
    await onFile("config:docker");
    expect(log).toContain("fresh:config:docker:README.md");
  });

  it("F-301 F-703 UX-04: a read-only add is refused with the read-only message and calls no engine method", async () => {
    const { engine, log } = adding();
    const store = createCanvasStore(
      () => engine,
      () => true,
    );
    await store.getState().open(request);
    const out = await store
      .getState()
      .addFromPalette({ item: "process", tab: "main.nf#", at: where });
    expect(out).toEqual({
      ok: false,
      message: "Editing needs a larger screen or a wider window.",
    });
    expect(log).toEqual([]);
  });

  it("F-301 AR-23: a refused fresh name returns its message and applies nothing", async () => {
    const { engine, log } = adding({
      fresh: {
        ok: false,
        revision: null,
        code: "not-found",
        message: "No such file.",
        path: null,
        problems: [],
      },
    });
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    const out = await store
      .getState()
      .addFromPalette({ item: "process", tab: "main.nf#", at: where });
    expect(out).toEqual({ ok: false, message: "No such file." });
    expect(log).toEqual(["fresh:process:main.nf"]);
  });
});

describe("F-302 connect and disconnect", () => {
  const wf = [ref("main.nf", null)];
  const from = { node: "main.nf#/A@1", port: "out" };
  const to = { node: "main.nf#/B@1", port: "in" };
  const refusalOf = (message: string, code = "refused") => ({
    ok: false,
    revision: 1,
    code,
    message,
    path: "main.nf",
    problems: [],
  });

  function wiring(
    options: { refuse?: string; targets?: () => Promise<unknown> } = {},
  ) {
    const applied: { command: unknown; revision: number }[] = [];
    const asked: unknown[] = [];
    let revision = 1;
    const engine = {
      open: async () => summaryOf(wf),
      project: async (): Promise<ProjectionResult> => ({
        revision,
        projection: projectionOf(wf[0] as WorkflowRef),
        positions: {},
      }),
      apply: async (command: unknown, rev: number) => {
        applied.push({ command, revision: rev });
        if (options.refuse !== undefined) return refusalOf(options.refuse);
        revision = rev + 1;
        return changeAt(revision, wf);
      },
      connectionTargets: async (req: unknown) => {
        asked.push(req);
        return options.targets === undefined
          ? { revision, from, targets: [] }
          : options.targets();
      },
      history: async () => EMPTY_HISTORY,
    } as unknown as EngineApi;
    return { engine, applied, asked };
  }

  it("F-302 UX-25: connect applies Connect for the active workflow tab with the session; disconnect applies Disconnect", async () => {
    const { engine, applied } = wiring();
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    const session = store.getState().session;
    expect((await store.getState().connect(from, to, session)).ok).toBe(true);
    expect((await store.getState().disconnect(to, session)).ok).toBe(true);
    expect(applied.map((a) => a.command)).toEqual([
      {
        kind: "connect",
        target: { path: "main.nf", workflow: null },
        from,
        to,
      },
      {
        kind: "disconnect",
        target: { path: "main.nf", workflow: null },
        port: to,
      },
    ]);
    expect(applied.map((a) => a.revision)).toEqual([1, 2]);
  });

  it("F-302 UX-25 F-319: a refused connect or disconnect raises an error toast with the engine message", async () => {
    const { engine } = wiring({ refuse: "A can't feed B." });
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    expect((await store.getState().connect(from, to)).ok).toBe(false);
    expect(lastToast()).toBe("Couldn't connect: A can't feed B.");
    expect(toastStore.getState().toasts.at(-1)?.tone).toBe("error");
    await store.getState().disconnect(to);
    expect(lastToast()).toBe("Couldn't disconnect: A can't feed B.");
  });

  it("F-302: connectionTargets drops a result for an older session or revision", async () => {
    const answer = (revision: number) => async () => ({
      revision,
      from,
      targets: [{ node: "n", port: "p", status: "ok", message: null }],
    });
    const ok = wiring({ targets: answer(1) });
    const store = createCanvasStore(() => ok.engine);
    await store.getState().open(request);
    expect(await store.getState().connectionTargets(from)).toHaveLength(1);
    expect(ok.asked).toEqual([{ path: "main.nf", workflow: null, from }]);
    expect(
      await store
        .getState()
        .connectionTargets(from, store.getState().session + 1),
    ).toBeNull();
    const old = wiring({ targets: answer(7) });
    const other = createCanvasStore(() => old.engine);
    await other.getState().open(request);
    expect(await other.getState().connectionTargets(from)).toBeNull();
  });

  it("F-302 ADR-0052: the view after a connect or disconnect has refit false", async () => {
    const { engine } = wiring();
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    const refit = () => {
      const c = store.getState().content;
      if (c.status !== "ready") throw new Error("not ready");
      return c.refit;
    };
    expect(refit()).toBe(true);
    await store.getState().connect(from, to);
    expect(refit()).toBe(false);
    await store.getState().disconnect(to);
    expect(refit()).toBe(false);
    await store.getState().changed(changeAt(9, wf) as never);
    expect(refit()).toBe(true);
  });

  it("F-302 ADR-0056: connect and disconnect are refused read-only without calling the engine", async () => {
    const { engine, applied, asked } = wiring();
    const store = createCanvasStore(
      () => engine,
      () => true,
    );
    await store.getState().open(request);
    const a = await store.getState().connect(from, to);
    const b = await store.getState().disconnect(to);
    expect([a.ok, b.ok]).toEqual([false, false]);
    expect(await store.getState().connectionTargets(from)).toBeNull();
    expect(applied).toEqual([]);
    expect(asked).toEqual([]);
  });
});

describe("F-320 drop on a node to add a take or input", () => {
  const wf = [ref("main.nf", null)];
  const from = { node: "main.nf#/A@1", port: "out" };
  const to = { node: "main.nf#/B@1", port: "x" };
  const target = { path: "main.nf", workflow: null };
  const plan: PortDropResult = {
    revision: 1,
    offer: "input",
    name: "x",
    type: "Path",
    label: "Add input x and connect",
    commands: [
      { kind: "addTake", target, name: "x", type: "Path" },
      { kind: "connect", target, from, to },
    ],
  };

  function dropping(options: { refuseAt?: number; throws?: number } = {}) {
    let throwsLeft = options.throws ?? 0;
    const applied: { command: unknown; options: unknown }[] = [];
    const undone: unknown[] = [];
    const asked: unknown[] = [];
    let revision = 1;
    const engine = {
      open: async () => summaryOf(wf),
      project: async (): Promise<ProjectionResult> => ({
        revision,
        projection: projectionOf(wf[0] as WorkflowRef),
        positions: {},
      }),
      portDropPlan: async (req: unknown) => {
        asked.push(req);
        if (throwsLeft-- > 0) throw new Error("worker hiccup");
        return plan;
      },
      apply: async (command: unknown, rev: number, opts: unknown) => {
        applied.push({ command, options: opts });
        if (options.refuseAt === applied.length)
          return {
            ok: false,
            revision: rev,
            code: "invalid",
            message: "No can do.",
            path: null,
            problems: [],
          };
        revision = rev + 1;
        return changeAt(revision, wf);
      },
      undo: async (rev: number, opts: unknown) => {
        undone.push(opts);
        revision = rev + 1;
        return changeAt(revision, wf, statusOf(0));
      },
      history: async () => EMPTY_HISTORY,
    } as unknown as EngineApi;
    return { engine, applied, undone, asked };
  }

  it("F-320 UX-25: portDropPlan asks the engine for the active workflow tab and drops a stale answer", async () => {
    const { engine, asked } = dropping();
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    const offer = await store.getState().portDropPlan(from, "main.nf#/B@1");
    expect(offer).toEqual(plan);
    expect(asked).toEqual([
      { path: "main.nf", workflow: null, from, node: "main.nf#/B@1" },
    ]);
    expect(
      await store
        .getState()
        .portDropPlan(from, "main.nf#/B@1", store.getState().session + 1),
    ).toBeNull();
  });

  it("F-320 UX-25: a plan made while the revision moved on is still offered, and the drop then refuses it with a toast", async () => {
    const { engine, applied } = dropping();
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    // the engine answers at revision 1 while the page is already at revision 9
    await store.getState().changed(changeAt(9, wf) as never);
    const offer = await store.getState().portDropPlan(from, "main.nf#/B@1");
    expect(offer).toEqual(plan);
    const outcome = await store.getState().addPortAndConnect(plan);
    expect(outcome.ok).toBe(false);
    expect(applied).toEqual([]);
    expect(lastToast()).toBe(
      "Couldn't add input x: The project changed while you were dropping. Nothing was changed.",
    );
  });

  it("F-320 UX-25: an engine error is tried once more, and twice gives nothing", async () => {
    const once = dropping({ throws: 1 });
    const a = createCanvasStore(() => once.engine);
    await a.getState().open(request);
    expect(await a.getState().portDropPlan(from, "main.nf#/B@1")).toEqual(plan);
    expect(once.asked).toHaveLength(2);
    const twice = dropping({ throws: 2 });
    const b = createCanvasStore(() => twice.engine);
    await b.getState().open(request);
    expect(await b.getState().portDropPlan(from, "main.nf#/B@1")).toBeNull();
  });

  it("F-320 UX-25: dropping on a node that offers nothing toasts the engine's reason and applies nothing", async () => {
    const { engine, applied } = dropping();
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    const reason = {
      ok: false,
      revision: 1,
      code: "invalid",
      message:
        "Registry modules are read-only. Make a local copy first, then add the take.",
      path: null,
      problems: [],
    } as never;
    const outcome = await store.getState().addPortAndConnect(reason);
    expect(outcome.ok).toBe(false);
    expect(lastToast()).toBe(
      "Registry modules are read-only. Make a local copy first, then add the take.",
    );
    expect(applied).toEqual([]);
  });

  it("F-320 ADR-0056: read-only offers nothing and makes no engine call", async () => {
    const { engine, applied, asked } = dropping();
    const store = createCanvasStore(
      () => engine,
      () => true,
    );
    await store.getState().open(request);
    expect(
      await store.getState().portDropPlan(from, "main.nf#/B@1"),
    ).toBeNull();
    const outcome = await store.getState().addPortAndConnect(plan);
    expect(outcome.ok).toBe(false);
    expect(asked).toEqual([]);
    expect(applied).toEqual([]);
  });

  it("F-320 AR-23: addPortAndConnect applies both commands under one group with the plan's label and keeps the viewport", async () => {
    const { engine, applied } = dropping();
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    const outcome = await store.getState().addPortAndConnect(plan);
    expect(outcome.ok).toBe(true);
    expect(applied.map((a) => a.command)).toEqual(plan.commands);
    const [first, second] = applied.map(
      (a) => a.options as { group: string; label: string },
    );
    expect(first?.label).toBe("Add input x and connect");
    expect(second).toEqual(first);
    const c = store.getState().content;
    expect(c.status === "ready" && c.refit).toBe(false);
  });

  it("F-320 ADR-0060: a refused Connect undoes the add with discard and toasts; a stale plan changes nothing", async () => {
    const { engine, applied, undone } = dropping({ refuseAt: 2 });
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    const outcome = await store.getState().addPortAndConnect(plan);
    expect(outcome.ok).toBe(false);
    expect(undone).toEqual([{ discard: true }]);
    expect(lastToast()).toBe(
      "Couldn't add input x: No can do. Nothing was changed.",
    );
    applied.length = 0;
    const stale = await store
      .getState()
      .addPortAndConnect({ ...plan, revision: 99 });
    expect(stale.ok).toBe(false);
    expect(applied).toEqual([]);
  });
});

describe("F-505 addPlugin", () => {
  const wf = [ref("main.nf", null)];

  /** A fake engine that records applies and undos; `config` says whether nextflow.config exists. */
  function plugging(
    options: {
      config: boolean;
      refuse?: "second" | "first";
      throwOn?: string;
    } = {
      config: true,
    },
  ) {
    const log: { kind: string; rev: number; options: unknown }[] = [];
    const undos: unknown[] = [];
    let revision = 1;
    const engine = {
      open: async () => ({
        ...summaryOf(wf),
        files: options.config
          ? [
              {
                path: "nextflow.config",
                language: "config",
                status: "modelled",
                problems: 0,
              },
            ]
          : [],
      }),
      project: async (): Promise<ProjectionResult> => ({
        revision,
        projection: projectionOf(wf[0] as WorkflowRef) as never,
        positions: {},
      }),
      apply: async (
        command: { kind: string },
        rev: number,
        applyOptions: unknown,
      ) => {
        log.push({ kind: command.kind, rev, options: applyOptions });
        if (command.kind === options.throwOn) throw new Error("Worker died.");
        if (
          (options.refuse === "second" && command.kind === "addConfigPlugin") ||
          (options.refuse === "first" && log.length === 1)
        )
          return {
            ok: false,
            revision: rev,
            code: "invalid",
            message: "Refused.",
            path: "nextflow.config",
            problems: [],
          };
        revision = rev + 1;
        return changeAt(revision, wf);
      },
      undo: async (rev: number, undoOptions?: unknown) => {
        undos.push(undoOptions);
        revision = rev + 1;
        return changeAt(revision, wf, statusOf(0, 1), { label: "x" });
      },
      history: async () => EMPTY_HISTORY,
    } as unknown as EngineApi;
    return { engine, log, undos };
  }
  const plugin = { id: "nf-schema", version: "3.1.0" };

  it("F-505 IO-33 AR-23: addPlugin applies addConfigPlugin with the index version under one group and label", async () => {
    const { engine, log } = plugging();
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    const flushed: string[] = [];
    store.getState().registerFlush(async () => {
      flushed.push("flush");
    });
    const out = await store.getState().addPlugin(plugin);
    expect(out).toEqual({ ok: true, id: "nf-schema", version: "3.1.0" });
    expect(flushed).toEqual(["flush"]);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ kind: "addConfigPlugin", rev: 1 });
    expect(log[0]?.options).toMatchObject({
      label: "Add plugin nf-schema@3.1.0",
    });
    expect(log[0]?.options).toMatchObject({
      group: expect.stringMatching(/^plugin-/),
    });
  });

  it("F-505 IO-33: with no nextflow.config, createFile and addConfigPlugin form one group; a refused second part is undone", async () => {
    const created = plugging({ config: false });
    const store = createCanvasStore(() => created.engine);
    await store.getState().open(request);
    expect((await store.getState().addPlugin(plugin)).ok).toBe(true);
    expect(created.log.map((l) => l.kind)).toEqual([
      "createFile",
      "addConfigPlugin",
    ]);
    const groups = created.log.map(
      (l) => (l.options as { group: string }).group,
    );
    expect(groups[0]).toMatch(/^plugin-/);
    expect(groups[1]).toBe(groups[0]);
    expect(created.log[0]?.options).toMatchObject({
      label: "Add plugin nf-schema@3.1.0",
    });

    const refused = plugging({ config: false, refuse: "second" });
    const second = createCanvasStore(() => refused.engine);
    await second.getState().open(request);
    const out = await second.getState().addPlugin(plugin);
    expect(out).toEqual({
      ok: false,
      message: "Couldn't add nf-schema: Refused. Nothing was changed.",
    });
    expect(refused.undos).toEqual([{ discard: true }]);

    const first = plugging({ config: true, refuse: "first" });
    const third = createCanvasStore(() => first.engine);
    await third.getState().open(request);
    expect((await third.getState().addPlugin(plugin)).ok).toBe(false);
    expect(first.undos).toEqual([]);
  });

  it("F-505 IO-33: a throw while creating nextflow.config is a refusal, and nothing else is sent", async () => {
    const t = plugging({ config: false, throwOn: "createFile" });
    const store = createCanvasStore(() => t.engine);
    await store.getState().open(request);
    expect(await store.getState().addPlugin(plugin)).toEqual({
      ok: false,
      message: "Couldn't add nf-schema: Worker died. Nothing was changed.",
    });
    expect(t.log.map((l) => l.kind)).toEqual(["createFile"]);
    expect(t.undos).toEqual([]);
  });

  it("F-505 UX-04: addPlugin is refused in read-only and calls no engine method", async () => {
    const { engine, log, undos } = plugging();
    const store = createCanvasStore(
      () => engine,
      () => true,
    );
    await store.getState().open(request);
    const out = await store.getState().addPlugin(plugin);
    expect(out.ok).toBe(false);
    if (!out.ok)
      expect(out.message).toBe(
        "Editing needs a larger screen or a wider window.",
      );
    expect(log).toEqual([]);
    expect(undos).toEqual([]);
  });
});

describe("F-307 workflow tabs", () => {
  const main = ref("main.nf", null);
  const align = ref("lib.nf", "ALIGN");
  const sort = ref("sort.nf", "SORT");
  const orphan = ref("orphan.nf", "ORPHAN");
  const all = [main, align, sort, orphan];
  const crumb = (w: WorkflowRef) => ({
    path: w.path,
    workflow: w.name,
    label: w.name ?? w.path,
  });

  /** A fake engine whose `calleeWorkflow` maps a node id to a workflow and whose `callPath` answers from `trails`. */
  const navigating = (
    workflows: WorkflowRef[],
    callees: Record<string, WorkflowRef | string>,
    trails: Record<string, WorkflowRef[]> = {},
  ) =>
    ({
      ...fake(workflows).engine,
      calleeWorkflow: async (request: { node: string }) => {
        const found = callees[request.node];
        if (found === undefined || typeof found === "string")
          return {
            ok: false,
            revision: 1,
            code: "not-found",
            message: found ?? "No such node.",
            path: null,
            problems: [],
          };
        return found;
      },
      callPath: async (r: { path: string; workflow: string | null }) => ({
        revision: 1,
        trail: trails[`${r.path}#${r.workflow ?? ""}`] ?? [],
      }),
    }) as unknown as EngineApi;
  const trailOf = (store: ReturnType<typeof createCanvasStore>, id: string) =>
    store.getState().tabs.find((t) => t.id === id)?.trail;

  it("F-307 UX-50: openCallee opens the definition's tab once with the caller's trail, and focuses it the second time", async () => {
    const store = createCanvasStore(() =>
      navigating(all, { a: align, s: sort }),
    );
    await store.getState().open(request);
    expect(trailOf(store, "main.nf#")).toEqual([]);
    expect(await store.getState().openCallee("a")).toEqual({
      ok: true,
      tab: "lib.nf#ALIGN",
    });
    expect(store.getState().activeTab).toBe("lib.nf#ALIGN");
    expect(trailOf(store, "lib.nf#ALIGN")).toEqual([crumb(main)]);
    await store.getState().openCallee("s");
    expect(trailOf(store, "sort.nf#SORT")).toEqual([crumb(main), crumb(align)]);
    await store.getState().selectTab("main.nf#");
    await store.getState().openCallee("a");
    expect(store.getState().tabs.map((t) => t.id)).toEqual([
      "main.nf#",
      "lib.nf#ALIGN",
      "sort.nf#SORT",
    ]);
    expect(store.getState().activeTab).toBe("lib.nf#ALIGN");
  });

  it("F-307 UX-50: openWorkflow and openPath set the trail from callPath; an unreachable workflow gets an empty trail", async () => {
    const store = createCanvasStore(() =>
      navigating(
        all,
        {},
        {
          "lib.nf#ALIGN": [main],
          "sort.nf#SORT": [main, align],
        },
      ),
    );
    await store.getState().open(request);
    await store.getState().openWorkflow("sort.nf", "SORT");
    expect(trailOf(store, "sort.nf#SORT")).toEqual([crumb(main), crumb(align)]);
    await store.getState().openPath("lib.nf");
    expect(trailOf(store, "lib.nf#ALIGN")).toEqual([crumb(main)]);
    await store.getState().openWorkflow("orphan.nf", "ORPHAN");
    expect(trailOf(store, "orphan.nf#ORPHAN")).toEqual([]);
    // an open tab keeps its own trail when it is opened again
    await store.getState().openWorkflow("sort.nf", "SORT");
    expect(trailOf(store, "sort.nf#SORT")).toEqual([crumb(main), crumb(align)]);
    // an engine without the call (or one that throws) means no trail, not a failure
    const plain = createCanvasStore(() => fake(all).engine);
    await plain.getState().open(request);
    await plain.getState().openWorkflow("lib.nf", "ALIGN");
    expect(trailOf(plain, "lib.nf#ALIGN")).toEqual([]);
  });

  it("UX-27 ADR-0127: a callee tab opened after choosing Split opens in Split", async () => {
    const store = createCanvasStore(() =>
      navigating(all, { a: align, s: sort }),
    );
    await store.getState().open(request);
    store.getState().chooseMode("main.nf#", "split");
    await store.getState().openCallee("a");
    expect(store.getState().tabs.map((t) => t.mode)).toEqual([
      "split",
      "split",
    ]);
    store.getState().chooseMode("lib.nf#ALIGN", "graph");
    await store.getState().openCallee("s");
    expect(store.getState().tabs.map((t) => t.mode)).toEqual([
      "split",
      "graph",
      "graph",
    ]);
  });

  it("UX-27 ADR-0127: the first tab opened by a change to a project with none opens in the last chosen mode", async () => {
    const wf = [ref("main.nf", null)];
    const store = createCanvasStore(() => fake(wf).engine);
    await store.getState().open(request);
    store.getState().chooseMode("main.nf#", "code");
    await store.getState().show(summaryOf([]));
    expect(store.getState().tabs).toEqual([]);
    await store.getState().changed({
      revision: 2,
      files: [],
      moves: [],
      remodelled: [],
      history: EMPTY_HISTORY,
      workflows: wf,
    } as never);
    expect(store.getState().tabs.map((t) => t.mode)).toEqual(["code"]);
  });

  it("F-307 UX-50 F-319: a refused openCallee raises a toast and opens nothing", async () => {
    const store = createCanvasStore(() =>
      navigating(all, { p: "P is a process." }),
    );
    await store.getState().open(request);
    expect(await store.getState().openCallee("p")).toEqual({
      ok: false,
      message: "P is a process.",
    });
    expect(lastToast()).toBe("P is a process.");
    expect(store.getState().tabs.map((t) => t.id)).toEqual(["main.nf#"]);
  });

  it("F-307 F-209: a rename keeps the tab's trail and renames crumbs; a deleted ancestor's crumb is dropped", async () => {
    const old = ref("lib.nf", "OLD");
    const renamed = ref("lib.nf", "NEW");
    const gone = ref("gone.nf", "GONE");
    const child = ref("child.nf", "CHILD");
    const store = createCanvasStore(() =>
      navigating([main, old, gone, child], { o: old, g: gone, c: child }),
    );
    await store.getState().open(request);
    await store.getState().openCallee("o");
    await store.getState().openCallee("c");
    await store.getState().selectTab("main.nf#");
    await store.getState().openCallee("g");
    await store.getState().openCallee("c");
    await store.getState().changed({
      revision: 2,
      files: [],
      remodelled: [],
      history: EMPTY_HISTORY,
      workflows: [main, renamed, child],
    });
    expect(store.getState().tabs.map((t) => t.id)).toEqual([
      "main.nf#",
      "lib.nf#NEW",
      "child.nf#CHILD",
      "gone.nf#GONE",
    ]);
    expect(trailOf(store, "lib.nf#NEW")).toEqual([crumb(main)]);
    // CHILD was last opened from GONE, which no longer exists
    expect(trailOf(store, "child.nf#CHILD")).toEqual([crumb(main)]);
  });

  it("F-307 F-210 ADR-0055: closeTab closes a named workflow tab (previous, else next) and refuses the default workflow's tab", async () => {
    const store = createCanvasStore(() =>
      navigating(all, { a: align, s: sort }),
    );
    await store.getState().open(request);
    await store.getState().openCallee("a");
    await store.getState().openCallee("s");
    await store.getState().closeTab("main.nf#");
    expect(store.getState().tabs).toHaveLength(3);
    await store.getState().closeTab("sort.nf#SORT");
    expect(store.getState().tabs.map((t) => t.id)).toEqual([
      "main.nf#",
      "lib.nf#ALIGN",
    ]);
    expect(store.getState().activeTab).toBe("lib.nf#ALIGN");
    await store.getState().selectTab("main.nf#");
    await store.getState().closeTab("lib.nf#ALIGN");
    expect(store.getState().tabs.map((t) => t.id)).toEqual(["main.nf#"]);
    expect(store.getState().activeTab).toBe("main.nf#");
  });

  it("F-307 UX-04 ADR-0056: openCallee works read-only; apply of addTake is refused read-only", async () => {
    const store = createCanvasStore(
      () => navigating(all, { a: align }),
      () => true,
    );
    await store.getState().open(request);
    expect(await store.getState().openCallee("a")).toMatchObject({ ok: true });
    expect(store.getState().activeTab).toBe("lib.nf#ALIGN");
    const outcome = await store.getState().apply({
      kind: "addTake",
      target: { path: "lib.nf", workflow: "ALIGN" },
      name: "x",
      type: null,
    });
    expect(outcome).toMatchObject({ ok: false, code: "read-only" });
  });
});

describe("F-308 operator chains in the store", () => {
  const wf = [ref("main.nf", null)];
  const to = { node: "main.nf#/B@1", port: "x" };
  const EDGE = "main.nf#/A@1[out] -> main.nf#/B@1[x]";
  const target = { path: "main.nf", workflow: null };
  const callNode = (id: string) => ({
    id,
    kind: "call",
    label: id.slice(id.indexOf("/") + 1, id.indexOf("@")),
    callee: { status: "unparsed" },
    inputs: [],
    outputs: [],
  });

  function inserting() {
    const asked: unknown[] = [];
    const applied: { command: unknown; options: unknown }[] = [];
    let revision = 1;
    let chain = false;
    const engine = {
      open: async () => summaryOf(wf),
      project: async (): Promise<ProjectionResult> => ({
        revision,
        projection: {
          ...projectionOf(wf[0] as WorkflowRef),
          nodes: [
            callNode("main.nf#/A@1"),
            callNode("main.nf#/B@1"),
            ...(chain
              ? [
                  {
                    ...callNode("main.nf#/.filter@1"),
                    kind: "chain",
                    steps: [{ operator: "filter" }],
                  },
                ]
              : []),
          ],
          edges: [
            {
              id: EDGE,
              from: { node: "main.nf#/A@1", port: "out" },
              to,
              type: { dataflow: "channel", element: null },
              variable: null,
              direct: true,
            },
          ],
        } as never,
        positions: {},
      }),
      paletteAddPlan: async (request: unknown) => {
        asked.push(request);
        return {
          revision,
          label: "Insert filter",
          name: "filter",
          path: null,
          commands: [
            { kind: "insertOperator", target, to, operator: "filter" },
          ],
          node: { kind: "chain", notIn: ["main.nf#/A@1", "main.nf#/B@1"] },
          open: null,
          summary: "Inserted filter into the edge to B.",
        };
      },
      apply: async (command: unknown, rev: number, options: unknown) => {
        applied.push({ command, options });
        revision = rev + 1;
        chain = true;
        return changeAt(revision, wf);
      },
      history: async () => EMPTY_HISTORY,
      setLayout: async (write: LayoutWrite) => ({
        revision: write.revision,
        files: [{ path: ".nf-builder/layout.json", text: "{}" }],
        layout: { state: "ok", message: null },
      }),
      details: async (_p: string, _w: string | null, node: string) => ({
        revision,
        details: { node, diagnostics: [] },
      }),
    } as unknown as EngineApi;
    return { engine, asked, applied };
  }
  const at = { x: 40, y: 50 };

  it("F-308 UX-15 AR-23: insertOperator asks the worker for the plan with the edge's input port and applies it as one step that keeps the viewport", async () => {
    const { engine, asked, applied } = inserting();
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    const out = await store.getState().insertOperator({
      item: "operator:filter",
      label: "filter",
      tab: "main.nf#",
      edge: EDGE,
      at,
    });
    expect(out).toMatchObject({ ok: true, name: "filter" });
    expect(asked).toEqual([{ item: "operator:filter", target, edge: to }]);
    expect(applied.map((a) => a.command)).toEqual([
      { kind: "insertOperator", target, to, operator: "filter" },
    ]);
    expect(applied[0]?.options).toMatchObject({ label: "Insert filter" });
    const c = store.getState().content;
    expect(c.status === "ready" && c.refit).toBe(false);
    expect(store.getState().selectedEdge).toBeNull();
    expect(store.getState().selected).toBe("main.nf#/.filter@1");
  });

  it("F-308 ADR-0056: insertOperator in read-only makes no engine call", async () => {
    const { engine, asked, applied } = inserting();
    const store = createCanvasStore(
      () => engine,
      () => true,
    );
    await store.getState().open(request);
    const out = await store.getState().insertOperator({
      item: "operator:filter",
      tab: "main.nf#",
      edge: EDGE,
      at,
    });
    expect(out).toEqual({
      ok: false,
      message: "Editing needs a larger screen or a wider window.",
    });
    expect(asked).toEqual([]);
    expect(applied).toEqual([]);
  });

  it("F-308: an edge that is gone, and an operator with no edge, are refused without calling the engine", async () => {
    const { engine, asked } = inserting();
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    const gone = await store.getState().insertOperator({
      item: "operator:filter",
      tab: "main.nf#",
      edge: "nope",
      at,
    });
    expect(gone.ok).toBe(false);
    const none = await store
      .getState()
      .addFromPalette({ item: "operator:filter", tab: "main.nf#", at });
    expect(none).toEqual({
      ok: false,
      message: "Drop an operator on an edge to insert it.",
    });
    expect(asked).toEqual([]);
  });

  it("F-308 ADR-0064: the selected edge lives in the store, and a new project or tab clears it", async () => {
    const { engine } = inserting();
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    store.getState().selectEdge(EDGE);
    expect(store.getState().selectedEdge).toBe(EDGE);
    store.getState().selectEdge(null);
    expect(store.getState().selectedEdge).toBeNull();
    store.getState().selectEdge(EDGE);
    await store.getState().open(request);
    expect(store.getState().selectedEdge).toBeNull();
    await store.getState().show(summaryOf(wf), "project");
    store.getState().selectEdge(EDGE);
    store.getState().projectGone();
    expect(store.getState().selectedEdge).toBeNull();
  });

  it("F-308 UX-28: toggleChain expands and collapses a chain of the active tab, for the session only", async () => {
    const { engine } = inserting();
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    const open = () => store.getState().expandedChains.get("main.nf#");
    expect(open()).toBeUndefined();
    store.getState().toggleChain("c1");
    store.getState().toggleChain("c2");
    expect([...(open() ?? [])]).toEqual(["c1", "c2"]);
    store.getState().toggleChain("c1");
    expect([...(open() ?? [])]).toEqual(["c2"]);
    // the engine is never asked: the code and history stay as they are
    await store.getState().open(request);
    expect(store.getState().expandedChains.size).toBe(0);
  });

  it("F-308 UX-26: selecting a node clears the selected edge, so a node and an edge are never selected together", async () => {
    const { engine } = inserting();
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    store.getState().selectEdge(EDGE);
    await store.getState().select("main.nf#/A@1");
    expect(store.getState().selectedEdge).toBeNull();
    store.getState().selectEdge(EDGE);
    await store.getState().selectNodes(["main.nf#/A@1", "main.nf#/B@1"]);
    expect(store.getState().selectedEdge).toBeNull();
    // clearing the node selection leaves an edge chosen after it alone
    store.getState().selectEdge(EDGE);
    await store.getState().select(null);
    expect(store.getState().selectedEdge).toBe(EDGE);
  });

  it("F-308 UX-26 UX-15: an edge selected, then an add from the palette that selects its new node, leaves no edge selected", async () => {
    const { engine } = inserting();
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    store.getState().selectEdge(EDGE);
    const out = await store
      .getState()
      .addFromPalette({ item: "process", tab: "main.nf#", at });
    expect(out).toMatchObject({ ok: true, node: "main.nf#/.filter@1" });
    expect(store.getState().selected).toBe("main.nf#/.filter@1");
    expect(store.getState().selectedEdge).toBeNull();
  });

  it("F-308 UX-26 UX-15: an edge selected, then an operator dropped on a different edge, leaves no edge selected, and so does a refused insert", async () => {
    const { engine } = inserting();
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    store.getState().selectEdge("some other edge");
    await store.getState().insertOperator({
      item: "operator:filter",
      tab: "main.nf#",
      edge: EDGE,
      at,
    });
    expect(store.getState().selectedEdge).toBeNull();
    store.getState().selectEdge("some other edge");
    const gone = await store.getState().insertOperator({
      item: "operator:filter",
      tab: "main.nf#",
      edge: "nope",
      at,
    });
    expect(gone).toEqual({
      ok: false,
      message: "That edge isn't on the canvas any more.",
    });
    expect(store.getState().selectedEdge).toBeNull();
  });

  it("F-308 UX-28: a new projection drops expanded chains whose node is no longer there", async () => {
    const { engine } = inserting();
    const store = createCanvasStore(() => engine);
    await store.getState().open(request);
    store.getState().toggleChain("main.nf#/.map@1");
    store.getState().toggleChain("main.nf#/A@1");
    await store.getState().selectTab("main.nf#");
    expect([
      ...(store.getState().expandedChains.get("main.nf#") ?? []),
    ]).toEqual(["main.nf#/A@1"]);
    store.getState().toggleChain("main.nf#/A@1");
    store.getState().toggleChain("main.nf#/.map@1");
    await store.getState().selectTab("main.nf#");
    expect(store.getState().expandedChains.has("main.nf#")).toBe(false);
  });

  it("F-308 UX-26: showing another tab clears the selected edge", async () => {
    const two = [ref("main.nf", null), ref("lib.nf", "LIB")];
    const store = createCanvasStore(() => fake(two).engine);
    await store.getState().open(request);
    store.getState().selectEdge(EDGE);
    await store.getState().openWorkflow("lib.nf", "LIB");
    expect(store.getState().activeTab).toBe("lib.nf#LIB");
    expect(store.getState().selectedEdge).toBeNull();
  });
});

describe("F-504 insertFromRegistry", () => {
  const wf = [ref("main.nf", null)];
  const NODE = "main.nf#/FASTQC@1";
  const where = { x: 400, y: 300 };
  const entry = (over: Record<string, unknown> = {}) => ({
    name: "nf-core/fastqc",
    version: "0.0.0-6d1763b",
    kind: "process",
    component: "FASTQC",
    typed: false,
    description: "QC",
    keywords: [],
    ...over,
  });
  const bundleOf = (name: string, requires: string[] = []) => ({
    format: 1,
    name,
    version: "0.0.0-6d1763b",
    checksum: "sha256:0",
    component: "X",
    requires: requires.map((r) => ({ name: r, version: "0.0.0-6d1763b" })),
    files: [
      { path: "main.nf", text: `// ${name}\n` },
      { path: "meta.yml", text: "name: x\n" },
    ],
  });

  function inserting(
    options: {
      present?: boolean;
      refuseCall?: boolean;
      module?: Record<string, unknown>;
      bundleError?: Error;
      refusePlan?: EngineRefusal;
    } = {},
  ) {
    const log: string[] = [];
    const applies: { command: Record<string, unknown>; options: unknown }[] =
      [];
    const undos: unknown[] = [];
    const fetches: string[] = [];
    let revision = 1;
    let called = false;
    const engine = {
      open: async () => summaryOf(wf),
      project: async (): Promise<ProjectionResult> => ({
        revision,
        projection: {
          ...projectionOf(wf[0] as WorkflowRef),
          nodes: called
            ? [
                {
                  id: NODE,
                  kind: "call",
                  label: "FASTQC",
                  callee: { status: "unparsed" },
                  inputs: [],
                  outputs: [],
                },
              ]
            : [],
        } as never,
        positions: {},
      }),
      registryInsertPlan: async (r: {
        module: string;
        component: string;
        target: { path: string; workflow: string | null };
      }) => {
        log.push(`plan:${r.module}:${r.component}`);
        if (options.refusePlan) return options.refusePlan;
        return {
          revision,
          label: `Insert module ${r.module}`,
          name: "FASTQC",
          path: "modules/nf-core/fastqc/main.nf",
          commands: [
            {
              kind: "insertRegistryModule",
              caller: "main.nf",
              module: r.module,
              component: r.component,
              alias: options.present ? "FASTQC_2" : null,
              bundle: null,
            },
            { kind: "addCall", target: r.target, callee: "FASTQC" },
          ],
          node: { key: NODE },
          open: null,
          summary: "Inserted nf-core/fastqc as FASTQC in the entry workflow.",
          folder: "modules/nf-core/fastqc",
          present: options.present === true,
          needsBundle: options.present !== true,
          include: "new",
        };
      },
      apply: async (
        command: Record<string, unknown>,
        rev: number,
        applyOptions: unknown,
      ) => {
        log.push(`${command.kind}@${rev}`);
        applies.push({ command, options: applyOptions });
        if (options.refuseCall && command.kind === "addCall")
          return {
            ok: false,
            revision: rev,
            code: "refused",
            message: "Already called.",
            path: "main.nf",
            problems: [],
          };
        revision = rev + 1;
        if (command.kind === "addCall") called = true;
        return changeAt(revision, wf);
      },
      undo: async (rev: number, undoOptions?: unknown) => {
        log.push(`undo@${rev}`);
        undos.push(undoOptions);
        revision = rev + 1;
        called = false;
        return changeAt(revision, wf, statusOf(0, 1), { label: "x" });
      },
      history: async () => EMPTY_HISTORY,
      setLayout: async (write: LayoutWrite) => ({
        revision: write.revision,
        files: [{ path: ".nf-builder/layout.json", text: "{}" }],
        layout: { state: "ok", message: null },
      }),
      details: async (_p: string, _w: string | null, node: string) => ({
        revision,
        details: { node, diagnostics: [] },
      }),
    } as unknown as EngineApi;
    const registry = {
      index: async () => ({ modules: [entry(options.module)] }) as never,
      bundle: async (name: string, version: string) => {
        fetches.push(`${name}@${version}`);
        if (options.bundleError) throw options.bundleError;
        return bundleOf(
          name,
          name === "nf-core/sub" ? ["nf-core/dep"] : [],
        ) as never;
      },
    };
    return { engine, registry, log, applies, undos, fetches };
  }

  const make = (h: ReturnType<typeof inserting>, readOnly = false) =>
    createCanvasStore(
      () => h.engine,
      () => readOnly,
      () => h.registry,
    );

  it("F-504 step 1: insertFromRegistry fetches the bundle, applies insert and AddCall under one group and selects FASTQC@1", async () => {
    const h = inserting();
    const store = make(h);
    await store.getState().open(request);
    const out = await store.getState().insertFromRegistry({
      module: "nf-core/fastqc",
      tab: "main.nf#",
      at: where,
    });
    expect(out).toMatchObject({
      ok: true,
      name: "FASTQC",
      path: "modules/nf-core/fastqc/main.nf",
      node: NODE,
    });
    expect(h.fetches).toEqual(["nf-core/fastqc@0.0.0-6d1763b"]);
    expect(h.log.slice(0, 3)).toEqual([
      "plan:nf-core/fastqc:FASTQC",
      "insertRegistryModule@1",
      "addCall@2",
    ]);
    const [first, second] = h.applies;
    expect(first?.command.bundle).toMatchObject({
      name: "nf-core/fastqc",
      files: [{ path: "main.nf" }, { path: "meta.yml" }],
      requires: [],
    });
    expect(first?.options).toMatchObject({
      group: (second?.options as { group: string } | undefined)?.group,
    });
    expect(first?.options).toMatchObject({
      label: "Insert module nf-core/fastqc",
    });
    expect(store.getState().selected).toBe(NODE);
  });

  it("F-504 IO-32: a module with requires fetches each pinned bundle and nests them", async () => {
    const h = inserting({ module: { name: "nf-core/sub", component: "SUB" } });
    const store = make(h);
    await store.getState().open(request);
    await store
      .getState()
      .insertFromRegistry({ module: "nf-core/sub", tab: "main.nf#", at: null });
    expect(h.fetches).toEqual([
      "nf-core/sub@0.0.0-6d1763b",
      "nf-core/dep@0.0.0-6d1763b",
    ]);
    expect(h.applies[0]?.command.bundle).toMatchObject({
      requires: [{ name: "nf-core/dep" }],
    });
  });

  it("F-504 step 2: a present module fetches nothing and applies AddCall with the alias include", async () => {
    const h = inserting({ present: true });
    const store = make(h);
    await store.getState().open(request);
    const out = await store.getState().insertFromRegistry({
      module: "nf-core/fastqc",
      tab: "main.nf#",
      at: where,
    });
    expect(out.ok).toBe(true);
    expect(h.fetches).toEqual([]);
    expect(h.applies[0]?.command).toMatchObject({
      kind: "insertRegistryModule",
      alias: "FASTQC_2",
      bundle: null,
    });
  });

  it("F-504 ADR-0060: a refused AddCall is undone with discard; message ends 'Nothing was changed.'", async () => {
    const h = inserting({ refuseCall: true });
    const store = make(h);
    await store.getState().open(request);
    const out = await store.getState().insertFromRegistry({
      module: "nf-core/fastqc",
      tab: "main.nf#",
      at: where,
    });
    expect(h.log.slice(1)).toEqual([
      "insertRegistryModule@1",
      "addCall@2",
      "undo@2",
    ]);
    expect(h.undos[0]).toMatchObject({ discard: true });
    expect(out).toEqual({
      ok: false,
      message: "Couldn't add FASTQC: Already called. Nothing was changed.",
    });
  });

  it("F-504 F-703: refused in read-only with no engine or fetch call", async () => {
    const h = inserting();
    const store = make(h, true);
    await store.getState().open(request);
    const out = await store.getState().insertFromRegistry({
      module: "nf-core/fastqc",
      tab: "main.nf#",
      at: where,
    });
    expect(out.ok).toBe(false);
    expect(h.log).toEqual([]);
    expect(h.fetches).toEqual([]);
  });

  it("F-504: version null and component null are refused before the engine is asked", async () => {
    for (const [over, text] of [
      [
        { version: null },
        "nf-core/fastqc is only in the live registry; it can be inserted after the next snapshot.",
      ],
      [
        { component: null },
        "The registry doesn't say which name nf-core/fastqc defines.",
      ],
    ] as const) {
      const h = inserting({ module: over });
      const store = make(h);
      await store.getState().open(request);
      const out = await store.getState().insertFromRegistry({
        module: "nf-core/fastqc",
        tab: "main.nf#",
        at: null,
      });
      expect(out).toEqual({
        ok: false,
        message: `Couldn't insert nf-core/fastqc: ${text} Nothing was changed.`,
      });
      expect(h.log).toEqual([]);
      expect(h.fetches).toEqual([]);
    }
  });

  it("F-504: a bundle fetch failure shows the registry error and changes nothing", async () => {
    const { RegistryError } = await import("@nf-builder/sources");
    const h = inserting({
      bundleError: new RegistryError(
        "unavailable",
        "u",
        "This registry snapshot has no bundle for nf-core/fastqc 0.0.0-6d1763b.",
      ),
    });
    const store = make(h);
    await store.getState().open(request);
    const out = await store.getState().insertFromRegistry({
      module: "nf-core/fastqc",
      tab: "main.nf#",
      at: where,
    });
    expect(out).toEqual({
      ok: false,
      message:
        "Couldn't insert nf-core/fastqc: This registry snapshot has no bundle for nf-core/fastqc 0.0.0-6d1763b. Nothing was changed.",
    });
    expect(h.applies).toEqual([]);
  });

  it("F-504: a refused plan says why and changes nothing", async () => {
    const h = inserting({
      refusePlan: {
        ok: false,
        code: "invalid",
        message:
          "modules/nf-core/fastqc exists but isn't a complete registry module.",
      } as EngineRefusal,
    });
    const store = make(h);
    await store.getState().open(request);
    const out = await store.getState().insertFromRegistry({
      module: "nf-core/fastqc",
      tab: "main.nf#",
      at: where,
    });
    expect(out).toEqual({
      ok: false,
      message:
        "Couldn't insert nf-core/fastqc: modules/nf-core/fastqc exists but isn't a complete registry module. Nothing was changed.",
    });
    expect(h.applies).toEqual([]);
  });
});

describe("F-701 connectChoices", () => {
  const wf = [ref("main.nf", null)];
  const from = { node: "main.nf#/A@1", port: "out" };
  const port = (id: string) => ({
    id,
    label: id,
    type: null,
    argument: null,
    argumentType: null,
  });
  const nodes = [
    {
      id: "main.nf#/A@1",
      kind: "factory",
      label: "A",
      namespace: "channel",
      factory: "of",
      inputs: [],
      outputs: [port("out")],
    },
    {
      id: "main.nf#/B@1",
      kind: "call",
      label: "B",
      callee: { status: "resolved", kind: "process", module: null },
      inputs: [port("x")],
      outputs: [],
    },
    {
      id: "main.nf#/C@1",
      kind: "call",
      label: "C",
      callee: { status: "resolved", kind: "process", module: null },
      inputs: [],
      outputs: [],
    },
  ];
  const plan = {
    revision: 1,
    offer: "input",
    name: "y",
    type: "Path",
    label: "Add input y and connect",
    commands: [],
  };
  const refused = {
    ok: false,
    revision: 1,
    code: "invalid",
    message: "No.",
    path: null,
    problems: [],
  };

  function choosing(readOnly = false) {
    const planned: unknown[] = [];
    const engine = {
      open: async () => summaryOf(wf),
      project: async (): Promise<ProjectionResult> => ({
        revision: 1,
        projection: {
          ...projectionOf(wf[0] as WorkflowRef),
          nodes: nodes as never,
        },
        positions: {},
      }),
      connectionTargets: async () => ({
        revision: 1,
        from,
        targets: [
          { node: "main.nf#/B@1", port: "x", status: "ok", message: null },
        ],
      }),
      portDropPlan: async (req: { node: string }) => {
        planned.push(req.node);
        return req.node === "main.nf#/B@1" ? plan : refused;
      },
      history: async () => EMPTY_HISTORY,
    } as unknown as EngineApi;
    return {
      planned,
      store: createCanvasStore(
        () => engine,
        () => readOnly,
      ),
    };
  }

  it("F-701 QA-11 UX-25: connectChoices asks for the targets and a plan per call node, and lists ports before adds", async () => {
    const { store, planned } = choosing();
    await store.getState().open(request);
    const choices = await store.getState().connectChoices(from);
    expect(planned).toEqual(["main.nf#/B@1", "main.nf#/C@1"]);
    expect(choices?.map((c) => c.label)).toEqual(["B · x", "New input on B"]);
  });

  it("F-701 QA-11: connectChoices is null read-only", async () => {
    const { store } = choosing(true);
    await store.getState().open(request);
    expect(await store.getState().connectChoices(from)).toBeNull();
  });
});

describe("F-414 includeGithubPipeline", () => {
  const wf = [ref("main.nf", null)];
  const NODE = "main.nf#/GREETINGS@1";
  const repo = { owner: "example", name: "greetings" };
  const files = [
    { path: "main.nf", bytes: new TextEncoder().encode("x").buffer },
  ];
  const choices = { configs: [], declare: [] };
  const include = (over: Record<string, unknown> = {}) => ({
    tab: "main.nf#",
    at: { x: 1, y: 2 },
    repo,
    files,
    choices,
    ...over,
  });

  function pipelining(
    options: { refuse?: EngineRefusal; refuseCall?: string } = {},
  ) {
    const log: string[] = [];
    const applies: { command: Record<string, unknown>; options: unknown }[] =
      [];
    const plans: unknown[] = [];
    let revision = 1;
    let called = false;
    const engine = {
      open: async () => summaryOf(wf),
      project: async (): Promise<ProjectionResult> => ({
        revision,
        projection: {
          ...projectionOf(wf[0] as WorkflowRef),
          nodes: called
            ? [
                {
                  id: NODE,
                  kind: "call",
                  label: "GREETINGS",
                  callee: { status: "unparsed" },
                  inputs: [],
                  outputs: [],
                },
              ]
            : [],
        } as never,
        positions: {},
      }),
      apply: async (
        command: Record<string, unknown>,
        rev: number,
        applyOptions: unknown,
      ) => {
        log.push(`${command.kind}@${rev}`);
        applies.push({ command, options: applyOptions });
        revision = rev + 1;
        if (options.refuseCall !== undefined && command.kind === "addCall")
          return {
            ok: false,
            revision: rev,
            code: "refused",
            message: options.refuseCall,
            path: "main.nf",
            problems: [],
          };
        if (command.kind === "addCall") called = true;
        return changeAt(revision, wf);
      },
      undo: async (rev: number) => {
        log.push(`undo@${rev}`);
        return changeAt(rev - 1, wf);
      },
      history: async () => EMPTY_HISTORY,
      setLayout: async (write: LayoutWrite) => ({
        revision: write.revision,
        files: [{ path: ".nf-builder/layout.json", text: "{}" }],
        layout: { state: "ok", message: null },
      }),
      details: async (_p: string, _w: string | null, node: string) => ({
        revision,
        details: { node, diagnostics: [] },
      }),
    } as unknown as EngineApi;
    const pipeline = {
      importPipelinePlan: async (r: unknown) => {
        plans.push(r);
        log.push("plan");
        if (options.refuse) return options.refuse;
        return {
          revision,
          label: "Include pipeline GREETINGS",
          name: "GREETINGS",
          path: "pipelines/greetings",
          commands: [
            { kind: "importFolder", folder: "pipelines/greetings", files: [] },
            {
              kind: "addCall",
              target: { path: "main.nf", workflow: null },
              callee: "GREETINGS",
            },
          ],
          node: { key: NODE },
          open: null,
          summary: "Included pipeline GREETINGS.",
        };
      },
    } as never;
    return { engine, pipeline, log, applies, plans };
  }

  const make = (h: ReturnType<typeof pipelining>, readOnly = false) =>
    createCanvasStore(
      () => h.engine,
      () => readOnly,
      undefined,
      () => h.pipeline,
    );

  it("F-414 UX-04 ADR-0056: includeGithubPipeline refuses in read-only, with no project and from a file tab, without calling the engine", async () => {
    const ro = pipelining();
    const readOnly = make(ro, true);
    await readOnly.getState().open(request);
    expect(
      (await readOnly.getState().includeGithubPipeline(include())).ok,
    ).toBe(false);
    expect(ro.log).toEqual([]);

    const none = pipelining();
    const closed = make(none);
    expect(await closed.getState().includeGithubPipeline(include())).toEqual({
      ok: false,
      message: "Open or create a project to add components.",
    });
    expect(none.log).toEqual([]);

    const file = pipelining();
    const store = make(file);
    await store.getState().open(request);
    expect(
      await store.getState().includeGithubPipeline(include({ tab: "nope" })),
    ).toEqual({
      ok: false,
      message: "Open a workflow tab to add components to it.",
    });
    expect(file.log).toEqual([]);

    // a session that has moved on
    const stale = pipelining();
    const s2 = make(stale);
    await s2.getState().open(request);
    expect((await s2.getState().includeGithubPipeline(include(), -1)).ok).toBe(
      false,
    );
    expect(stale.log).toEqual([]);
  });

  it("F-414 AR-23: the plan's commands apply as one group labelled Include pipeline NAME, and the engine is asked with the target, name, label, files and choices", async () => {
    const h = pipelining();
    const store = make(h);
    await store.getState().open(request);
    const out = await store.getState().includeGithubPipeline(include());
    expect(out).toMatchObject({
      ok: true,
      name: "GREETINGS",
      path: "pipelines/greetings",
      node: NODE,
    });
    expect(h.plans[0]).toEqual({
      target: { path: "main.nf", workflow: null },
      name: "greetings",
      label: "example/greetings",
      files,
      choices,
    });
    expect(h.log.slice(0, 3)).toEqual(["plan", "importFolder@1", "addCall@2"]);
    const [first, second] = h.applies;
    expect(first?.options).toMatchObject({
      label: "Include pipeline GREETINGS",
      group: (second?.options as { group: string } | undefined)?.group,
    });
    expect(store.getState().selected).toBe(NODE);
  });

  it("F-414 IO-23: a refusal from the engine is returned as it is and nothing is applied", async () => {
    const h = pipelining({
      refuse: {
        ok: false,
        revision: 1,
        code: "invalid",
        message: "example/greetings can't be included. Nothing was changed.",
        path: null,
        problems: [],
      },
    });
    const store = make(h);
    await store.getState().open(request);
    expect(await store.getState().includeGithubPipeline(include())).toEqual({
      ok: false,
      message: "example/greetings can't be included. Nothing was changed.",
    });
    expect(h.applies).toEqual([]);
  });

  it("F-414 AR-23: a refusal that already ends 'Nothing was changed.' is wrapped without saying it twice", async () => {
    const own = "main.nf already calls GREETINGS. Nothing was changed.";
    const h = pipelining({ refuseCall: own });
    const store = make(h);
    await store.getState().open(request);
    expect(await store.getState().includeGithubPipeline(include())).toEqual({
      ok: false,
      message: `Couldn't add GREETINGS: ${own}`,
    });
    const plain = pipelining({ refuseCall: "Already called." });
    const other = make(plain);
    await other.getState().open(request);
    expect(await other.getState().includeGithubPipeline(include())).toEqual({
      ok: false,
      message: "Couldn't add GREETINGS: Already called. Nothing was changed.",
    });
  });
});
