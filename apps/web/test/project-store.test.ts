import type { ImportPlan } from "@nf-builder/sources";
import { type GithubClient, GithubError } from "@nf-builder/sources/github";
import { describe, expect, it, vi } from "vitest";
import { canvasStore } from "../src/canvas/canvas-store";
import type { Review } from "../src/import/github-import";
import type { NewProjectRequest } from "../src/project/new-project-dialog";
import {
  createProjectStore,
  type ProjectStoreDeps,
} from "../src/project/project-store";
import { resetPersistenceRequest } from "../src/project/storage-health";
import { clearToasts, toastStore } from "../src/ui/toast-store";
import {
  INITIAL_STATUS,
  type ProjectMeta,
  type WorkspaceApi,
  type WorkspaceStatus,
} from "../src/workspace/types";

const meta = (id: string, over: Partial<ProjectMeta> = {}): ProjectMeta => ({
  id,
  name: id,
  languageVersion: "26.10",
  createdAt: 1,
  updatedAt: 1,
  openedAt: 1,
  ...over,
});
const ready = (over: Partial<WorkspaceStatus> = {}): WorkspaceStatus => ({
  ...INITIAL_STATUS,
  storage: "ready",
  ...over,
});
const request = (name: string, over: Partial<NewProjectRequest> = {}) => ({
  name,
  languageVersion: "26.10",
  template: "blank",
  publishDocs: true,
  metroMap: false,
  ...over,
});
const settle = () => new Promise((r) => setTimeout(r, 0));

function fixture(
  initial: WorkspaceStatus,
  storage?: () => StorageManager | undefined,
  readOnly?: () => boolean,
  extra: Partial<ProjectStoreDeps> = {},
) {
  const calls: string[] = [];
  const shown: unknown[] = [];
  const gone = { count: 0 };
  let push: (s: WorkspaceStatus) => void = () => undefined;
  const workspace = {
    watch: vi.fn(async (l: (s: WorkspaceStatus) => void) => {
      calls.push("watch");
      push = l;
      return initial;
    }),
    createProject: vi.fn(async (input: { name: string }) => {
      calls.push("createProject");
      return meta("new", { name: input.name });
    }),
    openProject: vi.fn(async (id: string) => {
      calls.push(`openProject:${id}`);
      return { summary: { revision: 7 }, seq: 0 };
    }),
    importProject: vi.fn(async (input: { name: string; files: unknown[] }) => {
      calls.push("importProject");
      return { meta: meta("imp", { name: input.name }) };
    }),
    report: vi.fn(async () => {
      calls.push("report");
      return {
        revision: 7,
        files: 2,
        parseFailures: [],
        processes: { typed: 0, legacy: 1 },
        workflows: { typed: 0, legacy: 0 },
        diagnostics: { errors: 0, warnings: 0, suggestions: 2 },
      };
    }),
    renameProject: vi.fn(async () => meta("x")),
    deleteProject: vi.fn(async () => {
      calls.push("deleteProject");
    }),
    close: vi.fn(async () => {
      calls.push("close");
    }),
    projectFileCounts: vi.fn(async () => {
      calls.push("projectFileCounts");
      return { a: 3 };
    }),
  } as unknown as WorkspaceApi;
  const github = {
    download: vi.fn(
      async (_r: unknown, _sha: string, files: { path: string }[]) =>
        files.map((f) => ({ path: f.path, bytes: new ArrayBuffer(1) })),
    ),
  };
  const deps: ProjectStoreDeps = {
    github: () => github as unknown as GithubClient,
    workspace: () => workspace,
    palette: async (v) => {
      calls.push(`palette:${v}`);
    },
    templates: async (v) => {
      calls.push(`templates:${v}`);
    },
    storage: storage ?? (() => undefined),
    ...(readOnly === undefined ? {} : { readOnly }),
    ...extra,
    languageVersion: "26.10",
    canvas: {
      show: async (summary) => {
        shown.push(summary);
      },
      projectGone: () => {
        gone.count++;
      },
    },
  };
  resetPersistenceRequest();
  return {
    calls,
    shown,
    gone,
    workspace,
    github,
    store: createProjectStore(deps),
    push: (s: WorkspaceStatus) => push(s),
  };
}

