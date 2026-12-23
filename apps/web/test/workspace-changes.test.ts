import "fake-indexeddb/auto";
import {
  createEngineService,
  type EngineRefusal,
  installedPackVersions,
} from "@nf-builder/engine";
import { gitBlobSha } from "@nf-builder/sources";
import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { openProjectDb, type ProjectDb } from "../src/workspace/project-db";
import type {
  BaselineEntry,
  ImportProject,
  NewProjectLink,
  ProjectChanges,
  WorkspaceStatus,
} from "../src/workspace/types";
import { createWorkspace } from "../src/workspace/workspace";

const version = installedPackVersions()[0] as string;
const SHA = "a".repeat(40);
const source = { kind: "github", repo: "o/n", ref: "main", sha: SHA } as const;
const enc = (t: string) => new TextEncoder().encode(t);
const buf = (b: Uint8Array) => b.slice().buffer as ArrayBuffer;
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 255, 1, 2]);
const CRLF = new Uint8Array([0xef, 0xbb, 0xbf, 0x61, 0x0d, 0x0a, 0x62]);
const NOT_UTF8 = new Uint8Array([0x61, 0xe9]);

const FILES: { path: string; data: Uint8Array }[] = [
  { path: "main.nf", data: enc("workflow {\n}\n") },
  { path: "crlf.txt", data: CRLF },
  { path: "data/s1.txt", data: enc("s1\n") },
  { path: "logo.png", data: PNG },
  { path: "notes.txt", data: NOT_UTF8 },
  { path: "bin/run.sh", data: enc("#!/bin/sh\n") },
];

async function importInput(
  over: Partial<ImportProject> = {},
): Promise<ImportProject> {
  const baseline: BaselineEntry[] = [];
  for (const f of FILES)
    baseline.push({
      path: f.path,
      sha: await gitBlobSha(f.data),
      mode: f.path.startsWith("bin/") ? "100755" : "100644",
    });
  return {
    name: "Imported",
    languageVersion: version,
    source,
    files: FILES.map((f) => ({ path: f.path, bytes: buf(f.data) })),
    baseline,
    ...over,
  };
}

function setup(factory = new IDBFactory()) {
  let ids = 0;
  let time = Date.parse("2026-11-28T10:00:00Z");
  let hashed = 0;
  let db: ProjectDb | undefined;
  const workspace = createWorkspace({
    engine: createEngineService(),
    openDb: async () => {
      db = await openProjectDb(factory);
      return db;
    },
    now: () => (time += 10),
    newId: () => `id${++ids}`,
    hash: (bytes) => {
      hashed += 1;
      return gitBlobSha(bytes);
    },
  });
  return {
    workspace,
    factory,
    watching: workspace.watch(() => undefined),
    hashes: () => hashed,
    db: () => db as ProjectDb,
  };
}
type Setup = ReturnType<typeof setup>;

const ok = <T>(r: T | EngineRefusal): T => {
  if ((r as { ok?: boolean }).ok === false)
    throw new Error(`refused: ${JSON.stringify(r)}`);
  return r as T;
};
const imported = async (s: Setup, over: Partial<ImportProject> = {}) => {
  await s.watching;
  return (await s.workspace.importProject(await importInput(over))).meta;
};
const okChanges = (r: ProjectChanges) => {
  if (r.kind !== "ok") throw new Error(r.kind);
  return r;
};
const revision = async (s: Setup) =>
  ((await s.workspace.diagnostics()) as { revision: number }).revision;
const names = (r: ProjectChanges) => {
  const { changes } = okChanges(r);
  return {
    added: changes.added,
    modified: changes.modified,
    deleted: changes.deleted,
  };
};

