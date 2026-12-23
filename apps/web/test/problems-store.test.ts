import {
  type ApplyOutcome,
  type Diagnostic,
  type DocumentationTarget,
  EMPTY_HISTORY,
  type EngineApi,
  type EngineRefusal,
  NO_FILTER,
  type ProjectSummary,
  problemKey,
  type QuickFix,
  type WorkflowRef,
} from "@nf-builder/engine";
import { describe, expect, it } from "vitest";
import { createStore } from "zustand/vanilla";
import { createCanvasStore } from "../src/canvas/canvas-store";
import type { PopupRequest } from "../src/popup/popup-store";
import { createProblemsStore, groupKey } from "../src/problems/problems-store";
import { pageStore } from "../src/shell/page-store";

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
const summaryAt = (
  revision: number,
  workflows: WorkflowRef[] = [entry],
): ProjectSummary => ({
  revision,
  version: "26.10",
  files: [],
  workflows,
  layout: { state: "absent", message: null },
});
const fix: QuickFix = {
  title: "Replace `Channel` with `channel`",
  path: "main.nf",
  edits: [{ start: 95, end: 102, text: "channel" }],
};
const warning: Diagnostic = {
  path: "main.nf",
  range: { ...range, start: 95, end: 102 },
  severity: "warning",
  message: "The use of `Channel` is deprecated",
  code: "deprecated-channel",
  fix,
};
const suggestion: Diagnostic = {
  path: "main.nf",
  range: { ...range, start: 70, end: 78 },
  severity: "suggestion",
  message: "Legacy workflow",
  code: "legacy-workflow",
};

const refusal = (
  code: EngineRefusal["code"],
  message: string,
): EngineRefusal => ({
  ok: false,
  revision: null,
  code,
  message,
  path: null,
  problems: [],
});

/** A fake engine that records its calls; `diagnose` answers each pull. */
function fake(
  options: {
    diagnose?: (call: number) => Promise<Diagnostic[]> | Diagnostic[];
    revision?: () => number;
    applyFix?: () => Promise<ApplyOutcome>;
    workflows?: WorkflowRef[];
    nodes?: unknown[];
    registry?: { path: string; module: string }[];
    documentation?: Record<string, DocumentationTarget>;
    /** The files `readFile` answers with; any other path is null. */
    files?: Record<string, string>;
  } = {},
) {
  const calls: string[] = [];
  let pulls = 0;
  const revision = options.revision ?? (() => 1);
  const engine = {
    open: async () => summaryAt(revision(), options.workflows),
    project: async (path: string, workflow: string | null) => {
      calls.push(`project ${path}#${workflow ?? ""}`);
      const found = (options.workflows ?? [entry]).find(
        (w) => w.path === path && w.name === workflow,
      );
      return {
        revision: revision(),
        projection: {
          workflow: found ?? entry,
          nodes: options.nodes ?? [],
          edges: [],
          statements: [],
        },
      };
    },
    diagnostics: async () => {
      const call = ++pulls;
      calls.push("diagnostics");
      const at = revision();
      const list = await (options.diagnose?.(call) ?? [warning, suggestion]);
      return {
        revision: at,
        diagnostics: list,
        registry: options.registry ?? [],
        documentation: options.documentation ?? {},
      };
    },
    applyFix: async (...args: unknown[]) => {
      calls.push(`applyFix@${args[1]}`);
      return (
        options.applyFix?.() ??
        refusal("stale", "main.nf changed after its problems were checked.")
      );
    },
    history: async () => EMPTY_HISTORY,
    details: async () => refusal("no-project", "none"),
    readFile: async (path: string) => options.files?.[path] ?? null,
    listFiles: async () => ({ files: [] }),
  } as unknown as EngineApi;
  return { engine, calls };
}

function setup(
  options: Parameters<typeof fake>[0] & {
    readOnly?: () => boolean;
    openPopup?: (request: PopupRequest) => Promise<void>;
    schema?: Parameters<typeof createProblemsStore>[0]["schema"];
  } = {},
) {
  const { engine, calls } = fake(options);
  const workspace = createCanvasStore(() => engine);
  const queue: (() => void)[] = [];
  const plugins = createStore<{ pluginsKey: string }>()(() => ({
    pluginsKey: "",
  }));
  const problems = createProblemsStore({
    engine: () => engine,
    workspace,
    pluginsKey: plugins,
    schedule: (fn) => queue.push(fn),
    ...(options.readOnly === undefined ? {} : { readOnly: options.readOnly }),
    ...(options.openPopup === undefined
      ? {}
      : { openPopup: options.openPopup }),
    ...(options.schema === undefined ? {} : { schema: options.schema }),
  });
  /** Runs what was scheduled, then lets the pulls settle. */
  const settle = async () => {
    for (let i = 0; i < 20; i++) {
      while (queue.length > 0) queue.shift()?.();
      await new Promise((r) => setTimeout(r, 0));
    }
  };
  return { engine, calls, workspace, problems, settle, plugins };
}