describe("F-202 F-205 project store and canvas", () => {
  it("F-202 F-205 UX-20: every successful openProject (create, open) shows the summary on the canvas", async () => {
    const f = fixture(ready({ projects: [meta("recent")] }));
    await f.store.getState().start();
    await f.store.getState().create({
      name: "New",
      languageVersion: "26.10",
      template: "blank",
      publishDocs: true,
      metroMap: false,
    });
    await f.store.getState().open("recent");
    await settle();
    expect(f.shown).toEqual([{ revision: 7 }, { revision: 7 }]);
  });

  it("F-403 UX-60: create sends the import choice without a template, then opens the new project", async () => {
    const f = fixture(ready());
    await f.store.getState().create({
      name: "Zip",
      languageVersion: "26.10",
      publishDocs: false,
      metroMap: false,
      import: { id: "stage-1", ignore: "data/\n" },
    });
    expect(f.workspace.createProject).toHaveBeenCalledWith({
      name: "Zip",
      languageVersion: "26.10",
      files: [],
      publishDocs: false,
      metroMap: false,
      import: { id: "stage-1", ignore: "data/\n" },
    });
    expect(f.calls).toContain("openProject:new");
  });

  it("F-319 UX-61: a zip import sets the import report after the project opens, and the toast reads 'Imported <name>: N files.'", async () => {
    const f = fixture(ready());
    const summary = {
      source: "rnaseq-nf-main.zip",
      stripped: null,
      files: 22,
      bytes: 100,
      skipped: [
        { reason: "binary-too-large", count: 1, bytes: 5, paths: ["logo.png"] },
      ],
      ignore: "data/\n",
      ignoreProblems: [],
    } as const;
    await f.store.getState().create({
      name: "Zip",
      languageVersion: "26.10",
      publishDocs: false,
      metroMap: false,
      import: { id: "stage-1", ignore: "data/\n" },
      importSummary: summary,
    });
    expect(f.calls.slice(-2)).toEqual(["openProject:new", "report"]);
    expect(f.store.getState().importReport).toMatchObject({
      source: { kind: "zip", name: "rnaseq-nf-main.zip" },
      projectName: "Zip",
      imported: 22,
      skipped: summary.skipped,
    });
    expect(toastStore.getState().toasts.map((t) => t.text)).toContain(
      "Imported Zip: 22 files.",
    );
  });

  it("F-202 F-205 UX-20: a failed open shows nothing", async () => {
    const f = fixture(ready());
    (f.workspace.openProject as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error("no"),
    );
    await expect(f.store.getState().open("x")).rejects.toThrow("no");
    expect(f.shown).toEqual([]);
  });

  it("F-202 F-205 UX-20: a status with no current project resets the canvas; one with a current project does not", async () => {
    const f = fixture(ready());
    await f.store.getState().start();
    const before = f.gone.count;
    f.push(ready({ current: meta("a") }));
    expect(f.gone.count).toBe(before);
    f.push(ready({ current: null }));
    expect(f.gone.count).toBe(before + 1);
  });

  it("F-203 UX-20: a status sent while a project opens does not reset the canvas, so a late one can't wipe the opened project", async () => {
    const f = fixture(ready());
    await f.store.getState().start();
    const before = f.gone.count;
    f.push(
      ready({ current: null, opening: { project: meta("a"), progress: null } }),
    );
    expect(f.gone.count).toBe(before);
  });
});

describe("F-203 status ordering", () => {
  it("F-203 UX-20: a status older than the open's reply is ignored, so a stale push can't clear the canvas", async () => {
    const f = fixture(ready({ seq: 1 }));
    (f.workspace.openProject as ReturnType<typeof vi.fn>).mockImplementation(
      async () => ({ summary: { revision: 7 }, seq: 5 }),
    );
    await f.store.getState().start();
    const before = f.gone.count;
    await f.store.getState().open("a");
    // pushed by createProject's refresh when nothing was open, delivered after the open's reply
    f.push(ready({ seq: 3, current: null, opening: null }));
    expect(f.gone.count).toBe(before);
    expect(f.store.getState().status.seq).toBe(1);
    f.push(ready({ seq: 5, current: meta("a") }));
    expect(f.store.getState().status.current?.id).toBe("a");
    f.push(ready({ seq: 4, current: null }));
    expect(f.store.getState().status.current?.id).toBe("a");
    f.push(ready({ seq: 6, current: null }));
    expect(f.store.getState().status.current).toBeNull();
  });
});