describe("F-408 workspace changes", () => {
  it("F-408 step 1 IO-16 IO-13: importProject stores the baseline from the input; changes(id) is ok with no added, modified or deleted files, including a BOM+CRLF text and a binary file", async () => {
    const s = setup();
    const meta = await imported(s);
    expect(await s.db().readBaseline(meta.id)).toHaveLength(FILES.length);
    // closed project, read from storage
    expect(names(await s.workspace.changes(meta.id))).toEqual({
      added: [],
      modified: [],
      deleted: [],
    });
    // open project, read from the engine
    await s.workspace.openProject(meta.id);
    const open = okChanges(await s.workspace.changes(meta.id));
    expect(open.count).toBe(0);
    expect(open.changes.managed).toEqual([]);
    expect(await s.workspace.changes("nope").catch(() => "gone")).toBe("gone");
  });

  it("F-408 step 2 IO-16: after editing one file, adding one and deleting one through the workspace, changes lists exactly those three, before and after autosave", async () => {
    const s = setup();
    const meta = await imported(s);
    const opened = await s.workspace.openProject(meta.id);
    ok(
      await s.workspace.apply(
        {
          kind: "replaceFileText",
          path: "main.nf",
          text: "workflow {\n  x\n}\n",
        },
        opened.summary.revision,
      ),
    );
    ok(await s.workspace.writeFiles([{ path: "new.nf", text: "n\n" }]));
    ok(
      await s.workspace.apply(
        { kind: "deleteFile", path: "data/s1.txt" },
        await revision(s),
      ),
    );
    const expected = {
      added: ["new.nf"],
      modified: ["main.nf"],
      deleted: ["data/s1.txt"],
    };
    expect(names(await s.workspace.changes(meta.id))).toEqual(expected);
    await s.workspace.flush();
    expect(names(await s.workspace.changes(meta.id))).toEqual(expected);
    // and the stored copy agrees once closed
    await s.workspace.close();
    expect(names(await s.workspace.changes(meta.id))).toEqual(expected);
  });

  it("F-411 IO-17: changes carry the baseline SHA of each modified and deleted path", async () => {
    const s = setup();
    const meta = await imported(s);
    await s.workspace.openProject(meta.id);
    ok(await s.workspace.writeFiles([{ path: "main.nf", text: "edited\n" }]));
    ok(await s.workspace.writeFiles([{ path: "data/s1.txt", text: null }]));
    ok(await s.workspace.writeFiles([{ path: "new.nf", text: "n\n" }]));
    const r = okChanges(await s.workspace.changes(meta.id));
    const sha = async (path: string) =>
      gitBlobSha(
        (FILES.find((f) => f.path === path) as { data: Uint8Array }).data,
      );
    expect(r.baselineShas).toEqual({
      "main.nf": await sha("main.nf"),
      "data/s1.txt": await sha("data/s1.txt"),
    });
  });

  it("F-408 IO-16: the layout sidecar is listed as managed and not counted", async () => {
    const s = setup();
    const meta = await imported(s);
    await s.workspace.openProject(meta.id);
    ok(
      await s.workspace.writeFiles([
        { path: ".nf-builder/layout.json", text: "{}" },
      ]),
    );
    const r = okChanges(await s.workspace.changes(meta.id));
    expect(r.count).toBe(0);
    expect(r.changes.managed).toEqual([
      { path: ".nf-builder/layout.json", change: "added" },
    ]);
  });

  it("F-408 IO-16: with the project open, changes reads the engine and rehashes only paths changed since the last call", async () => {
    const s = setup();
    const meta = await imported(s);
    await s.workspace.openProject(meta.id);
    await s.workspace.changes(meta.id);
    const first = s.hashes();
    expect(first).toBeGreaterThanOrEqual(FILES.length);
    await s.workspace.changes(meta.id);
    expect(s.hashes()).toBe(first);
    ok(await s.workspace.writeFiles([{ path: "main.nf", text: "changed\n" }]));
    await s.workspace.changes(meta.id);
    expect(s.hashes()).toBe(first + 1);
  });

  it("F-408 IO-16: a closed project's SHAs are reused until its updatedAt changes", async () => {
    const s = setup();
    const meta = await imported(s);
    await s.workspace.changes(meta.id);
    const first = s.hashes();
    expect(first).toBe(FILES.length);
    await s.workspace.changes(meta.id);
    await s.workspace.changeCounts();
    expect(s.hashes()).toBe(first);
    await s
      .db()
      .saveFiles(
        [{ projectId: meta.id, path: "main.nf", text: "edited\n" }],
        Date.parse("2026-12-01T00:00:00Z"),
      );
    expect(names(await s.workspace.changes(meta.id)).modified).toEqual([
      "main.nf",
    ]);
    expect(s.hashes()).toBe(first + FILES.length);
  });

  it("F-408 ADR-0114: a GitHub project without a baseline gives no-baseline; adoptBaseline restricts entries to local paths, then changes lists local files missing from the tree as added and never lists deletions", async () => {
    const s = setup();
    await s.watching;
    const meta = await s.workspace.createProject({
      name: "Legacy",
      languageVersion: version,
      files: [
        { path: "main.nf", text: "a\n" },
        { path: "local.nf", text: "l\n" },
      ],
    });
    // a legacy record: a GitHub source and no baseline
    await s.db().deleteProject(meta.id);
    await s.db().createProject({ ...meta, source }, [
      { path: "main.nf", text: "a\n" },
      { path: "local.nf", text: "l\n" },
    ]);
    const reload = setup(s.factory);
    await reload.watching;
    expect((await reload.workspace.changes(meta.id)).kind).toBe("no-baseline");
    expect((await reload.workspace.changeCounts())[meta.id]).toBeNull();
    const entry = async (path: string, text: string) => ({
      path,
      sha: await gitBlobSha(enc(text)),
      mode: "100644" as const,
    });
    const tree = [
      await entry("main.nf", "a\n"),
      await entry("remote-only.nf", "r\n"),
    ];
    const adopted = await reload.workspace.adoptBaseline(meta.id, SHA, tree);
    expect(names(adopted)).toEqual({
      added: ["local.nf"],
      modified: [],
      deleted: [],
    });
    expect(
      (await reload.db().readBaseline(meta.id)).map((e) => e.path),
    ).toEqual(["main.nf"]);
    // a second adoption, or one for another commit, changes nothing
    await reload.workspace.adoptBaseline(meta.id, SHA, [
      await entry("local.nf", "l\n"),
    ]);
    expect(await reload.db().readBaseline(meta.id)).toHaveLength(1);
  });

  it("F-408 step 3 IO-04: exportAll then restoreBackup gives the restored project the same baseline and the same changes", async () => {
    const s = setup();
    const meta = await imported(s, {
      files: FILES.map((f) => ({ path: f.path, bytes: buf(f.data) })),
    });
    await s
      .db()
      .saveFiles(
        [{ projectId: meta.id, path: "main.nf", text: "edited\n" }],
        Date.parse("2026-12-01T00:00:00Z"),
      );
    const result = await s.workspace.exportAll();
    if (!result.ok) throw new Error(result.message);
    const staged = await s.workspace.stageZip(
      new Blob([result.bytes as BlobPart]),
      "b.zip",
    );
    if (!staged.ok) throw new Error(staged.message);
    const report = await s.workspace.restoreBackup(staged.id);
    const restored = report.projects[0];
    if (!restored) throw new Error("nothing restored");
    expect(restored.id).not.toBe(meta.id);
    const key = (e: BaselineEntry) => `${e.path}:${e.sha}:${e.mode}`;
    expect((await s.db().readBaseline(restored.id)).map(key).sort()).toEqual(
      (await s.db().readBaseline(meta.id)).map(key).sort(),
    );
    expect(names(await s.workspace.changes(restored.id))).toEqual(
      names(await s.workspace.changes(meta.id)),
    );
    expect(names(await s.workspace.changes(restored.id)).modified).toEqual([
      "main.nf",
    ]);
  });

  it("F-408 IO-13: importProject refuses a baseline entry whose path isn't imported, an invalid baseline or a duplicate, and stores nothing", async () => {
    const s = setup();
    await s.watching;
    const good = await importInput();
    const extra = {
      path: "missing.nf",
      sha: SHA,
      mode: "100644" as const,
    };
    const first = good.baseline[0] as BaselineEntry;
    for (const baseline of [
      [...good.baseline, extra],
      [...good.baseline, { ...first }],
      [{ ...first, sha: "nope" }],
    ])
      await expect(
        s.workspace.importProject({ ...good, baseline }),
      ).rejects.toThrow(/baseline/);
    expect(await s.db().listProjects()).toEqual([]);
    expect(await s.db().readAllProjects()).toEqual([]);
  });

  it("F-410 UX-63: changeCounts has an entry per GitHub project (null without a baseline) and none for others", async () => {
    const s = setup();
    const a = await imported(s);
    await s.workspace.createProject({
      name: "Plain",
      languageVersion: version,
      files: [{ path: "main.nf", text: "x" }],
    });
    await s.db().createProject(
      {
        id: "legacy",
        name: "Legacy",
        languageVersion: version,
        createdAt: 1,
        updatedAt: 1,
        openedAt: 1,
        source,
      },
      [{ path: "main.nf", text: "x" }],
    );
    const reload = setup(s.factory);
    await reload.watching;
    await reload.workspace.openProject(a.id);
    ok(await reload.workspace.writeFiles([{ path: "n.nf", text: "n" }]));
    expect(await reload.workspace.changeCounts()).toEqual({
      [a.id]: 1,
      legacy: null,
    });
  });

  it("F-409 IO-18: pushPlan flushes, returns texts, bytes, local SHAs and modes (baseline, or newFileMode for added files); it refuses when the save failed", async () => {
    const s = setup();
    const meta = await imported(s);
    await s.workspace.openProject(meta.id);
    ok(
      await s.workspace.writeFiles([
        { path: "main.nf", text: "edited\n" },
        { path: "bin/run.sh", text: "#!/bin/sh\necho\n" },
        { path: "bin/new.sh", text: "#!/bin/sh\n" },
        { path: "docs/usage.md", text: "usage\n" },
        { path: ".nf-builder/layout.json", text: "{}" },
      ]),
    );
    ok(
      await s.workspace.apply(
        { kind: "deleteFile", path: "data/s1.txt" },
        await revision(s),
      ),
    );
    const plan = ok(await s.workspace.pushPlan(meta.id));
    expect(plan.ok).toBe(true);
    expect(plan.source).toEqual(source);
    expect(plan.deleted).toEqual(["data/s1.txt"]);
    expect(plan.deletedFiles.map((d) => d.path)).toEqual(["data/s1.txt"]);
    const byPath = new Map(plan.files.map((f) => [f.path, f]));
    expect([...byPath.keys()].sort()).toEqual([
      ".nf-builder/layout.json",
      "bin/new.sh",
      "bin/run.sh",
      "docs/usage.md",
      "main.nf",
    ]);
    expect(byPath.get("main.nf")).toMatchObject({
      text: "edited\n",
      mode: "100644",
      sha: await gitBlobSha(enc("edited\n")),
    });
    expect(byPath.get("bin/run.sh")?.mode).toBe("100755");
    expect(byPath.get("bin/new.sh")?.mode).toBe("100755");
    expect(byPath.get("docs/usage.md")?.mode).toBe("100644");
    // the flush happened: storage already holds the edit
    expect(
      (await s.db().readProject(meta.id))?.files.find(
        (f) => f.path === "main.nf",
      ),
    ).toMatchObject({ text: "edited\n" });
    // a binary file that differs from its baseline is returned as bytes
    const base = await importInput();
    const bin = setup();
    await bin.watching;
    const bm = (
      await bin.workspace.importProject({
        ...base,
        baseline: base.baseline.map((e) =>
          e.path === "logo.png" ? { ...e, sha: "0".repeat(40) } : e,
        ),
      })
    ).meta;
    await bin.workspace.openProject(bm.id);
    const again = ok(await bin.workspace.pushPlan(bm.id));
    const logo = again.files.find((f) => f.path === "logo.png");
    expect(logo?.text).toBeUndefined();
    expect([...(logo?.bytes ?? [])]).toEqual([...PNG]);
    expect(logo?.sha).toBe(await gitBlobSha(PNG));

    // a failed save refuses
    const other = new IDBFactory();
    const t = setup(other);
    const m = await imported(t);
    await t.workspace.openProject(m.id);
    const side = await openProjectDb(other);
    await side.deleteProject(m.id);
    side.close();
    ok(await t.workspace.writeFiles([{ path: "main.nf", text: "x\n" }]));
    const refused = await t.workspace.pushPlan(m.id);
    expect(refused).toMatchObject({ ok: false, code: "invalid" });
  });

  it("F-409 IO-18: recordPush updates current and projects in the status; changes is empty afterwards for pushed files and still lists an edit made after pushPlan", async () => {
    const s = setup();
    const meta = await imported(s);
    await s.workspace.openProject(meta.id);
    ok(
      await s.workspace.writeFiles([
        { path: "main.nf", text: "edited\n" },
        { path: "docs/usage.md", text: "usage\n" },
      ]),
    );
    ok(
      await s.workspace.apply(
        { kind: "deleteFile", path: "data/s1.txt" },
        await revision(s),
      ),
    );
    const plan = ok(await s.workspace.pushPlan(meta.id));
    // an edit after the plan was made is not part of the push
    ok(
      await s.workspace.writeFiles([
        { path: "docs/usage.md", text: "later\n" },
      ]),
    );
    const NEW = "b".repeat(40);
    const stored = await s.workspace.recordPush(meta.id, {
      from: SHA,
      sha: NEW,
      ref: "nf-builder/2026-12-16-1",
      written: plan.files.map((f) => ({
        path: f.path,
        sha: f.sha,
        mode: f.mode,
      })),
      deleted: plan.deleted,
    });
    expect(stored.source).toMatchObject({
      sha: NEW,
      ref: "nf-builder/2026-12-16-1",
    });
    const status: WorkspaceStatus = await s.workspace.watch(() => undefined);
    expect(status.current).toMatchObject({ source: { sha: NEW } });
    expect(status.projects.find((p) => p.id === meta.id)?.source).toMatchObject(
      { sha: NEW },
    );
    expect(names(await s.workspace.changes(meta.id))).toEqual({
      added: [],
      modified: ["docs/usage.md"],
      deleted: [],
    });
  });
});

