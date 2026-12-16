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
  ProjectChanges,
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

  it("F-408 ADR-0113: a GitHub project without a baseline gives no-baseline; adoptBaseline restricts entries to local paths, then changes lists local files missing from the tree as added and never lists deletions", async () => {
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
});