describe("F-202 project store", () => {
  it("F-202 QA-03 ADR-0029: start requests the palette before watching the workspace, and opens no project (ADR 0112)", async () => {
    const f = fixture(ready({ projects: [meta("recent"), meta("older")] }));
    await f.store.getState().start();
    expect(f.calls).toEqual(["palette:26.10", "templates:26.10", "watch"]);
  });

  it("F-202 QA-03 ADR-0029: start does not wait for the palette before watching", async () => {
    const f = fixture(ready());
    const deps = f as unknown as { calls: string[] };
    // a palette that never settles must not hold the workspace back
    const never = createProjectStore({
      workspace: () => f.workspace,
      github: () => f.github as unknown as GithubClient,
      palette: () => new Promise(() => undefined),
      templates: () => new Promise(() => undefined),
      storage: () => undefined,
      languageVersion: "26.10",
      canvas: { show: async () => undefined, projectGone: () => undefined },
    });
    await never.getState().start();
    expect(f.workspace.watch).toHaveBeenCalledTimes(1);
    expect(deps.calls).toContain("watch");
  });

  it("F-203 UX-60: start prefetches the template list, and a failed prefetch does not stop it", async () => {
    const f = fixture(ready({ projects: [meta("a")] }));
    const failing = createProjectStore({
      workspace: () => f.workspace,
      github: () => f.github as unknown as GithubClient,
      palette: async () => undefined,
      templates: async () => {
        throw new Error("worker failed");
      },
      storage: () => undefined,
      languageVersion: "26.10",
      canvas: { show: async () => undefined, projectGone: () => undefined },
    });
    await failing.getState().start();
    expect(f.workspace.watch).toHaveBeenCalledTimes(1);
    expect(failing.getState().started).toBe(true);
    expect(failing.getState().status.storage).toBe("ready");
  });

  it("F-202 IO-01: start opens nothing when a project is already open or none exist", async () => {
    const a = fixture(ready());
    await a.store.getState().start();
    expect(a.calls).toEqual(["palette:26.10", "templates:26.10", "watch"]);
    const b = fixture(ready({ projects: [meta("a")], current: meta("a") }));
    await b.store.getState().start();
    expect(b.calls).toEqual(["palette:26.10", "templates:26.10", "watch"]);
  });

  it("F-202 IO-01: the store mirrors pushed workspace status", async () => {
    const f = fixture(ready());
    await f.store.getState().start();
    expect(f.store.getState().status.storage).toBe("ready");
    f.push(ready({ projects: [meta("a")], current: meta("a") }));
    expect(f.store.getState().status.current?.id).toBe("a");
  });

  it("F-203 UX-60: create sends the template and Publish docs, then opens the new project", async () => {
    const f = fixture(ready());
    await f.store.getState().start();
    await f.store
      .getState()
      .create(request("RNA", { template: "hello-world", publishDocs: false }));
    expect(f.workspace.createProject).toHaveBeenCalledWith({
      name: "RNA",
      languageVersion: "26.10",
      files: [],
      template: "hello-world",
      publishDocs: false,
      metroMap: false,
    });
    expect(f.calls.slice(-2)).toEqual(["createProject", "openProject:new"]);
  });

  it("F-203 UX-60: the dialog state lives in the store: showDialog opens it on a route and closeDialog clears it", () => {
    const f = fixture(ready());
    const { showDialog, closeDialog } = f.store.getState();
    expect(f.store.getState().dialog).toBeNull();
    showDialog({ kind: "new", route: "template" });
    expect(f.store.getState().dialog).toEqual({
      kind: "new",
      route: "template",
    });
    showDialog({ kind: "rename" });
    expect(f.store.getState().dialog).toEqual({ kind: "rename" });
    closeDialog();
    expect(f.store.getState().dialog).toBeNull();
  });

  it("F-319 UX-60: started turns true once start has loaded the stored projects, and no project is opened (ADR 0112)", async () => {
    const f = fixture(ready({ projects: [meta("p")] }));
    expect(f.store.getState().started).toBe(false);
    const starting = f.store.getState().start();
    expect(f.store.getState().started).toBe(false);
    await starting;
    expect(f.calls).not.toContain("openProject:p");
    expect(f.store.getState().started).toBe(true);
    expect(f.store.getState().status.current).toBeNull();
    expect(f.shown).toEqual([]);
    const none = fixture(ready());
    await none.store.getState().start();
    expect(none.store.getState().started).toBe(true);
  });

  it("F-319 UX-01 UX-60: the New project dialog remembers its last route for the header and the switcher", () => {
    const f = fixture(ready());
    const { showDialog, setNewRoute } = f.store.getState();
    expect(f.store.getState().newRoute).toBe("blank");
    showDialog({ kind: "new", route: "import" });
    expect(f.store.getState().newRoute).toBe("import");
    setNewRoute("template");
    expect(f.store.getState().newRoute).toBe("template");
    showDialog({ kind: "rename" });
    expect(f.store.getState().newRoute).toBe("template");
  });

  it("F-202 IO-03: create requests persistence and checks the quota; each saved push and each delete checks it again", async () => {
    const persist = vi.fn(async () => true);
    let fraction = 0.5;
    const estimate = vi.fn(async () => ({ usage: fraction * 100, quota: 100 }));
    const f = fixture(
      ready({ current: meta("a"), projects: [meta("a")] }),
      () =>
        ({
          persisted: async () => false,
          persist,
          estimate,
        }) as unknown as StorageManager,
    );
    await f.store.getState().start();
    await settle();
    expect(estimate).toHaveBeenCalledTimes(1); // at start
    expect(persist).not.toHaveBeenCalled();
    await f.store.getState().create(request("P"));
    await settle();
    expect(persist).toHaveBeenCalledTimes(1);
    expect(estimate).toHaveBeenCalledTimes(2);
    expect(f.store.getState().persisted).toBe(true);
    // a saving push, then saved: the quota is checked again, persistence is not requested twice
    fraction = 0.85;
    f.push(ready({ save: { status: "saving", error: null } }));
    f.push(ready({ save: { status: "saved", error: null } }));
    await settle();
    expect(estimate).toHaveBeenCalledTimes(3);
    expect(persist).toHaveBeenCalledTimes(1);
    expect(f.store.getState().storageWarning?.fraction).toBe(0.85);
    fraction = 0.1;
    await f.store.getState().remove("a");
    await settle();
    expect(estimate).toHaveBeenCalledTimes(4);
    expect(f.store.getState().storageWarning).toBeNull();
  });

  it("F-714 step 3 IO-03: storageUsage is kept below the warning fraction; storageWarning only from 80%", async () => {
    let usage = 20;
    const estimate = vi.fn(async () => ({ usage, quota: 100 }));
    const f = fixture(
      ready(),
      () => ({ estimate }) as unknown as StorageManager,
    );
    await f.store.getState().start();
    await settle();
    expect(f.store.getState().storageUsage).toEqual({
      usage: 20,
      quota: 100,
      fraction: 0.2,
    });
    expect(f.store.getState().storageWarning).toBeNull();
    usage = 85;
    await f.store.getState().checkStorage();
    expect(f.store.getState().storageUsage?.fraction).toBe(0.85);
    expect(f.store.getState().storageWarning?.fraction).toBe(0.85);
    const bare = fixture(ready());
    await bare.store.getState().checkStorage();
    expect(bare.store.getState().storageUsage).toBeNull();
  });

  it("F-714 step 2 UX-60: closeProject flushes edits, closes the workspace, leaves current null and reloads file counts", async () => {
    const order: string[] = [];
    const f = fixture(
      ready({ projects: [meta("a")], current: meta("a") }),
      undefined,
      undefined,
      {
        flushEdits: async () => {
          order.push("flush");
        },
      },
    );
    await f.store.getState().start();
    expect(f.store.getState().fileCounts).toBeNull();
    (f.workspace.close as ReturnType<typeof vi.fn>).mockImplementation(
      async () => {
        order.push("close");
        f.push(ready({ projects: [meta("a")], current: null, seq: 5 }));
      },
    );
    await f.store.getState().closeProject();
    expect(order).toEqual(["flush", "close"]);
    expect(f.gone.count).toBe(1);
    expect(f.store.getState().status.current).toBeNull();
    expect(f.store.getState().fileCounts).toEqual({ a: 3 });
  });

  it("F-202 IO-03 ADR-0044: refused or unsupported persist() and estimate() leave no warning, no error and a false persisted flag", async () => {
    const refusing = {
      persisted: async () => false,
      persist: () => Promise.reject(new Error("NotAllowedError")),
      estimate: () => Promise.reject(new Error("SecurityError")),
    } as unknown as StorageManager;
    const f = fixture(ready(), () => refusing);
    await f.store.getState().start();
    await f.store.getState().create(request("P"));
    await settle();
    expect(f.store.getState().storageWarning).toBeNull();
    expect(f.store.getState().persisted).toBe(false);
    // no storage manager at all, and a getter that throws
    const bare = fixture(ready(), () => undefined);
    await bare.store.getState().create(request("P"));
    await settle();
    expect(bare.store.getState().storageWarning).toBeNull();
    expect(bare.store.getState().persisted).toBeNull();
    const throwing = fixture(ready(), () => {
      throw new Error("SecurityError");
    });
    await throwing.store.getState().create(request("P"));
    await settle();
    expect(throwing.store.getState().storageWarning).toBeNull();
  });

  it("F-202 ADR-0002: a workspace that can't be reached is reported as unavailable storage, not thrown", async () => {
    const f = fixture(ready());
    (f.workspace.watch as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error("The engine worker failed (error): no detail"),
    );
    await expect(f.store.getState().start()).resolves.toBeUndefined();
    expect(f.store.getState().status).toMatchObject({
      storage: "unavailable",
      storageError: "The engine worker failed (error): no detail",
    });
  });
});

