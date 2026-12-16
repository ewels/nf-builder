import "fake-indexeddb/auto";
import {
  createEngineService,
  installedPackVersions,
  LAYOUT_PATH,
  type ProjectFile,
} from "@nf-builder/engine";
import { zipBackup } from "@nf-builder/sources/export";
import { IMPORT_LIMITS } from "@nf-builder/sources/import";
import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import {
  backupMeta,
  backupStatsOf,
  planRestore,
} from "../src/workspace/backup";
import { openProjectDb, type ProjectDb } from "../src/workspace/project-db";
import { createWorkspace } from "../src/workspace/workspace";

const version = installedPackVersions()[0] as string;
const MAIN = "workflow {\n}\n";

function setup(options: { failSaves?: boolean; factory?: IDBFactory } = {}) {
  const factory = options.factory ?? new IDBFactory();
  let ids = 0;
  let clock = Date.parse("2026-11-28T10:00:00Z");
  let db: ProjectDb | undefined;
  const workspace = createWorkspace({
    engine: createEngineService(),
    openDb: async () => {
      const opened = await openProjectDb(factory);
      db = opened;
      return options.failSaves
        ? {
            ...opened,
            saveFiles: () => Promise.reject(new Error("disk full")),
          }
        : opened;
    },
    now: () => (clock += 1000),
    newId: () => `id${++ids}`,
  });
  return {
    workspace,
    factory,
    watching: workspace.watch(() => undefined),
    db: () => db as ProjectDb,
  };
}
type Setup = ReturnType<typeof setup>;

const create = async (s: Setup, name: string, files: ProjectFile[]) => {
  await s.watching;
  return s.workspace.createProject({ name, languageVersion: version, files });
};

const exportAll = async (s: Setup) => {
  const result = await s.workspace.exportAll();
  if (!result.ok) throw new Error(result.message);
  return result;
};

const stage = async (s: Setup, bytes: Uint8Array) => {
  const staged = await s.workspace.stageZip(
    new Blob([bytes as BlobPart]),
    "b.zip",
  );
  if (!staged.ok) throw new Error(staged.message);
  return staged;
};

/** Every stored project with its files, ignoring ids, in a stable order. */
const snapshot = async (s: Setup, withIds = false) =>
  (await s.db().readAllProjects())
    .map(({ project, files }) => ({
      project: withIds ? project : { ...project, id: "" },
      files: [...files].sort((a, b) => (a.path < b.path ? -1 : 1)),
    }))
    .sort((a, b) => (a.project.name < b.project.name ? -1 : 1));