describe("problems store", () => {
  it("F-309 UX-03 AR-30: showing a project pulls the diagnostics after the projection request and keeps them with their revision", async () => {
    const { workspace, problems, calls, settle } = setup();
    expect(problems.getState().status).toBe("idle");
    await workspace.getState().show(summaryAt(1));
    expect(problems.getState().status).toBe("loading");
    await settle();
    expect(calls).toEqual(["project main.nf#", "diagnostics"]);
    const state = problems.getState();
    expect(state.status).toBe("ready");
    expect(state.revision).toBe(1);
    expect(state.sections.counts).toEqual({
      errors: 0,
      warnings: 1,
      suggestions: 1,
      problems: 1,
    });
    expect(state.diagnostics).toEqual([warning, suggestion]);
  });

  it("F-405 LA-35: the registry folders of the pull group the sections, registry files last", async () => {
    const own: Diagnostic = { ...suggestion, path: "z.nf" };
    const registered: Diagnostic = {
      ...suggestion,
      path: "modules/nf-core/a/main.nf",
    };
    const { workspace, problems, settle } = setup({
      diagnose: () => [registered, own],
      registry: [{ path: "modules/nf-core/a", module: "nf-core/a" }],
    });
    await workspace.getState().show(summaryAt(1));
    await settle();
    expect(
      problems.getState().sections.suggestions.map((g) => [g.path, g.module]),
    ).toEqual([
      ["z.nf", null],
      ["modules/nf-core/a/main.nf", "nf-core/a"],
    ]);
  });

  it("F-505 FI-03: a new plugin scopes key pulls the diagnostics again at the same revision", async () => {
    const { workspace, problems, calls, settle, plugins } = setup();
    await workspace.getState().show(summaryAt(1));
    await settle();
    expect(calls.filter((c) => c === "diagnostics")).toHaveLength(1);
    plugins.setState({ pluginsKey: "nf-schema@3.1.0" });
    await settle();
    expect(calls.filter((c) => c === "diagnostics")).toHaveLength(2);
    expect(problems.getState().status).toBe("ready");
    plugins.setState({ pluginsKey: "nf-schema@3.1.0" });
    await settle();
    expect(calls.filter((c) => c === "diagnostics")).toHaveLength(2);
  });

  it("F-309: each new revision pulls again; one pull is in flight, the latest revision wins and an older result is dropped", async () => {
    let current = 1;
    const gates: (() => void)[] = [];
    const { workspace, problems, calls, settle } = setup({
      revision: () => current,
      diagnose: (call) =>
        call === 1
          ? new Promise((resolve) =>
              gates.push(() => resolve([warning, suggestion])),
            )
          : [suggestion],
    });
    await workspace.getState().show(summaryAt(1));
    await settle();
    expect(calls.filter((c) => c === "diagnostics")).toHaveLength(1);
    // the revision moves on while the first pull is still in flight
    current = 2;
    await workspace.getState().changed({
      revision: 2,
      files: [],
      workflows: [entry],
      history: EMPTY_HISTORY,
    } as never);
    await settle();
    // still one in flight: the second request waits for it
    expect(calls.filter((c) => c === "diagnostics")).toHaveLength(1);
    gates[0]?.();
    await settle();
    expect(calls.filter((c) => c === "diagnostics")).toHaveLength(2);
    const state = problems.getState();
    expect(state.revision).toBe(2);
    expect(state.diagnostics).toEqual([suggestion]);
    expect(state.status).toBe("ready");
  });

  it("F-309: closing or switching the project resets the diagnostics and closes the panel", async () => {
    const { workspace, problems, settle } = setup();
    await workspace.getState().show(summaryAt(1));
    await settle();
    problems.getState().show("suggestions", "k");
    expect(problems.getState().open).toBe(true);
    await workspace.getState().show(summaryAt(1));
    expect(problems.getState()).toMatchObject({
      status: "loading",
      open: false,
      diagnostics: [],
      focus: null,
    });
    await settle();
    expect(problems.getState().status).toBe("ready");
    workspace.setState({ summary: null, session: 99 });
    expect(problems.getState()).toMatchObject({
      status: "idle",
      diagnostics: [],
      open: false,
    });
  });

  it("F-309 UX-03: a failed pull reports its message", async () => {
    const { workspace, problems, settle } = setup({
      diagnose: () => Promise.reject(new Error("worker gone")),
    });
    await workspace.getState().show(summaryAt(1));
    await settle();
    expect(problems.getState()).toMatchObject({
      status: "failed",
      message: "worker gone",
    });
  });

  it("F-309 ADR-0042: a fix is sent with the diagnostics' revision and announces its title; a stale refusal pulls again and announces the refusal, with no retry", async () => {
    const applied = {
      ok: true,
      revision: 2,
      files: [],
      remodelled: [],
      workflows: [entry],
      history: EMPTY_HISTORY,
      label: fix.title,
    } as unknown as ApplyOutcome;
    let result: ApplyOutcome | null = applied;
    let current = 1;
    const { workspace, problems, calls, settle } = setup({
      revision: () => current,
      applyFix: async () =>
        result ?? refusal("stale", "main.nf changed after its problems."),
    });
    await workspace.getState().show(summaryAt(1));
    await settle();
    const outcome = await problems.getState().applyFix(warning);
    expect(outcome?.ok).toBe(true);
    expect(calls).toContain("applyFix@1");
    expect(problems.getState().notice).toBe(`Applied: ${fix.title}`);
    expect(problems.getState().applying).toBeNull();

    result = null;
    current = 2;
    await settle();
    const before = calls.filter((c) => c === "diagnostics").length;
    const refused = await problems.getState().applyFix(warning);
    expect(refused?.ok).toBe(false);
    expect(problems.getState().notice).toBe(
      "main.nf changed after its problems.",
    );
    await settle();
    expect(calls.filter((c) => c === "diagnostics").length).toBe(before + 1);
    expect(calls.filter((c) => c.startsWith("applyFix"))).toHaveLength(2);
    // a diagnostic without a fix is not sent
    expect(await problems.getState().applyFix(suggestion)).toBeNull();
  });

  it("F-309 ADR-0042: when two quick fixes overlap, the first to finish leaves the second still applying", async () => {
    const other: Diagnostic = {
      ...warning,
      range: { ...range, start: 120, end: 127 },
      code: "other-fix",
    };
    const releases: (() => void)[] = [];
    const { workspace, problems, settle } = setup({
      applyFix: () =>
        new Promise<ApplyOutcome>((resolve) =>
          releases.push(() => resolve(refusal("stale", "changed"))),
        ),
    });
    await workspace.getState().show(summaryAt(1));
    await settle();
    const first = problems.getState().applyFix(warning);
    const second = problems.getState().applyFix(other);
    expect(problems.getState().applying).toBe(problemKey(other));
    // the engine takes them one at a time
    const reached = async (n: number) => {
      for (let i = 0; i < 20 && releases.length < n; i++)
        await new Promise((r) => setTimeout(r, 0));
      expect(releases).toHaveLength(n);
    };
    await reached(1);
    releases[0]?.();
    await first;
    expect(problems.getState().applying).toBe(problemKey(other));
    await reached(2);
    releases[1]?.();
    await second;
    expect(problems.getState().applying).toBeNull();
  });

  it("F-309 UX-03: toggle opens the panel on a tab, switches tabs, and closes it on the open tab", () => {
    const { problems } = setup();
    const s = () => problems.getState();
    expect([s().open, s().view]).toEqual([false, "problems"]);
    s().toggle("suggestions");
    expect([s().open, s().view]).toEqual([true, "suggestions"]);
    s().toggle("problems");
    expect([s().open, s().view]).toEqual([true, "problems"]);
    s().toggle("problems");
    expect(s().open).toBe(false);
    s().show("problems", problemKey(warning));
    expect(s().focus).toBe(problemKey(warning));
    s().close();
    expect(s()).toMatchObject({ open: false, focus: null });
  });

  const wide = { ...entry, range: { ...range, start: 60, end: 200 } };
  const lib: WorkflowRef = {
    ...entry,
    path: "lib.nf",
    name: "LIB",
    range: { ...range, start: 0, end: 50 },
  };
  const numbers = {
    id: "main.nf#/numbers",
    kind: "call",
    range: { ...range, start: 90, end: 110 },
  };
  const whole = {
    id: "main.nf#/params",
    kind: "params",
    range: wide.range,
  };
  const shown = async (options: Parameters<typeof setup>[0]) => {
    const made = setup({ workflows: [wide, lib], ...options });
    await made.workspace.getState().open({ version: "26.10", files: [] });
    await made.settle();
    return made;
  };

  it("F-309 UX-30: goTo selects the innermost node of a diagnostic inside a workflow, without reloading an active tab, and asks the canvas to centre it", async () => {
    const { workspace, problems, calls } = await shown({
      nodes: [whole, numbers],
    });
    const before = calls.filter((c) => c.startsWith("project")).length;
    await problems.getState().goTo(warning);
    const s = workspace.getState();
    expect(s.selected).toBe(numbers.id);
    expect(s.focusNode).toMatchObject({ id: numbers.id });
    expect(calls.filter((c) => c.startsWith("project"))).toHaveLength(before);
    // the tab keeps its mode and the panel's state is left alone
    expect(s.tabs.find((t) => t.id === s.activeTab)?.mode).toBe("graph");
    expect(s.reveal).toBeNull();
  });

  it("F-309 UX-27: goTo reveals a diagnostic outside every node in its file's code, switching a Graph tab to Split; a file without workflows opens a Code-only file tab", async () => {
    const { workspace, problems } = await shown({ nodes: [whole, numbers] });
    // inside the workflow but in no node: legacy-workflow is a modelled workflow's own keyword
    await problems.getState().goTo(suggestion);
    let s = workspace.getState();
    expect(s.selected).toBeNull();
    expect(s.focusNode).toBeNull();
    expect(s.tabs.find((t) => t.id === s.activeTab)?.mode).toBe("split");
    expect(s.reveal).toMatchObject({ path: "main.nf", start: 70, end: 78 });
    // a file with no workflow
    const process: Diagnostic = {
      ...suggestion,
      path: "modules/local/legacy_count/main.nf",
      range: { ...range, start: 8, end: 20 },
      code: "legacy-process",
    };
    await problems.getState().goTo(process);
    s = workspace.getState();
    expect(s.activeTab).toBe("file:modules/local/legacy_count/main.nf");
    expect(s.reveal).toMatchObject({
      path: "modules/local/legacy_count/main.nf",
      start: 8,
      end: 20,
    });
    // a diagnostic in another workflow's file opens that tab
    const elsewhere: Diagnostic = {
      ...warning,
      path: "lib.nf",
      range: { ...range, start: 10, end: 12 },
    };
    await problems.getState().goTo(elsewhere);
    expect(workspace.getState().activeTab).toBe("lib.nf#LIB");
  });

  it("F-703 UX-04 UX-27: goTo while read-only still selects and centres a node but never changes a tab's stored mode, and for code only selects the row", async () => {
    let readOnly = true;
    const { workspace, problems } = await shown({
      nodes: [whole, numbers],
      readOnly: () => readOnly,
    });
    await problems.getState().goTo(warning);
    let s = workspace.getState();
    expect(s.selected).toBe(numbers.id);
    expect(s.focusNode).toMatchObject({ id: numbers.id });
    await problems.getState().goTo(suggestion);
    s = workspace.getState();
    expect(s.tabs.find((t) => t.id === s.activeTab)?.mode).toBe("graph");
    expect(s.reveal).toBeNull();
    readOnly = false;
    await problems.getState().goTo(suggestion);
    s = workspace.getState();
    expect(s.tabs.find((t) => t.id === s.activeTab)?.mode).toBe("split");
  });

  it("F-312 F-316 LA-54: describe opens the popup of the declaration, addressed by name, on the field", async () => {
    const field = { section: "takes", row: 1, part: "description" } as const;
    const requests: PopupRequest[] = [];
    const d: Diagnostic = {
      ...suggestion,
      open: { path: "lib.nf", declaration: "LIB", field },
    };
    const at = { kind: "declaration", path: "lib.nf", name: "LIB" } as const;
    const { problems } = await shown({
      diagnose: () => [d],
      documentation: { [problemKey(d)]: { kind: "popup", at, field } },
      openPopup: async (request) => void requests.push(request),
    });
    await problems.getState().describe(d);
    expect(requests).toMatchObject([{ at, focus: field }]);
  });

  it("F-312 LA-54: describe shows the code for a code target, and does nothing in read-only or without an action", async () => {
    const field = { section: "description", row: null, part: null } as const;
    const requests: PopupRequest[] = [];
    let readOnly = false;
    const d: Diagnostic = {
      ...suggestion,
      open: { path: "main.nf", declaration: "", field },
    };
    const { workspace, problems } = await shown({
      diagnose: () => [d],
      documentation: {
        [problemKey(d)]: { kind: "code", path: "main.nf", range: d.range },
      },
      readOnly: () => readOnly,
      openPopup: async (request) => void requests.push(request),
    });
    await problems.getState().describe(suggestion);
    readOnly = true;
    await problems.getState().describe(d);
    expect(workspace.getState().reveal).toBeNull();
    readOnly = false;
    await problems.getState().describe(d);
    expect(workspace.getState().reveal).toMatchObject({
      path: "main.nf",
      start: d.range.start,
    });
    expect(requests).toEqual([]);
  });

  it("F-602 F-312 LA-54: describe opens the Parameters page in Form, selects the param and asks for its description field", async () => {
    const field = { section: "description", row: null, part: null } as const;
    const d: Diagnostic = {
      ...suggestion,
      open: { path: "nextflow_schema.json", declaration: "times", field },
    };
    const selected: unknown[][] = [];
    const created: string[] = [];
    const { workspace, problems } = await shown({
      diagnose: () => [d],
      files: { "nextflow_schema.json": "{}" },
      documentation: {
        [problemKey(d)]: {
          kind: "schema",
          path: "nextflow_schema.json",
          param: "times",
          field,
          create: false,
        },
      },
      schema: {
        select: (...args) => void selected.push(args),
        create: async (path) => {
          created.push(path);
          return null;
        },
      },
    });
    pageStore.getState().setMode("nextflow_schema.json", "code");
    // an open file tab keeps its mode: a page's Describe is not about it
    await workspace.getState().openFile("README.md");
    workspace.getState().setMode("file:README.md", "preview");
    await problems.getState().describe(d);
    const s = workspace.getState();
    expect(s.activeTab).toBe("file:README.md");
    expect(s.tabs.find((t) => t.id === s.activeTab)?.mode).toBe("preview");
    expect(pageStore.getState().modes["nextflow_schema.json"]).toBe("graph");
    expect(selected).toEqual([
      ["nextflow_schema.json", "times", "description"],
    ]);
    expect(created).toEqual([]);
  });

  it("F-602 LA-54 ADR 0079: describe with no schema file creates it first, and stops with the refusal when that fails", async () => {
    const field = { section: "description", row: null, part: null } as const;
    const d: Diagnostic = {
      ...suggestion,
      open: { path: "nextflow_schema.json", declaration: "times", field },
    };
    const calls: string[] = [];
    let ok = false;
    const { problems } = await shown({
      diagnose: () => [d],
      files: { "nextflow_schema.json": "{}" },
      documentation: {
        [problemKey(d)]: {
          kind: "schema",
          path: "nextflow_schema.json",
          param: "times",
          field,
          create: true,
        },
      },
      schema: {
        select: () => void calls.push("select"),
        create: async () => {
          calls.push("create");
          return ok
            ? ({ ok: true } as unknown as ApplyOutcome)
            : refusal("invalid", "No can do.");
        },
      },
    });
    await problems.getState().describe(d);
    expect(calls).toEqual(["create"]);
    expect(problems.getState().notice).toBe("No can do.");
    ok = true;
    await problems.getState().describe(d);
    expect(calls).toEqual(["create", "create", "select"]);
  });

  it("F-717 UX-03: setFilter is session state; show(view, focus) resets the filter", () => {
    const { problems } = setup();
    expect(problems.getState().filter).toEqual(NO_FILTER);
    problems.getState().setFilter({ severity: "error", text: "x" });
    expect(problems.getState().filter).toEqual({
      severity: "error",
      text: "x",
    });
    // closing and showing again keeps it; a focus request clears it
    problems.getState().show("problems");
    problems.getState().close();
    problems.getState().show("suggestions");
    expect(problems.getState().filter).toEqual({
      severity: "error",
      text: "x",
    });
    problems.getState().show("problems", problemKey(warning));
    expect(problems.getState().filter).toEqual(NO_FILTER);
    expect(problems.getState().focus).toBe(problemKey(warning));
  });

  it("F-717 UX-03: toggleGroup collapses and expands a file's group per tab, session only; a focus request expands that problem's group", () => {
    const { problems } = setup();
    expect(problems.getState().collapsed.size).toBe(0);
    problems.getState().toggleGroup("problems", "main.nf");
    expect(
      problems.getState().collapsed.has(groupKey("problems", "main.nf")),
    ).toBe(true);
    expect(
      problems.getState().collapsed.has(groupKey("suggestions", "main.nf")),
    ).toBe(false);
    problems.getState().toggleGroup("suggestions", "other.nf");
    problems.getState().show("problems", problemKey(warning));
    expect(
      problems.getState().collapsed.has(groupKey("problems", "main.nf")),
    ).toBe(false);
    expect(
      problems.getState().collapsed.has(groupKey("suggestions", "other.nf")),
    ).toBe(true);
    problems.getState().toggleGroup("problems", "main.nf");
    problems.getState().toggleGroup("problems", "main.nf");
    expect(
      problems.getState().collapsed.has(groupKey("problems", "main.nf")),
    ).toBe(false);
  });
});