const SHA = "955c892d80927cee633765e6e390f9cc6b7235c9";
const run = () => ({
  name: "fetchngs",
  languageVersion: "26.10",
  review: {
    input: { repo: { owner: "nf-core", name: "fetchngs" }, ref: "1.13.0" },
    listing: {
      repo: { owner: "nf-core", name: "fetchngs" },
      ref: "1.13.0",
      sha: SHA,
      entries: [],
    },
    candidates: [],
  } as Review,
  plan: {
    files: [
      { path: "main.nf", size: 1 },
      { path: "notes.txt", size: 1 },
    ],
    summary: {
      source: "",
      stripped: null,
      files: 2,
      bytes: 2,
      skipped: [
        { reason: "binary-too-large", count: 1, bytes: 5, paths: ["a.png"] },
      ],
      ignore: "",
      ignoreProblems: [],
    },
    breaches: [],
    hasNextflow: true,
  } as ImportPlan,
});
const options = () => ({
  signal: new AbortController().signal,
  onProgress: vi.fn(),
});

describe("F-401 project store GitHub import", () => {
  it("F-401 UX-61 IO-13: importGithub downloads, imports with the source, opens the project, then sets the report", async () => {
    const f = fixture(ready());
    await f.store.getState().importGithub(run(), options());
    expect(f.calls.filter((c) => c !== "watch")).toEqual([
      "importProject",
      "openProject:imp",
      "report",
    ]);
    expect(f.workspace.importProject).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "fetchngs",
        source: {
          kind: "github",
          repo: "nf-core/fetchngs",
          ref: "1.13.0",
          sha: SHA,
        },
      }),
    );
    const report = f.store.getState().importReport;
    expect(report).toMatchObject({
      projectName: "fetchngs",
      imported: 2,
      source: { sha: SHA },
    });
    // the worker keeps every downloaded file (ADR 0089), so the report lists only what the plan skipped
    expect(report?.skipped).toEqual([
      { reason: "binary-too-large", count: 1, bytes: 5, paths: ["a.png"] },
    ]);
    f.store.getState().closeImportReport();
    expect(f.store.getState().importReport).toBeNull();
  });

  it("F-401 F-703 UX-04: read-only importGithub is refused before any download or import", async () => {
    const f = fixture(ready(), undefined, () => true);
    await expect(
      f.store.getState().importGithub(run(), options()),
    ).rejects.toThrow("Editing needs a larger screen or a wider window.");
    expect(f.github.download).not.toHaveBeenCalled();
    expect(f.workspace.importProject).not.toHaveBeenCalled();
    expect(f.store.getState().importReport).toBeNull();
  });

  it("F-401 UX-61: a report that fails leaves the import standing", async () => {
    const f = fixture(ready());
    (f.workspace.report as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      code: "no-project",
      message: "No project is open.",
    });
    await f.store.getState().importGithub(run(), options());
    expect(f.store.getState().importReport?.project).toEqual({
      error: "No project is open.",
    });
  });

  it("F-401 UX-61 IO-13: a failed download imports nothing and sets no report", async () => {
    const f = fixture(ready());
    f.github.download.mockRejectedValue(new Error("down"));
    await expect(
      f.store.getState().importGithub(run(), options()),
    ).rejects.toThrow("down");
    expect(f.workspace.importProject).not.toHaveBeenCalled();
    expect(f.store.getState().importReport).toBeNull();
  });
});