describe("F-413 workspace create with a repository link", () => {
  const linkBaseline = async (
    extra: BaselineEntry[] = [],
    readme = "# starting readme\n",
  ): Promise<BaselineEntry[]> => [
    {
      path: "README.md",
      sha: await gitBlobSha(enc(readme)),
      mode: "100644",
    },
    ...extra,
  ];
  const link = async (over: Partial<NewProjectLink> = {}) => ({
    source: { kind: "github", repo: "o/new", ref: null, sha: SHA } as const,
    baseline: await linkBaseline(),
    ...over,
  });

  it("F-413 IO-13 IO-16: createProject with a link stores source {github, repo, ref: null, sha} and keeps only the baseline entries for files the template created; changes lists the template's README.md as modified and the other files as added", async () => {
    const s = setup();
    await s.watching;
    const extra: BaselineEntry[] = [
      { path: "not-in-template.txt", sha: "b".repeat(40), mode: "100644" },
    ];
    const meta = await s.workspace.createProject({
      name: "Linked",
      languageVersion: version,
      files: [],
      template: "hello-world",
      github: await link({ baseline: await linkBaseline(extra) }),
    });
    expect(meta.source).toEqual({
      kind: "github",
      repo: "o/new",
      ref: null,
      sha: SHA,
    });
    expect((await s.db().readBaseline(meta.id)).map((e) => e.path)).toEqual([
      "README.md",
    ]);
    const { changes } = okChanges(await s.workspace.changes(meta.id));
    expect(changes.modified).toEqual(["README.md"]);
    expect(changes.added).toContain("main.nf");
    expect(changes.deleted).toEqual([]);
  });

  it("F-413 IO-13: createProject refuses a link with an import, with files, with an invalid SHA, or with no baseline entry in common, and stores nothing", async () => {
    const s = setup();
    await s.watching;
    const base = {
      name: "Linked",
      languageVersion: version,
      files: [] as { path: string; text: string }[],
      template: "hello-world",
    };
    const refused = async (
      input: Parameters<typeof s.workspace.createProject>[0],
    ) => {
      await expect(s.workspace.createProject(input)).rejects.toThrow();
    };
    await refused({
      ...base,
      template: undefined,
      import: { id: "x", ignore: "" },
      github: await link(),
    });
    await refused({
      ...base,
      template: undefined,
      files: [{ path: "a.nf", text: "" }],
      github: await link(),
    });
    await refused({
      ...base,
      github: await link({
        source: { kind: "github", repo: "o/new", ref: null, sha: "xyz" },
      }),
    });
    await refused({
      ...base,
      github: await link({
        source: { kind: "github", repo: "", ref: null, sha: SHA },
      }),
    });
    await refused({
      ...base,
      github: await link({
        baseline: [{ path: "other.txt", sha: "b".repeat(40), mode: "100644" }],
      }),
    });
    await refused({
      ...base,
      github: await link({
        baseline: [{ path: "README.md", sha: "nope", mode: "100644" }],
      }),
    });
    expect(await s.db().listProjects()).toEqual([]);
  });
});

