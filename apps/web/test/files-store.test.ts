import {
  EMPTY_HISTORY,
  type EngineRefusal,
  type FileSummary,
  type ProjectFiles,
  type ProjectSummary,
  type WorkflowRef,
} from "@nf-builder/engine";
import { describe, expect, it } from "vitest";
import { createCanvasStore } from "../src/canvas/canvas-store";
import { createFilesStore } from "../src/files/files-store";
import { clearToasts, toastStore } from "../src/ui/toast-store";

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
const file = (path: string, problems = 0): FileSummary => ({
  path,
  language: "nextflow",
  status: problems === 0 ? "modelled" : "partial",
  problems,
});
const FILES = [
  file("main.nf"),
  file("modules/local/a/main.nf"),
  file("README.md"),
];
const summary = (): ProjectSummary => ({
  revision: 1,
  version: "26.10",
  files: FILES,
  workflows: [entry],
  layout: { state: "absent", message: null },
});

interface Pending {
  readonly resolve: (v: ProjectFiles | EngineRefusal) => void;
}

/** A fake engine whose `listFiles` replies when the test says so. */
function setup(readOnly = false) {
  const pending: Pending[] = [];
  const calls: string[] = [];
  let outcome: () => unknown = () => ({
    ok: false,
    revision: null,
    code: "invalid",
    message: "No.",
    path: null,
    problems: [],
  });
  let diagnosticsNow: unknown[] = [];
  const engine = {
    open: async () => summary(),
    project: async () => ({
      revision: 1,
      projection: { workflow: entry, nodes: [], edges: [], statements: [] },
    }),
    history: async () => EMPTY_HISTORY,
    diagnostics: async () => ({
      revision: 1,
      diagnostics: diagnosticsNow,
      registry: [],
      pluginsKey: "",
    }),
    undo: async () => {
      calls.push("undo");
      return {
        ok: false,
        revision: null,
        code: "invalid",
        message: "No.",
        path: null,
        problems: [],
      };
    },
    readFile: async () => null,
    readBytes: async (path: string) =>
      path === "assets/logo.png" ? new Uint8Array([137, 80, 0]) : null,
    listFiles: () =>
      new Promise<ProjectFiles | EngineRefusal>((resolve) => {
        pending.push({ resolve });
      }),
    apply: async (command: unknown, _revision: number, options: unknown) => {
      calls.push(
        `${JSON.stringify(command)} ${JSON.stringify(options ?? null)}`,
      );
      return outcome();
    },
  } as never;
  const canvas = createCanvasStore(
    () => engine,
    () => readOnly,
  );
  const listeners = new Set<() => void>();
  const files = createFilesStore({
    engine: () => engine,
    canvas,
    onChange: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  });
  const reply = (list: readonly FileSummary[] = FILES, registry = []) => {
    const next = pending.shift();
    if (!next) throw new Error("no pending pull");
    next.resolve({ revision: 1, files: list, registry });
    return new Promise((r) => setTimeout(r, 0));
  };
  const show = () => canvas.getState().show(summary());
  const change = () => {
    for (const fn of listeners) fn();
  };
  const setOutcome = (fn: () => unknown) => {
    outcome = fn;
  };
  const setDiagnostics = (list: unknown[]) => {
    diagnosticsNow = list;
  };
  return {
    files,
    canvas,
    pending,
    calls,
    reply,
    show,
    change,
    setOutcome,
    setDiagnostics,
  };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("F-210 files store", () => {
  it("F-710 step 8: the tree selection follows the active tab", async () => {
    const t = setup();
    t.files.getState().setVisible(true);
    await t.show();
    await tick();
    await t.reply();
    // the loaded list selects the active tab's file
    expect(t.canvas.getState().activeTab).not.toBeNull();
    expect(t.files.getState().selected).toBe("main.nf");
    // another tab moves the selection
    t.canvas.setState({
      tabs: [
        ...t.canvas.getState().tabs,
        {
          id: "file:README.md",
          kind: "file",
          path: "README.md",
          workflow: null,
          label: "README.md",
          mode: "code",
          readOnly: null,
        },
      ],
      activeTab: "file:README.md",
    } as never);
    expect(t.files.getState().selected).toBe("README.md");
  });

  it("F-710 step 8 UX-16: New file and Upload target the active tab's folder when no folder was chosen", async () => {
    const t = setup();
    t.files.getState().setVisible(true);
    await t.show();
    await tick();
    await t.reply();
    // no click in the tree: the selection is the active tab's file, main.nf, at the top
    expect(t.files.getState().targetFolder()).toBe("");
    t.canvas.setState({
      tabs: [
        ...t.canvas.getState().tabs,
        {
          id: "file:modules/local/a/main.nf",
          kind: "file",
          path: "modules/local/a/main.nf",
          workflow: null,
          label: "main.nf",
          mode: "code",
          readOnly: null,
        },
      ],
      activeTab: "file:modules/local/a/main.nf",
    } as never);
    expect(t.files.getState().targetFolder()).toBe("modules/local/a");
  });

  it("F-210 UX-16: showing a project pulls once; a change while visible pulls again, coalesced to one queued pull; a change while hidden pulls when the panel is shown", async () => {
    const t = setup();
    t.files.getState().setVisible(true);
    expect(t.pending).toHaveLength(0); // no project yet
    await t.show();
    await tick();
    expect(t.pending).toHaveLength(1);
    expect(t.files.getState().status).toBe("loading");
    // changes during the pull are one queued pull, not three
    t.change();
    t.change();
    t.change();
    expect(t.pending).toHaveLength(1);
    await t.reply();
    expect(t.pending).toHaveLength(1);
    await t.reply();
    expect(t.files.getState().status).toBe("ready");
    expect(t.pending).toHaveLength(0);
    // hidden: a change pulls nothing; showing pulls
    t.files.getState().setVisible(false);
    t.change();
    await tick();
    expect(t.pending).toHaveLength(0);
    t.files.getState().setVisible(true);
    expect(t.pending).toHaveLength(1);
    await t.reply();
    // showing again without a change doesn't pull
    t.files.getState().setVisible(false);
    t.files.getState().setVisible(true);
    expect(t.pending).toHaveLength(0);
  });

  it("F-210 UX-16: a reply for an older request or another session is dropped", async () => {
    const t = setup();
    t.files.getState().setVisible(true);
    await t.show();
    await tick();
    const stale = t.pending[0];
    // another project shows while the first pull is out
    await t.show();
    await tick();
    stale?.resolve({ revision: 1, files: [file("old.nf")], registry: [] });
    await tick();
    expect(t.files.getState().files).toEqual([]);
    // the queued pull for the new session answers
    t.pending.shift();
    await t.reply([file("new.nf")]);
    expect(t.files.getState().files.map((f) => f.path)).toEqual(["new.nf"]);
  });

  it("F-210 UX-16: a refusal shows as unavailable with its message", async () => {
    const t = setup();
    t.files.getState().setVisible(true);
    await t.show();
    await tick();
    t.pending.shift()?.resolve({
      ok: false,
      code: "internal",
      message: "boom",
    } as EngineRefusal);
    await tick();
    expect(t.files.getState().status).toBe("unavailable");
    expect(t.files.getState().message).toBe("boom");
  });

  it("F-210 UX-16: expand, collapse, select and reveal; folders that vanish leave the expanded set; the target folder follows the selection", async () => {
    const t = setup();
    t.files.getState().setVisible(true);
    await t.show();
    await tick();
    await t.reply();
    const s = () => t.files.getState();
    expect(s().targetFolder()).toBe("");
    s().expand("modules");
    s().toggle("modules/local");
    expect([...s().expanded].sort()).toEqual(["modules", "modules/local"]);
    s().collapse("modules");
    expect([...s().expanded]).toEqual(["modules/local"]);
    // a folder selected is the target; a file's folder otherwise
    s().select("modules/local/a");
    expect(s().targetFolder()).toBe("modules/local/a");
    s().select("modules/local/a/main.nf");
    expect(s().targetFolder()).toBe("modules/local/a");
    s().select("README.md");
    expect(s().targetFolder()).toBe("");
    // reveal expands every ancestor and selects
    s().reveal("modules/local/a/main.nf");
    expect(s().selected).toBe("modules/local/a/main.nf");
    expect([...s().expanded].sort()).toEqual([
      "modules",
      "modules/local",
      "modules/local/a",
    ]);
    // the folder goes: it leaves the expanded set and the selection falls back to the parent
    t.change();
    await t.reply([file("main.nf"), file("README.md")]);
    expect([...s().expanded]).toEqual([]);
    expect(s().selected).toBeNull();
  });

  it("F-210 UX-16 UX-52: open selects the row and opens a script with a workflow on its canvas, anything else as a file", async () => {
    const t = setup();
    t.files.getState().setVisible(true);
    await t.show();
    await tick();
    await t.reply();
    await t.files.getState().open("README.md");
    expect(t.canvas.getState().activeTab).toBe("file:README.md");
    expect(t.files.getState().selected).toBe("README.md");
    await t.files.getState().open("main.nf");
    expect(t.canvas.getState().activeTab).toBe("main.nf#");
  });

  it("F-407 FI-32: open on a binary row selects it, opens no tab and raises the notice", async () => {
    const t = setup();
    t.files.getState().setVisible(true);
    await t.show();
    await tick();
    await t.reply([
      ...FILES,
      {
        path: "assets/logo.png",
        language: "text",
        status: "plain",
        problems: 0,
        binary: true,
        size: 3,
      },
    ]);
    const before = t.canvas.getState().activeTab;
    const opening = t.files.getState().open("assets/logo.png");
    await tick();
    // openPath asks the engine for the file list to learn the file is binary
    await t.reply([
      {
        path: "assets/logo.png",
        language: "text",
        status: "plain",
        problems: 0,
        binary: true,
        size: 3,
      },
    ]);
    await opening;
    expect(t.files.getState().selected).toBe("assets/logo.png");
    expect(t.canvas.getState().activeTab).toBe(before);
    expect(
      t.canvas.getState().tabs.some((tab) => tab.path === "assets/logo.png"),
    ).toBe(false);
    expect(toastStore.getState().toasts.at(-1)?.text).toMatch(
      /^logo\.png is a binary file\./,
    );
  });

  it("F-210 AR-30: the store never holds file text", async () => {
    const t = setup();
    t.files.getState().setVisible(true);
    await t.show();
    await tick();
    await t.reply();
    const text = (v: unknown): boolean =>
      typeof v === "object" && v !== null
        ? Object.entries(v).some(([k, x]) => k === "text" || text(x))
        : false;
    const { files, registry } = t.files.getState();
    expect(text(files)).toBe(false);
    expect(text(registry)).toBe(false);
    expect(Object.keys(t.files.getState())).not.toContain("text");
  });

  it("F-210 F-703 UX-04: createFile and createFolder are refused while read-only, with the refusal message and no engine call", async () => {
    const t = setup(true);
    t.files.getState().setVisible(true);
    await t.show();
    await tick();
    await t.reply();
    const at = { folder: "modules", session: t.canvas.getState().session };
    const message = "Editing needs a larger screen or a wider window.";
    expect(await t.files.getState().createFile("notes.txt", at)).toBe(message);
    expect(await t.files.getState().createFolder("data", at)).toBe(message);
    expect(t.calls).toEqual([]);
    expect(t.files.getState().selected).toBe("main.nf"); // the active tab's file, as before the call
  });

  it('F-210 AR-23 UX-16: createFile and createFolder send createFile through canvas apply with the session, label a folder "Create folder <path>", and return a refusal message', async () => {
    const t = setup();
    t.files.getState().setVisible(true);
    await t.show();
    await tick();
    await t.reply();
    // a refusal comes back as its message and changes nothing
    const at = { folder: "modules", session: t.canvas.getState().session };
    expect(await t.files.getState().createFile("notes.txt", at)).toBe("No.");
    expect(t.files.getState().selected).toBe("main.nf"); // unchanged by the refusal
    t.setOutcome(() => ({
      ok: true,
      revision: 2,
      workflows: [entry],
      files: [{ path: "x", text: "" }],
      history: EMPTY_HISTORY,
    }));
    t.files.getState().select("modules");
    expect(await t.files.getState().createFile("notes.txt", at)).toBeNull();
    expect(t.calls[1]).toBe(
      '{"kind":"createFile","path":"modules/notes.txt"} null',
    );
    const s = t.files.getState();
    expect(s.selected).toBe("modules/notes.txt");
    expect(s.expanded.has("modules")).toBe(true);
    expect(s.notice).toEqual({
      tone: "status",
      text: "Created modules/notes.txt.",
    });
    // the new file opens in a code tab
    expect(t.canvas.getState().activeTab).toBe("file:modules/notes.txt");
    expect(await t.files.getState().createFolder("assets/raw/", at)).toBeNull();
    expect(t.calls[2]).toBe(
      '{"kind":"createFile","path":"modules/assets/raw/.gitkeep"} {"label":"Create folder modules/assets/raw"}',
    );
    expect(t.files.getState().selected).toBe("modules/assets/raw");
    expect(t.files.getState().notice?.text).toBe(
      "Created folder modules/assets/raw.",
    );
  });

  it("F-210 UX-16: createFile and createFolder use the folder and session the dialog opened with, not the selection or session at submit", async () => {
    const t = setup();
    t.files.getState().setVisible(true);
    await t.show();
    await tick();
    await t.reply();
    t.setOutcome(() => ({
      ok: true,
      revision: 2,
      workflows: [entry],
      files: [{ path: "x", text: "" }],
      history: EMPTY_HISTORY,
    }));
    const session = t.canvas.getState().session;
    // the selection moved on while the dialog was open
    t.files.getState().select("modules");
    expect(
      await t.files.getState().createFile("a.txt", { folder: "", session }),
    ).toBeNull();
    expect(t.calls.at(-1)).toContain('"path":"a.txt"');
    expect(
      await t.files.getState().createFolder("d", { folder: "x", session }),
    ).toBeNull();
    expect(t.calls.at(-1)).toContain('"path":"x/d/.gitkeep"');
    // another project opened meanwhile: the file is not created in it
    const before = t.calls.length;
    expect(
      await t.files.getState().createFile("b.txt", { folder: "", session: -1 }),
    ).toBe("The project changed.");
    expect(t.calls).toHaveLength(before);
  });
});

describe("F-313 files store rename, move and remove", () => {
  const ok = (revision = 2) => ({
    ok: true,
    revision,
    workflows: [entry],
    files: [{ path: "x", text: "" }],
    history: EMPTY_HISTORY,
  });
  const ready = async () => {
    clearToasts();
    const t = setup();
    t.files.getState().setVisible(true);
    await t.show();
    await tick();
    await t.reply();
    const at = { folder: "", session: t.canvas.getState().session };
    return { t, at };
  };
  const toasts = () => toastStore.getState().toasts;

  it("F-313: rename, move and remove apply one command each, reveal the result and toast with Undo", async () => {
    const { t, at } = await ready();
    t.setOutcome(ok);
    const s = () => t.files.getState();
    expect(
      await s().rename("modules/local/a/main.nf", "hello.nf", at),
    ).toBeNull();
    expect(t.calls[0]).toBe(
      '{"kind":"moveFile","path":"modules/local/a/main.nf","newPath":"modules/local/a/hello.nf"} null',
    );
    expect(s().selected).toBe("modules/local/a/hello.nf");
    expect(s().expanded.has("modules/local/a")).toBe(true);
    expect(toasts().at(-1)?.text).toBe(
      "Renamed modules/local/a/main.nf to hello.nf.",
    );
    expect(toasts().at(-1)?.action?.label).toBe("Undo");

    expect(await s().move("README.md", "docs", at)).toBeNull();
    expect(t.calls[1]).toBe(
      '{"kind":"moveFile","path":"README.md","newPath":"docs/README.md"} null',
    );
    expect(s().selected).toBe("docs/README.md");
    expect(toasts().at(-1)?.text).toBe("Moved README.md to docs/.");
    expect(await s().move("docs/README.md", "", at)).toBeNull();
    expect(t.calls[2]).toContain('"newPath":"README.md"');
    expect(toasts().at(-1)?.text).toBe(
      "Moved docs/README.md to the top of the project.",
    );

    expect(await s().remove("modules/local/a", at)).toBeNull();
    expect(t.calls[3]).toBe(
      '{"kind":"deleteFile","path":"modules/local/a"} null',
    );
    // the parent is revealed and selected, the folder gone
    expect(s().selected).toBe("modules/local");
    expect(toasts().at(-1)?.text).toBe("Deleted modules/local/a.");
    expect(toasts().at(-1)?.action?.label).toBe("Undo");
  });

  it("F-313: a refusal returns its message and toasts an error; a name with / is refused without an engine call", async () => {
    const { t, at } = await ready();
    expect(await t.files.getState().rename("README.md", "b.md", at)).toBe(
      "No.",
    );
    expect(toasts().at(-1)).toMatchObject({ text: "No.", tone: "error" });
    const before = t.calls.length;
    expect(
      await t.files.getState().rename("README.md", "x/b.md", at),
    ).toContain("can't contain /");
    expect(t.calls).toHaveLength(before);
  });

  it("F-313 ADR-0056: read-only refuses with no engine call", async () => {
    clearToasts();
    const t = setup(true);
    t.files.getState().setVisible(true);
    await t.show();
    await tick();
    await t.reply();
    const at = { folder: "", session: t.canvas.getState().session };
    const message = "Editing needs a larger screen or a wider window.";
    expect(await t.files.getState().rename("README.md", "b.md", at)).toBe(
      message,
    );
    expect(await t.files.getState().move("README.md", "docs", at)).toBe(
      message,
    );
    expect(await t.files.getState().remove("README.md", at)).toBe(message);
    expect(t.calls).toEqual([]);
  });

  const includeProblem = (path: string) => ({
    path,
    code: "include-target",
    severity: "error",
    message: "x",
  });

  it("F-313 UX-16: the delete toast says how many files' includes now fail, counting only new ones", async () => {
    const { t, at } = await ready();
    // one file already had a broken include; two more break with the delete
    t.setDiagnostics([includeProblem("old.nf")]);
    t.setOutcome(() => {
      t.setDiagnostics([
        includeProblem("old.nf"),
        includeProblem("main.nf"),
        includeProblem("flows/a.nf"),
        includeProblem("flows/a.nf"),
      ]);
      return ok();
    });
    await t.files.getState().remove("modules/local/a", at);
    expect(toasts().at(-1)?.text).toBe(
      "Deleted modules/local/a. 2 files include it.",
    );
    t.setOutcome(() => {
      t.setDiagnostics([includeProblem("one.nf")]);
      return ok();
    });
    t.setDiagnostics([]);
    await t.files.getState().remove("README.md", at);
    expect(toasts().at(-1)?.text).toBe(
      "Deleted README.md. 1 file includes it.",
    );
  });

  it("F-313 AR-23 UX-70: the toast's Undo undoes only while its change is still the newest step, else says so", async () => {
    const { t, at } = await ready();
    const step = (label: string, count: number) => () => ({
      ...ok(count + 1),
      history: { undo: label, redo: null, undoCount: count, redoCount: 0 },
    });
    t.setOutcome(step("Delete README.md", 1));
    await t.files.getState().remove("README.md", at);
    const undo = () => toasts().at(-1)?.action?.run();
    undo();
    await tick();
    expect(t.calls.filter((c) => c === "undo")).toHaveLength(1);
    // another step landed since: the toast's Undo would take back the wrong one
    t.setOutcome(step("Delete README.md", 1));
    await t.files.getState().remove("README.md", at);
    const stale = toasts().at(-1)?.action;
    await t.canvas.getState().changed({
      revision: 9,
      workflows: [entry],
      files: [],
      history: {
        undo: "Edit main.nf",
        redo: null,
        undoCount: 2,
        redoCount: 0,
      },
    } as never);
    stale?.run();
    await tick();
    expect(t.calls.filter((c) => c === "undo")).toHaveLength(1);
    expect(toasts().at(-1)?.text).toBe("Already changed.");
  });
});

describe("F-506 files store make local copy", () => {
  const registry = [
    { path: "modules/nf-core/fastqc", module: "nf-core/fastqc" },
  ] as never;
  const list = [
    file("main.nf"),
    file("modules/nf-core/fastqc/main.nf"),
    file("modules/nf-core/fastqc/meta.yml"),
  ];
  const ready = async (readOnly = false) => {
    clearToasts();
    const t = setup(readOnly);
    t.files.getState().setVisible(true);
    await t.show();
    await tick();
    await t.reply(list, registry);
    return t;
  };

  it("F-506 step 2: makeLocalCopy sends one command, reveals the copy, and says where it went, with Undo", async () => {
    const t = await ready();
    t.setOutcome(() => ({
      ok: true,
      revision: 2,
      workflows: [entry],
      files: [],
      history: EMPTY_HISTORY,
    }));
    const at = { folder: "", session: t.canvas.getState().session };
    expect(
      await t.files.getState().makeLocalCopy("modules/nf-core/fastqc", at),
    ).toBeNull();
    expect(t.calls).toEqual([
      '{"kind":"makeLocalCopy","folder":"modules/nf-core/fastqc"} null',
    ]);
    expect(t.files.getState().selected).toBe("modules/local/fastqc");
    const toast = toastStore.getState().toasts.at(-1);
    expect(toast?.text).toBe(
      "Made a local copy of nf-core/fastqc in modules/local/fastqc.",
    );
    expect(toast?.action?.label).toBe("Undo");
  });

  it("F-506 FI-22: a refusal returns its message", async () => {
    const t = await ready();
    const at = { folder: "", session: t.canvas.getState().session };
    expect(
      await t.files.getState().makeLocalCopy("modules/nf-core/fastqc", at),
    ).toBe("No.");
  });

  it("F-506 F-703: refused in read-only with no engine call", async () => {
    const t = await ready(true);
    const at = { folder: "", session: t.canvas.getState().session };
    expect(
      await t.files.getState().makeLocalCopy("modules/nf-core/fastqc", at),
    ).toBe("Editing needs a larger screen or a wider window.");
    expect(t.calls).toEqual([]);
  });

  it("F-507: updateRegistryModule applies one command, toasts Updated with Undo, and toasts the refusal message on failure", async () => {
    const t = await ready();
    const bundle = {
      name: "nf-core/fastqc",
      version: "0.0.0-new",
      files: [],
      requires: [],
    };
    const at = { folder: "", session: t.canvas.getState().session };
    expect(
      await t.files
        .getState()
        .updateRegistryModule("modules/nf-core/fastqc", bundle, at),
    ).toBe("No.");
    expect(toastStore.getState().toasts.at(-1)).toMatchObject({
      text: "No.",
      tone: "error",
    });
    t.setOutcome(() => ({
      ok: true,
      revision: 2,
      workflows: [entry],
      files: [],
      history: EMPTY_HISTORY,
    }));
    expect(
      await t.files
        .getState()
        .updateRegistryModule("modules/nf-core/fastqc", bundle, at),
    ).toBeNull();
    expect(t.calls.at(-1)).toContain('"kind":"updateRegistryModule"');
    const toast = toastStore.getState().toasts.at(-1);
    expect(toast?.text).toBe("Updated nf-core/fastqc to 0.0.0-new.");
    expect(toast?.action?.label).toBe("Undo");
  });
});

describe("files search query (UX-16, ADR-0130)", () => {
  const ready = async () => {
    const t = setup();
    t.files.getState().setVisible(true);
    await t.show();
    await tick();
    await t.reply();
    return t;
  };
  const ok = () => ({
    ok: true,
    revision: 2,
    workflows: [entry],
    files: [],
    history: EMPTY_HISTORY,
  });

  it("UX-16 ADR-0130: setQuery keeps the text and clears a status notice, not an alert", async () => {
    const t = await ready();
    expect(t.files.getState().query).toBe("");
    t.files.getState().notify({ tone: "status", text: "Created x." });
    t.files.getState().setQuery("main");
    expect(t.files.getState().query).toBe("main");
    expect(t.files.getState().notice).toBeNull();
    t.files.getState().notify({ tone: "alert", text: "No." });
    t.files.getState().setQuery("mai");
    expect(t.files.getState().notice).toEqual({ tone: "alert", text: "No." });
  });

  it("UX-16 ADR-0130: a new file or folder clears the search, so its row shows", async () => {
    const t = await ready();
    t.setOutcome(ok);
    const at = { folder: "", session: t.canvas.getState().session };
    t.files.getState().setQuery("zzz");
    await t.files.getState().createFile("a.txt", at);
    expect(t.files.getState().query).toBe("");
    t.files.getState().setQuery("zzz");
    await t.files.getState().createFolder("assets", at);
    expect(t.files.getState().query).toBe("");
  });

  it("UX-16 ADR-0130: rename, move, delete and a refused create keep the search", async () => {
    const t = await ready();
    const at = { folder: "", session: t.canvas.getState().session };
    t.files.getState().setQuery("main");
    await t.files.getState().createFile("a.txt", at);
    t.setOutcome(ok);
    await t.files.getState().rename("README.md", "r.md", at);
    await t.files.getState().move("README.md", "docs", at);
    await t.files.getState().remove("README.md", at);
    expect(t.files.getState().query).toBe("main");
  });

  it("UX-16 ADR-0130: another project starts with an empty search", async () => {
    const t = await ready();
    t.files.getState().setQuery("main");
    await t.show();
    expect(t.files.getState().query).toBe("");
  });
});