describe("F-703 read-only project store", () => {
  it("F-703 UX-04: read-only create, rename and delete are refused without calling the workspace; open still opens a stored project", async () => {
    const f = fixture(ready({ projects: [meta("p")] }), undefined, () => true);
    const message = "Editing needs a larger screen or a wider window.";
    await expect(f.store.getState().create(request("X"))).rejects.toThrow(
      message,
    );
    await expect(f.store.getState().rename("p", "Y")).rejects.toThrow(message);
    await expect(f.store.getState().remove("p")).rejects.toThrow(message);
    expect(f.workspace.createProject).not.toHaveBeenCalled();
    expect(f.workspace.renameProject).not.toHaveBeenCalled();
    expect(f.workspace.deleteProject).not.toHaveBeenCalled();
    await f.store.getState().open("p");
    expect(f.workspace.openProject).toHaveBeenCalledWith("p");
  });
});

describe("F-404 project store export", () => {
  const zip = {
    ok: true,
    fileName: "P.zip",
    bytes: new Uint8Array([1]),
    files: 1,
    revision: 3,
  };
  it("F-404 UX-62: exportProject flushes code edits before asking the workspace, then downloads the file name and bytes it returns", async () => {
    const order: string[] = [];
    const f = fixture(ready(), undefined, undefined, {
      flushEdits: async () => {
        order.push("flush");
      },
      download: (bytes, name) => order.push(`download:${name}:${bytes.length}`),
    });
    (f.workspace as unknown as Record<string, unknown>).exportProject = vi.fn(
      async (o: { layout: boolean }) => {
        order.push(`export:${o.layout}`);
        return zip;
      },
    );
    await f.store.getState().exportProject(false);
    expect(order).toEqual(["flush", "export:false", "download:P.zip:1"]);
  });

  it("F-606 FI-43: addDocsPublishing flushes code edits, then applies one addDocsPublishing command at the session; a refusal throws its message", async () => {
    const order: string[] = [];
    const f = fixture(ready(), undefined, undefined, {
      flushEdits: async () => {
        order.push("flush");
      },
    });
    const apply = vi.fn(
      async (
        command: { kind: string },
        session: number,
      ): Promise<{ ok: boolean; message?: string }> => {
        order.push(`apply:${command.kind}:${session}`);
        return { ok: true };
      },
    );
    canvasStore.setState({
      summary: { revision: 1 } as never,
      session: 4,
      apply: apply as never,
    });
    await f.store.getState().addDocsPublishing();
    expect(order).toEqual(["flush", "apply:addDocsPublishing:4"]);
    apply.mockResolvedValueOnce({ ok: false, message: "Nothing to add." });
    await expect(f.store.getState().addDocsPublishing()).rejects.toThrow(
      "Nothing to add.",
    );
    canvasStore.setState({ summary: null });
    await expect(f.store.getState().addDocsPublishing()).rejects.toThrow(
      "No project is open.",
    );
  });

  it("F-607 FI-50 FI-52: addMetroMap and regenerateMetroMap flush edits, apply one command at the session and throw a refusal's message", async () => {
    const order: string[] = [];
    const f = fixture(ready(), undefined, undefined, {
      flushEdits: async () => {
        order.push("flush");
      },
    });
    const apply = vi.fn(
      async (
        command: { kind: string },
        session: number,
      ): Promise<{ ok: boolean; message?: string }> => {
        order.push(`apply:${command.kind}:${session}`);
        return { ok: true };
      },
    );
    canvasStore.setState({
      summary: { revision: 1 } as never,
      session: 2,
      apply: apply as never,
    });
    await f.store.getState().addMetroMap();
    await f.store.getState().regenerateMetroMap();
    expect(order).toEqual([
      "flush",
      "apply:addMetroMap:2",
      "flush",
      "apply:regenerateMetroMap:2",
    ]);
    await f.store
      .getState()
      .regenerateMetroMap({ replaceSvg: true, replacing: true });
    expect(apply.mock.calls.at(-1)).toEqual([
      { kind: "regenerateMetroMap", replaceSvg: true },
      2,
      { label: "Replace metro map" },
    ]);
    apply.mockResolvedValueOnce({ ok: false, message: "Already there." });
    await expect(f.store.getState().addMetroMap()).rejects.toThrow(
      "Already there.",
    );
    canvasStore.setState({ summary: null });
    await expect(f.store.getState().regenerateMetroMap()).rejects.toThrow(
      "No project is open.",
    );
  });

  it("F-319 UX-05: a finished export raises a success toast; a save failure raises an error toast and a save does not", async () => {
    clearToasts();
    const f = fixture(ready(), undefined, undefined, {
      flushEdits: async () => undefined,
      download: () => undefined,
    });
    (f.workspace as unknown as Record<string, unknown>).exportProject = vi.fn(
      async () => zip,
    );
    await f.store.getState().exportProject(false);
    expect(toastStore.getState().toasts.map((t) => t.text)).toEqual([
      "Exported P.zip.",
    ]);
    clearToasts();
    await f.store.getState().start();
    f.push(ready({ save: { status: "saving", error: null } }));
    f.push(ready({ save: { status: "saved", error: null } }));
    expect(toastStore.getState().toasts).toEqual([]);
    f.push(ready({ save: { status: "failed", error: "Disk full." } }));
    const [t] = toastStore.getState().toasts;
    expect(t?.tone).toBe("error");
    expect(t?.text).toBe("Couldn't save the project: Disk full.");
    clearToasts();
  });

  it("F-404: a refused export throws its message and downloads nothing", async () => {
    const download = vi.fn();
    const f = fixture(ready(), undefined, undefined, {
      flushEdits: async () => undefined,
      download,
    });
    (f.workspace as unknown as Record<string, unknown>).exportProject = vi.fn(
      async () => ({
        ok: false,
        code: "invalid",
        message: "Nothing to export.",
      }),
    );
    await expect(f.store.getState().exportProject(true)).rejects.toThrow(
      "Nothing to export.",
    );
    expect(download).not.toHaveBeenCalled();
  });

  it("F-404 UX-62: the Export dialog kind is held in the store with the opener's focus target", () => {
    const f = fixture(ready());
    f.store.getState().showDialog({ kind: "export" });
    expect(f.store.getState().dialog).toEqual({ kind: "export" });
  });
});