describe("F-725 linking a project to a repository created for it", () => {
  const README = enc("# new\n");
  const starting = async (): Promise<NewProjectLink> => ({
    source: { kind: "github", repo: "o/new", ref: null, sha: SHA },
    baseline: [
      { path: "README.md", sha: await gitBlobSha(README), mode: "100644" },
    ],
  });
  const blank = async (s: Setup, readme?: string) => {
    await s.watching;
    return s.workspace.createProject({
      name: "Mine",
      languageVersion: version,
      files: [
        { path: "main.nf", text: "workflow {\n}\n" },
        ...(readme === undefined ? [] : [{ path: "README.md", text: readme }]),
      ],
    });
  };

  it("F-725 IO-16 IO-22: linking a project with its own README shows it modified and every other file added", async () => {
    const s = setup();
    const meta = await blank(s, "mine\n");
    const opened = await s.workspace.openProject(meta.id);
    ok(
      await s.workspace.apply(
        { kind: "replaceFileText", path: "main.nf", text: "// x\n" },
        opened.summary.revision,
      ),
    );
    let status: WorkspaceStatus | undefined;
    await s.workspace.watch((next) => {
      status = next;
    });
    const next = await s.workspace.linkProject(meta.id, await starting());
    expect(next.source).toEqual({
      kind: "github",
      repo: "o/new",
      ref: null,
      sha: SHA,
    });
    expect(next.source).not.toHaveProperty("pushed");
    expect(status?.current?.source).toEqual(next.source);
    expect(status?.projects[0]?.source).toEqual(next.source);
    const changes = names(await s.workspace.changes(meta.id));
    expect(changes.modified).toEqual(["README.md"]);
    expect(changes.added).toContain("main.nf");
    expect(changes.deleted).toEqual([]);
    // linking is no edit: the undo step made before it is still there
    expect(ok(await s.workspace.undo(await revision(s)))).toMatchObject({
      revision: expect.any(Number),
    });
  });

  it("F-725 IO-16: without a README, GitHub's shows as deleted and the project can be pushed", async () => {
    const s = setup();
    const meta = await blank(s);
    await s.workspace.openProject(meta.id);
    await s.workspace.linkProject(meta.id, await starting());
    const changes = names(await s.workspace.changes(meta.id));
    expect(changes.deleted).toEqual(["README.md"]);
    expect(await s.workspace.pushPlan(meta.id)).toMatchObject({
      ok: true,
      deleted: ["README.md"],
    });
  });

  it("F-725 IO-22: a project that isn't open links too; a GitHub import, a bad SHA and an empty baseline are refused; a zip import links", async () => {
    const s = setup();
    const link = await starting();
    const meta = await blank(s);
    const other = await imported(s);
    await expect(s.workspace.linkProject(other.id, link)).rejects.toThrow(
      "This project was linked to GitHub in another tab.",
    );
    await expect(
      s.workspace.linkProject(meta.id, {
        ...link,
        source: { ...link.source, sha: "xyz" },
      }),
    ).rejects.toThrow("The repository link's source is not valid.");
    await expect(
      s.workspace.linkProject(meta.id, { ...link, baseline: [] }),
    ).rejects.toThrow("The repository link's baseline is not valid.");
    expect(await s.db().readBaseline(meta.id)).toEqual([]);
    expect((await s.workspace.linkProject(meta.id, link)).source?.kind).toBe(
      "github",
    );
    await s.db().createProject(
      {
        ...meta,
        id: "zip",
        source: { kind: "zip", name: "a.zip", sha256: "f".repeat(64) },
      },
      [{ path: "main.nf", text: "" }],
    );
    expect((await s.workspace.linkProject("zip", link)).source?.kind).toBe(
      "github",
    );
  });

  it("F-725 IO-22: a project linked or deleted in another tab is refused before anything is created, and the tab is told", async () => {
    const s = setup();
    const link = await starting();
    const meta = await blank(s);
    await s.workspace.openProject(meta.id);
    let status: WorkspaceStatus | undefined;
    await s.workspace.watch((next) => {
      status = next;
    });
    await s.workspace.checkLinkable(meta.id);
    // the other tab, on the same database
    const other = await openProjectDb(s.factory);
    await other.linkProject(meta.id, link.source, link.baseline);
    expect(status?.current?.source).toBeUndefined();
    for (const refused of [
      () => s.workspace.checkLinkable(meta.id),
      () => s.workspace.linkProject(meta.id, link),
    ]) {
      await expect(refused()).rejects.toThrow(
        "This project was linked to GitHub in another tab.",
      );
      expect(status?.current?.source).toEqual(link.source);
      expect(status?.projects[0]?.source).toEqual(link.source);
    }
    await other.deleteProject(meta.id);
    await expect(s.workspace.checkLinkable(meta.id)).rejects.toThrow(
      "This project was deleted in another tab.",
    );
    expect(status?.current).toBeNull();
    expect(status?.projects).toEqual([]);
    other.close();
  });

  it("F-725 IO-22: linkProject refusing a project deleted in another tab closes it and pushes the list", async () => {
    const s = setup();
    const meta = await blank(s);
    await s.workspace.openProject(meta.id);
    let status: WorkspaceStatus | undefined;
    await s.workspace.watch((next) => {
      status = next;
    });
    const other = await openProjectDb(s.factory);
    await other.deleteProject(meta.id);
    await expect(
      s.workspace.linkProject(meta.id, await starting()),
    ).rejects.toThrow("This project was deleted in another tab.");
    expect(status?.current).toBeNull();
    expect(status?.projects).toEqual([]);
    other.close();
  });
});