describe("F-406 workspace backup", () => {
  it("F-406 step 1 IO-04 IO-02: export all, delete every project, restore: names, versions, times, sources and every file including layout.json are equal; ids are new", async () => {
    const s = setup();
    const one = await create(s, "One", [
      { path: "main.nf", text: "﻿workflow {\r\n}\r\n" },
      { path: LAYOUT_PATH, text: '{"positions":{}}' },
      { path: "bin/run.sh", text: "#!/bin/sh\n" },
    ]);
    const two = await create(s, "Two", [{ path: "main.nf", text: MAIN }]);
    await create(s, "Empty", []);
    const staged0 = await stage(
      s,
      new Uint8Array(
        (await import("fflate")).zipSync({
          "t/main.nf": new TextEncoder().encode(MAIN),
        }),
      ),
    );
    const third = await s.workspace.createProject({
      name: "Zipped",
      languageVersion: version,
      files: [],
      import: { id: staged0.id, ignore: staged0.summary.ignore },
    });
    expect(third.source?.kind).toBe("zip");
    const before = await snapshot(s);
    const beforeIds = new Set([one.id, two.id, third.id]);

    const result = await exportAll(s);
    expect(result.projects).toBe(4);
    expect(result.fileName).toMatch(
      /^nf-builder-backup-\d{4}-\d{2}-\d{2}\.zip$/,
    );
    for (const m of await s.db().listProjects())
      await s.workspace.deleteProject(m.id);
    expect(await s.db().listProjects()).toEqual([]);

    const staged = await stage(s, result.bytes);
    expect(staged.backup?.projects.map((p) => p.name).sort()).toEqual([
      "Empty",
      "One",
      "Two",
      "Zipped",
    ]);
    const report = await s.workspace.restoreBackup(staged.id);
    expect(report.projects).toHaveLength(4);
    expect(report.skipped).toEqual([]);
    expect(await snapshot(s)).toEqual(before);
    for (const p of await s.db().listProjects())
      expect(beforeIds.has(p.id)).toBe(false);
  });

  it("F-406 F-407 IO-04: a backup round-trips a png byte for byte", async () => {
    const s = setup();
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 255, 254, 1]);
    await create(s, "Pics", [
      { path: "main.nf", text: MAIN },
      { path: "assets/logo.png", bytes: png },
    ]);
    const before = await snapshot(s);
    const result = await exportAll(s);
    // the backup counts the png in its files, and the stats count its bytes
    expect(result.files).toBe(3);
    expect((await s.workspace.backupStats()).bytes).toBe(
      MAIN.length + png.length,
    );
    for (const m of await s.db().listProjects())
      await s.workspace.deleteProject(m.id);
    const staged = await stage(s, result.bytes);
    expect(staged.backup?.projects[0]).toMatchObject({ files: 2 });
    await s.workspace.restoreBackup(staged.id);
    expect(await snapshot(s)).toEqual(before);
    expect(
      (await s.db().readAllProjects())[0]?.files.find((f) => f.bytes)?.bytes,
    ).toEqual(png);
  });

  it("F-406 IO-01: exportAll includes an edit still waiting for autosave", async () => {
    const s = setup();
    const meta = await create(s, "Edit", [{ path: "main.nf", text: MAIN }]);
    await s.workspace.openProject(meta.id);
    await s.workspace.writeFiles([{ path: "README.md", text: "fresh\n" }]);
    const staged = await stage(s, (await exportAll(s)).bytes);
    const restored = await s.workspace.restoreBackup(staged.id);
    const stored = await s.db().readProject(restored.projects[0]?.id ?? "");
    expect(stored?.files.map((f) => f.path).sort()).toEqual([
      "README.md",
      "main.nf",
    ]);
  });

  it("F-406: exportAll refuses with no projects, and when the flush fails", async () => {
    const none = setup();
    await none.watching;
    expect(await none.workspace.exportAll()).toMatchObject({
      ok: false,
      message: "No projects to export.",
    });
    const s = setup({ failSaves: true });
    const meta = await create(s, "Edit", [{ path: "main.nf", text: MAIN }]);
    await s.workspace.openProject(meta.id);
    await s.workspace.writeFiles([{ path: "README.md", text: "x\n" }]);
    expect(await s.workspace.exportAll()).toMatchObject({
      ok: false,
      message: "The open project couldn't be saved: disk full",
    });
  });

  it("F-406 ADR-0045: restoring into a workspace with projects adds the backup's and leaves the others byte-identical", async () => {
    const s = setup();
    await create(s, "Keep", [{ path: "main.nf", text: MAIN }]);
    const backup = await exportAll(s);
    await create(s, "Other", [{ path: "x.nf", text: "x" }]);
    const before = await snapshot(s, true);
    const staged = await stage(s, backup.bytes);
    await s.workspace.restoreBackup(staged.id);
    const after = await snapshot(s, true);
    expect(after).toHaveLength(3);
    for (const entry of before) expect(after).toContainEqual(entry);
    expect(after.filter((p) => p.project.name === "Keep")).toHaveLength(2);
  });

  it("F-406 LA-02: a project needing a pack that isn't installed is skipped and reported; the others restore", async () => {
    const s = setup();
    await s.watching;
    const meta = (name: string, languageVersion: string) => ({
      id: name,
      name,
      languageVersion,
      createdAt: 1,
      updatedAt: 2,
      openedAt: 3,
    });
    const { bytes } = zipBackup(
      [
        {
          meta: meta("Good", version),
          files: [{ path: "main.nf", text: MAIN }],
        },
        {
          meta: meta("Future", "99.01"),
          files: [{ path: "main.nf", text: MAIN }],
        },
      ],
      { now: new Date("2026-11-28T10:00:00Z") },
    );
    const staged = await stage(s, bytes);
    expect(staged.backup?.projects.map((p) => p.problem)).toEqual([
      null,
      "needs Nextflow 99.01, which this version doesn't have",
    ]);
    const report = await s.workspace.restoreBackup(staged.id);
    expect(report.projects.map((p) => p.name)).toEqual(["Good"]);
    expect(report.skipped).toEqual([
      {
        name: "Future",
        reason: "needs Nextflow 99.01, which this version doesn't have",
      },
    ]);
    expect((await s.db().listProjects()).map((p) => p.name)).toEqual(["Good"]);
  });

  it("F-406 forward compatibility: a newer-version backup is refused at stage and nothing is stored", async () => {
    const s = setup();
    await s.watching;
    const { zipSync } = await import("fflate");
    const bytes = zipSync({
      "nf-builder-backup.json": new TextEncoder().encode(
        JSON.stringify({
          format: "nf-builder-backup",
          version: 2,
          projects: [],
        }),
      ),
    });
    const result = await s.workspace.stageZip(
      new Blob([bytes as BlobPart]),
      "n.zip",
    );
    expect(result).toMatchObject({ ok: false, code: "newer-backup" });
    expect(await s.db().listProjects()).toEqual([]);
  });

  it("F-406: restoreBackup with a discarded or replaced stage refuses; createProject on a backup stage refuses", async () => {
    const s = setup();
    await create(s, "A", [{ path: "main.nf", text: MAIN }]);
    const backup = (await exportAll(s)).bytes;
    const staged = await stage(s, backup);
    await expect(
      s.workspace.createProject({
        name: "X",
        languageVersion: version,
        files: [],
        import: { id: staged.id, ignore: "" },
      }),
    ).rejects.toThrow("This zip is a backup. Restore it instead.");
    await s.workspace.discardImport(staged.id);
    await expect(s.workspace.restoreBackup(staged.id)).rejects.toThrow(
      /no longer available/,
    );
    const first = await stage(s, backup);
    await stage(s, backup);
    await expect(s.workspace.restoreBackup(first.id)).rejects.toThrow(
      /no longer available/,
    );
    expect(await s.db().listProjects()).toHaveLength(1);
  });

  it("F-406 IO-12: backupStats flags more than 20,000 files and more than 200 MB", async () => {
    const files = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ path: `f${i}`, text: "" }));
    expect(
      backupStatsOf([{ files: files(19_998) }], IMPORT_LIMITS),
    ).toMatchObject({
      files: 19_999,
      overFiles: false,
    });
    expect(
      backupStatsOf([{ files: files(19_999) }], IMPORT_LIMITS).overFiles,
    ).toBe(false);
    expect(
      backupStatsOf([{ files: files(20_000) }], IMPORT_LIMITS),
    ).toMatchObject({
      files: 20_001,
      overFiles: true,
    });
    const limits = { maxEntries: 100, maxTotalBytes: 4 };
    expect(
      backupStatsOf([{ files: [{ path: "a", text: "é" }] }], limits),
    ).toMatchObject({
      bytes: 2,
      overBytes: false,
    });
    expect(
      backupStatsOf(
        [
          {
            files: [
              { path: "a", text: "éé" },
              { path: "b", text: "x" },
            ],
          },
        ],
        limits,
      ).overBytes,
    ).toBe(true);
    const s = setup();
    await create(s, "A", [{ path: "main.nf", text: MAIN }]);
    expect(await s.workspace.backupStats()).toEqual({
      projects: 1,
      files: 2,
      bytes: MAIN.length,
      overFiles: false,
      overBytes: false,
    });
  });

  it("F-409 IO-17: backupMeta keeps source.pushed for a pushed GitHub project and adds none for one without it", () => {
    const sha = "c".repeat(40);
    const meta = {
      id: "p",
      name: "P",
      languageVersion: version,
      createdAt: 1,
      updatedAt: 2,
      openedAt: 3,
    };
    const github = { kind: "github" as const, repo: "o/n", ref: "b", sha };
    expect(
      backupMeta({ ...meta, source: { ...github, pushed: true } }, []).source,
    ).toEqual({ ...github, pushed: true });
    expect(backupMeta({ ...meta, source: github }, []).source).toEqual(github);
  });

  it("F-408 IO-04: backupMeta adds a sorted baseline only for GitHub sources; planRestore carries it filtered to the restored paths", () => {
    const sha = "c".repeat(40);
    const meta = {
      id: "p",
      name: "P",
      languageVersion: version,
      createdAt: 1,
      updatedAt: 2,
      openedAt: 3,
    };
    const baseline = [
      { path: "z.nf", sha, mode: "100644" as const },
      { path: "a.nf", sha, mode: "100644" as const },
      { path: "skipped.txt", sha, mode: "100644" as const },
    ];
    const github = { kind: "github" as const, repo: "o/n", ref: null, sha };
    expect(
      backupMeta({ ...meta, source: github }, baseline).baseline?.map(
        (e) => e.path,
      ),
    ).toEqual(["a.nf", "skipped.txt", "z.nf"]);
    expect(backupMeta({ ...meta, source: github }, [])).not.toHaveProperty(
      "baseline",
    );
    expect(
      backupMeta({ ...meta, source: { kind: "zip", name: "x.zip" } }, baseline),
    ).not.toHaveProperty("baseline");
    expect(backupMeta(meta, baseline)).not.toHaveProperty("baseline");

    const project = (source: typeof github | undefined) => ({
      entry: {
        folder: "P",
        ...meta,
        ...(source === undefined ? {} : { source, baseline }),
      },
      files: [
        { path: "a.nf", text: "a" },
        { path: "z.nf", text: "z" },
      ],
      skipped: [],
    });
    const { list } = planRestore(
      {
        manifest: {
          format: "nf-builder-backup",
          version: 1,
          createdAt: "",
          projects: [],
        },
        projects: [project(github), project(undefined)],
        unlisted: [],
        droppedSources: [],
      },
      { installed: [version], newId: () => "n" },
    );
    // "skipped.txt" is in the baseline but not in the restored files: deleted locally, so its entry stays
    expect(list[0]?.baseline.map((e) => e.path)).toEqual([
      "z.nf",
      "a.nf",
      "skipped.txt",
    ]);
    expect(list[1]?.baseline).toEqual([]);
  });

  it("F-408 IO-04 ADR-0114: planRestore keeps the entry of a file deleted locally, drops the entries of files the restore skipped, and keeps only restored files' entries when the skip list was cut short", () => {
    const sha = "c".repeat(40);
    const github = { kind: "github" as const, repo: "o/n", ref: null, sha };
    const baseline = ["a.nf", "deleted.nf", "big.bin"].map((path) => ({
      path,
      sha,
      mode: "100644" as const,
    }));
    const run = (skipped: { count: number; paths: string[] }[]) =>
      planRestore(
        {
          manifest: {
            format: "nf-builder-backup",
            version: 1,
            createdAt: "",
            projects: [],
          },
          projects: [
            {
              entry: {
                id: "p",
                folder: "P",
                name: "P",
                languageVersion: version,
                createdAt: 1,
                updatedAt: 2,
                openedAt: 3,
                source: github,
                baseline,
              },
              files: [{ path: "a.nf", text: "a" }],
              skipped: skipped.map((g) => ({
                reason: "too-large" as const,
                bytes: 0,
                ...g,
              })),
            },
          ],
          unlisted: [],
          droppedSources: [],
        },
        { installed: [version], newId: () => "n" },
      ).list[0]?.baseline.map((e) => e.path);
    expect(run([{ count: 1, paths: ["big.bin"] }])).toEqual([
      "a.nf",
      "deleted.nf",
    ]);
    expect(run([{ count: 5, paths: ["big.bin"] }])).toEqual(["a.nf"]);
  });
});