describe("F-406 project store export all", () => {
  it("F-406: exportAll downloads the backup name", async () => {
    const order: string[] = [];
    const f = fixture(ready(), undefined, undefined, {
      flushEdits: async () => {
        order.push("flush");
      },
      download: (bytes, name) => order.push(`download:${name}:${bytes.length}`),
    });
    (f.workspace as unknown as Record<string, unknown>).exportAll = vi.fn(
      async () => {
        order.push("exportAll");
        return {
          ok: true,
          fileName: "nf-builder-backup-2026-11-28.zip",
          bytes: new Uint8Array([1, 2]),
          projects: 2,
          files: 5,
        };
      },
    );
    clearToasts();
    await f.store.getState().exportAll();
    expect(order).toEqual([
      "flush",
      "exportAll",
      "download:nf-builder-backup-2026-11-28.zip:2",
    ]);
    expect(toastStore.getState().toasts.map((t) => t.text)).toEqual([
      "Exported nf-builder-backup-2026-11-28.zip.",
    ]);
    clearToasts();
  });

  it("F-406: a refused Export all throws its message and downloads nothing", async () => {
    const download = vi.fn();
    const f = fixture(ready(), undefined, undefined, {
      flushEdits: async () => undefined,
      download,
    });
    (f.workspace as unknown as Record<string, unknown>).exportAll = vi.fn(
      async () => ({
        ok: false,
        code: "invalid",
        message: "No projects to export.",
      }),
    );
    await expect(f.store.getState().exportAll()).rejects.toThrow(
      "No projects to export.",
    );
    expect(download).not.toHaveBeenCalled();
  });

  it("F-406: the Export all dialog kind is held in the store", () => {
    const f = fixture(ready());
    f.store.getState().showDialog({ kind: "export-all" });
    expect(f.store.getState().dialog).toEqual({ kind: "export-all" });
  });
});

describe("F-406 project store restore", () => {
  const restored = (ids: string[]) => ({
    projects: ids.map((id, i) => meta(id, { openedAt: i + 1 })),
    skipped: [],
    files: [],
    unlisted: [],
    droppedSources: [],
  });
  it("F-406 ADR-0056: restoreBackup is refused in read-only", async () => {
    const f = fixture(ready(), undefined, () => true);
    (f.workspace as unknown as Record<string, unknown>).restoreBackup = vi.fn();
    await expect(f.store.getState().restoreBackup("s")).rejects.toThrow();
    expect(
      (f.workspace as unknown as { restoreBackup: unknown }).restoreBackup,
    ).not.toHaveBeenCalled();
  });

  it("F-406: after restore with nothing open, the most recently opened restored project opens", async () => {
    clearToasts();
    const f = fixture(ready());
    await f.store.getState().start();
    (f.workspace as unknown as Record<string, unknown>).restoreBackup = vi.fn(
      async () => restored(["a", "b", "c"]),
    );
    await f.store.getState().restoreBackup("s");
    expect(f.workspace.openProject).toHaveBeenCalledWith("c");
    expect(f.store.getState().backupReport?.projects).toHaveLength(3);
    f.store.getState().closeBackupReport();
    expect(f.store.getState().backupReport).toBeNull();
    clearToasts();
  });

  it("F-406: with a project already open, restore leaves it open", async () => {
    const f = fixture(ready({ current: meta("open") }));
    await f.store.getState().start();
    (f.workspace as unknown as Record<string, unknown>).restoreBackup = vi.fn(
      async () => restored(["a"]),
    );
    await f.store.getState().restoreBackup("s");
    expect(f.workspace.openProject).not.toHaveBeenCalled();
  });
});

describe("F-413 project store create with a repository", () => {
  const created = {
    owner: "octo",
    name: "pipe",
    fullName: "octo/pipe",
    defaultBranch: "main",
    private: true,
  };
  const HEAD = "c".repeat(40);
  const readme = {
    path: "README.md",
    mode: "100644",
    type: "blob",
    sha: "d".repeat(40),
    size: 3,
  };
  const dir = {
    path: "docs",
    mode: "040000",
    type: "tree",
    sha: "e".repeat(40),
    size: null,
  };
  const reading = (f: ReturnType<typeof fixture>) =>
    Object.assign(f.github, {
      branchHead: vi.fn(async () => HEAD),
      commitTree: vi.fn(async () => "t".repeat(40)),
      listTree: vi.fn(async () => [readme, dir]),
    });

  it("F-413 step 1 IO-13: create with a created repository reads the head (retrying a 404), lists the tree, then creates the project with the link and opens it", async () => {
    const sleep = vi.fn(async () => undefined);
    const f = fixture(ready(), undefined, undefined, { sleep });
    const g = reading(f);
    g.branchHead
      .mockRejectedValueOnce(new GithubError("not-found", "gone"))
      .mockResolvedValue(HEAD);
    const id = await f.store
      .getState()
      .create({ ...request("Pipe"), github: created });
    // the caller needs the id: the status pushed by the worker may not have arrived yet (F-413 e2e)
    expect(id).toBe("new");
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(f.workspace.createProject).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Pipe",
        template: "blank",
        github: {
          source: { kind: "github", repo: "octo/pipe", ref: null, sha: HEAD },
          baseline: [
            { path: "README.md", sha: "d".repeat(40), mode: "100644" },
          ],
        },
      }),
    );
    expect(f.calls).toContain("openProject:new");
  });

  it("F-413 UX-60: closing the dialog during the repository read (the signal aborts) stores no project, opens nothing and resolves null, whether the read finishes or fails", async () => {
    const controller = new AbortController();
    const f = fixture(ready(), undefined, undefined, {
      sleep: async () => undefined,
    });
    reading(f).listTree.mockImplementation(async () => {
      controller.abort();
      return [readme];
    });
    expect(
      await f.store
        .getState()
        .create({ ...request("Pipe"), github: created }, controller.signal),
    ).toBeNull();
    expect(f.workspace.createProject).not.toHaveBeenCalled();
    expect(f.calls).not.toContain("openProject:new");

    const second = new AbortController();
    const g = fixture(ready(), undefined, undefined, {
      sleep: async () => undefined,
    });
    reading(g).branchHead.mockImplementation(async () => {
      second.abort();
      throw new GithubError("aborted", "Cancelled.");
    });
    expect(
      await g.store
        .getState()
        .create({ ...request("Pipe"), github: created }, second.signal),
    ).toBeNull();
    expect(g.workspace.createProject).not.toHaveBeenCalled();
  });

  it('F-413 IO-22: when reading the new repository fails, create rejects with "Created <slug> on GitHub, but couldn\'t read it yet…" and creates no project', async () => {
    const f = fixture(ready(), undefined, undefined, {
      sleep: async () => undefined,
    });
    reading(f).branchHead.mockRejectedValue(new GithubError("network", "down"));
    await expect(
      f.store.getState().create({ ...request("Pipe"), github: created }),
    ).rejects.toThrow(
      "Created octo/pipe on GitHub, but couldn't read it yet. Press Create project to try again.",
    );
    expect(f.workspace.createProject).not.toHaveBeenCalled();
  });
});
