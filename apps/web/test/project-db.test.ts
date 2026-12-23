import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import {
  DB_NAME,
  DB_VERSION,
  MIGRATIONS,
  openProjectDb,
  StorageVersionError,
} from "../src/workspace/project-db";
import type { ProjectMeta } from "../src/workspace/types";

const meta = (id: string, over: Partial<ProjectMeta> = {}): ProjectMeta => ({
  id,
  name: `Project ${id}`,
  languageVersion: "26.10",
  createdAt: 1000,
  updatedAt: 1000,
  openedAt: 1000,
  ...over,
});
const fresh = () => {
  const factory = new IDBFactory();
  return { factory, db: openProjectDb(factory) };
};

/** Opens the raw database at its current version and hands the connection to `fn`. */
const raw = <T>(factory: IDBFactory, fn: (db: IDBDatabase) => T): Promise<T> =>
  new Promise((resolve, reject) => {
    const request = factory.open(DB_NAME);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      try {
        resolve(fn(db));
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });

describe("F-202 project database", () => {
  it("F-202 ADR-0002 IO-01 ADR-0089: version 2 has the projects store keyed by id and the files store keyed by [projectId, path], and nothing else", async () => {
    const factory = new IDBFactory();
    (await openProjectDb(factory, undefined, { version: 2 })).close();
    const shape = await raw(factory, (d) => {
      const tx = d.transaction([...d.objectStoreNames]);
      return {
        version: d.version,
        stores: [...d.objectStoreNames].sort(),
        projects: tx.objectStore("projects").keyPath,
        files: tx.objectStore("files").keyPath,
      };
    });
    expect(shape).toEqual({
      version: 2,
      stores: ["files", "projects"],
      projects: "id",
      files: ["projectId", "path"],
    });
  });

  it("F-202 IO-01 LA-01: createProject stores the record and its files in one transaction", async () => {
    const { db: opening } = fresh();
    const db = await opening;
    const m = meta("a", { name: "RNA", languageVersion: "26.04" });
    await db.createProject(m, [
      { path: "main.nf", text: "workflow {\n}\n" },
      { path: "README.md", text: "# hi\n" },
    ]);
    const read = await db.readProject("a");
    expect(read?.project).toEqual(m);
    expect(read?.files).toEqual([
      { path: "README.md", text: "# hi\n" },
      { path: "main.nf", text: "workflow {\n}\n" },
    ]);
    expect(await db.readProject("missing")).toBeNull();
    // a duplicate id aborts the whole create: no file of the second call is written
    await expect(
      db.createProject(m, [{ path: "extra.nf", text: "x" }]),
    ).rejects.toThrow();
    expect((await db.readProject("a"))?.files).toHaveLength(2);
    db.close();
  });

  it("F-202 IO-01: readProject returns only that project's files", async () => {
    const db = await fresh().db;
    const paths = ["a.nf", "dir/sub/b.nf", "￿", "\u{1f600}.nf", "dir￿/c.nf"];
    await db.createProject(
      meta("a"),
      paths.map((path) => ({ path, text: `a:${path}` })),
    );
    await db.createProject(meta("ab"), [{ path: "other.nf", text: "ab" }]);
    await db.createProject(meta("a\u0000"), [{ path: "nul.nf", text: "nul" }]);
    const read = await db.readProject("a");
    expect(read?.files.map((f) => f.path).sort()).toEqual([...paths].sort());
    expect((await db.readProject("ab"))?.files).toEqual([
      { path: "other.nf", text: "ab" },
    ]);
    db.close();
  });

  it("F-406 ADR-0045: readAllProjects returns every project with its files, most recently opened first", async () => {
    const db = await fresh().db;
    await db.createProject(meta("a", { openedAt: 1 }), [
      { path: "x.nf", text: "x" },
    ]);
    await db.createProject(meta("ab", { openedAt: 5 }), [
      { path: "y.nf", text: "y" },
      { path: "z/w.nf", text: "w" },
    ]);
    await db.createProject(meta("empty", { openedAt: 3 }), []);
    const all = await db.readAllProjects();
    expect(all.map((p) => p.project.id)).toEqual(["ab", "empty", "a"]);
    expect(all[0]?.files.map((f) => f.path).sort()).toEqual(["y.nf", "z/w.nf"]);
    expect(all[1]?.files).toEqual([]);
    expect(all[2]?.files).toEqual([{ path: "x.nf", text: "x" }]);
    db.close();
  });

  it("F-406: createProjects writes all or none (a duplicate id aborts every write)", async () => {
    const db = await fresh().db;
    await db.createProject(meta("a"), [{ path: "x.nf", text: "x" }]);
    await db.createProjects([
      { meta: meta("b"), files: [{ path: "b.nf", text: "b" }] },
      { meta: meta("c"), files: [] },
    ]);
    expect((await db.listProjects()).map((p) => p.id).sort()).toEqual([
      "a",
      "b",
      "c",
    ]);
    await expect(
      db.createProjects([
        { meta: meta("d"), files: [{ path: "d.nf", text: "d" }] },
        { meta: meta("a"), files: [{ path: "dup.nf", text: "dup" }] },
      ]),
    ).rejects.toThrow();
    expect(await db.readProject("d")).toBeNull();
    expect((await db.readProject("a"))?.files).toEqual([
      { path: "x.nf", text: "x" },
    ]);
    db.close();
  });

  it("F-202 IO-01: saveFiles writes puts and deletes across projects and bumps updatedAt, all or nothing", async () => {
    const db = await fresh().db;
    await db.createProject(meta("a"), [
      { path: "one.nf", text: "1" },
      { path: "two.nf", text: "2" },
    ]);
    await db.createProject(meta("b"), [{ path: "x.nf", text: "x" }]);
    await db.saveFiles(
      [
        { projectId: "a", path: "one.nf", text: "1b" },
        { projectId: "a", path: "two.nf", text: null },
        { projectId: "a", path: "three.nf", text: "3" },
        { projectId: "b", path: "y.nf", text: "y" },
      ],
      5000,
    );
    const a = await db.readProject("a");
    expect(a?.files).toEqual([
      { path: "one.nf", text: "1b" },
      { path: "three.nf", text: "3" },
    ]);
    expect(a?.project.updatedAt).toBe(5000);
    expect(a?.project.openedAt).toBe(1000);
    expect((await db.readProject("b"))?.project.updatedAt).toBe(5000);
    // an invalid change (a key that is not a string) aborts everything, including the valid change before it
    await expect(
      db.saveFiles(
        [
          { projectId: "a", path: "one.nf", text: "lost" },
          { projectId: "a", path: undefined as unknown as string, text: "bad" },
        ],
        9000,
      ),
    ).rejects.toThrow();
    const after = await db.readProject("a");
    expect(after?.files[0]).toEqual({ path: "one.nf", text: "1b" });
    expect(after?.project.updatedAt).toBe(5000);
    // changes for a project that no longer exists are refused, not stored as orphans, and nothing else is written
    await expect(
      db.saveFiles(
        [
          { projectId: "a", path: "one.nf", text: "lost too" },
          { projectId: "gone", path: "z.nf", text: "z" },
        ],
        6000,
      ),
    ).rejects.toThrow("This project was deleted in another tab.");
    expect(await db.readProject("gone")).toBeNull();
    expect((await db.readProject("a"))?.files[0]?.text).toBe("1b");
    db.close();
  });

  it("F-202 UX-01: renameProject changes only name and updatedAt; deleteProject removes the record and every file", async () => {
    const db = await fresh().db;
    await db.createProject(meta("a"), [{ path: "m.nf", text: "m" }]);
    await db.createProject(meta("ab"), [{ path: "m.nf", text: "m" }]);
    const renamed = await db.renameProject("a", "New name", 7000);
    expect(renamed).toEqual(meta("a", { name: "New name", updatedAt: 7000 }));
    expect(await db.renameProject("missing", "x", 7000)).toBeNull();
    await db.deleteProject("a");
    expect(await db.readProject("a")).toBeNull();
    expect((await db.listProjects()).map((p) => p.id)).toEqual(["ab"]);
    expect((await db.readProject("ab"))?.files).toHaveLength(1);
    db.close();
  });

  it("F-202: listProjects orders by openedAt, most recent first; touchProject updates it", async () => {
    const db = await fresh().db;
    await db.createProject(meta("old", { openedAt: 1 }), []);
    await db.createProject(meta("mid", { openedAt: 2 }), []);
    await db.createProject(meta("new", { openedAt: 3 }), []);
    expect((await db.listProjects()).map((p) => p.id)).toEqual([
      "new",
      "mid",
      "old",
    ]);
    const touched = await db.touchProject("old", 10);
    expect(touched).toEqual(meta("old", { openedAt: 10 }));
    expect(await db.touchProject("missing", 10)).toBeNull();
    expect((await db.listProjects()).map((p) => p.id)).toEqual([
      "old",
      "new",
      "mid",
    ]);
    db.close();
  });

  it("F-202 ADR-0002: a database at a newer version is refused with StorageVersionError", async () => {
    const factory = new IDBFactory();
    await new Promise<void>((resolve, reject) => {
      const request = factory.open(DB_NAME, DB_VERSION + 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore("future");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
    });
    const error = await openProjectDb(factory).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(StorageVersionError);
    expect((error as Error).message).toMatch(/newer nf-builder/);
    // nothing was written: the future store is still the only one
    const stores = await raw(factory, (d) => [...d.objectStoreNames]);
    expect(stores).toEqual(["future"]);
  });

  it("F-202 ADR-0002: a versionchange from another connection closes this one and reports it", async () => {
    const factory = new IDBFactory();
    const reasons: string[] = [];
    const db = await openProjectDb(factory, (reason) => reasons.push(reason));
    await db.createProject(meta("a"), []);
    await new Promise<void>((resolve, reject) => {
      const request = factory.open(DB_NAME, DB_VERSION + 1);
      request.onupgradeneeded = () => undefined;
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
    });
    expect(reasons).toEqual([
      "nf-builder was updated in another tab. Reload this page.",
    ]);
    await expect(db.listProjects()).rejects.toThrow();
  });

  it("F-202 IO-01: a failed request rejects with its own error, never null", async () => {
    const db = await fresh().db;
    await db.createProject(meta("a"), []);
    const error: unknown = await db
      .createProject(meta("a"), [])
      .catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).name).toBe("ConstraintError");
    db.close();
  });

  it("F-202 ADR-0002: MIGRATIONS has a step for every version from 1 to DB_VERSION", () => {
    for (let v = 1; v <= DB_VERSION; v += 1)
      expect(typeof MIGRATIONS[v], `version ${v}`).toBe("function");
  });

  it("F-202 ADR-0002 ADR-0044: a connection that closes by itself (site data cleared, storage evicted) is reported", async () => {
    const factory = new IDBFactory();
    const opened: IDBDatabase[] = [];
    const spy = {
      open: (name: string, version?: number) => {
        const request = factory.open(name, version);
        request.addEventListener("success", () => opened.push(request.result));
        return request;
      },
    } as unknown as IDBFactory;
    const reasons: string[] = [];
    await openProjectDb(spy, (reason) => reasons.push(reason));
    opened[0]?.onclose?.(new Event("close"));
    expect(reasons).toHaveLength(1);
    expect(reasons[0]).toMatch(/closed/);
  });
});

describe("F-401 project source", () => {
  it("F-401 IO-13 ADR-0045: a record's source is stored and survives listProjects, readProject, rename, touch and saveFiles", async () => {
    const db = await fresh().db;
    const source = {
      kind: "github",
      repo: "nf-core/x",
      ref: "1.0",
      sha: "b".repeat(40),
    } as const;
    await db.createProject(meta("a", { source }), [
      { path: "m.nf", text: "1" },
    ]);
    expect((await db.listProjects())[0]?.source).toEqual(source);
    expect((await db.readProject("a"))?.project.source).toEqual(source);
    expect((await db.renameProject("a", "New", 2000))?.source).toEqual(source);
    expect((await db.touchProject("a", 3000))?.source).toEqual(source);
    await db.saveFiles([{ projectId: "a", path: "m.nf", text: "2" }], 4000);
    expect((await db.readProject("a"))?.project.source).toEqual(source);
    db.close();
  });
});

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 255, 1, 2]);
const openV1 = (factory: IDBFactory, onClosed?: (r: string) => void) =>
  openProjectDb(factory, onClosed, { version: 1 });
const openRaw = (factory: IDBFactory, version?: number) =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open(DB_NAME, version);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });

describe("F-407 schema v2 (ADR 0089)", () => {
  it("F-407 IO-12: schema v2 stores and reads binary bytes", async () => {
    const db = await fresh().db;
    await db.createProject(meta("a"), [
      { path: "main.nf", text: "x" },
      { path: "assets/logo.png", bytes: PNG },
    ]);
    const read = await db.readProject("a");
    expect(read?.files).toEqual([
      { path: "assets/logo.png", bytes: PNG },
      { path: "main.nf", text: "x" },
    ]);
    const png = read?.files[0];
    expect(png && "bytes" in png && png.bytes).toBeInstanceOf(Uint8Array);
    await db.saveFiles(
      [
        { projectId: "a", path: "assets/b.bin", text: null, bytes: PNG },
        { projectId: "a", path: "assets/logo.png", text: null },
      ],
      2000,
    );
    expect((await db.readProject("a"))?.files).toEqual([
      { path: "assets/b.bin", bytes: PNG },
      { path: "main.nf", text: "x" },
    ]);
    db.close();
  });

  it("F-407: a v1 database migrates to v2 with every project and file", async () => {
    const factory = new IDBFactory();
    const v1 = await openV1(factory);
    await v1.createProject(meta("a"), [
      { path: "main.nf", text: "1" },
      { path: "two.nf", text: "2" },
    ]);
    await v1.createProject(meta("b"), [{ path: "x.nf", text: "x" }]);
    v1.close();
    const db = await openProjectDb(factory, undefined, { version: 2 });
    expect((await db.listProjects()).map((p) => p.id).sort()).toEqual([
      "a",
      "b",
    ]);
    expect((await db.readProject("a"))?.files).toEqual([
      { path: "main.nf", text: "1" },
      { path: "two.nf", text: "2" },
    ]);
    expect((await db.readProject("b"))?.files).toHaveLength(1);
    db.close();
    expect(await raw(factory, (d) => d.version)).toBe(2);
  });

  it("F-407: a v1 build opening a v2 database gets StorageVersionError", async () => {
    const factory = new IDBFactory();
    (await openProjectDb(factory)).close();
    const error = await openV1(factory).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(StorageVersionError);
    expect((error as Error).message).toMatch(/Reload to update/);
  });

  it("F-407: an open v1 connection is closed with the reload message when v2 opens", async () => {
    const factory = new IDBFactory();
    const reasons: string[] = [];
    const v1 = await openV1(factory, (r) => reasons.push(r));
    await v1.createProject(meta("a"), []);
    const v2 = await openProjectDb(factory);
    expect(reasons).toEqual([
      "nf-builder was updated in another tab. Reload this page.",
    ]);
    expect((await v2.listProjects()).map((p) => p.id)).toEqual(["a"]);
    v2.close();
  });

  it("F-407: a blocked upgrade waits and reports it", async () => {
    const factory = new IDBFactory();
    (await openV1(factory)).close();
    // an old connection that ignores versionchange keeps the upgrade waiting
    const old = await openRaw(factory, 1);
    const blocked: string[] = [];
    const opening = openProjectDb(factory, undefined, {
      onBlocked: (message) => blocked.push(message),
    });
    const pending = Symbol("pending");
    const early = await Promise.race([
      opening,
      new Promise((r) => setTimeout(() => r(pending), 50)),
    ]);
    expect(early).toBe(pending);
    expect(blocked).toEqual([
      "Close other nf-builder tabs to finish updating.",
    ]);
    old.close();
    const db = await opening;
    expect((await db.listProjects()).length).toBe(0);
    db.close();
  });

  it("F-407: a v1 record without text aborts the migration and leaves v1", async () => {
    const factory = new IDBFactory();
    (await openV1(factory)).close();
    const old = await openRaw(factory, 1);
    const tx = old.transaction("files", "readwrite");
    tx.objectStore("files").put({ projectId: "a", path: "p.png", bytes: PNG });
    await new Promise<void>((r) => {
      tx.oncomplete = () => r();
    });
    old.close();
    await expect(openProjectDb(factory)).rejects.toThrow();
    expect(await raw(factory, (d) => d.version)).toBe(1);
  });

  it("F-714 step 2 IO-01: fileCounts counts each project's files from the keys, leaving out .nf-builder/, and gives no entry for a project without files", async () => {
    const db = await fresh().db;
    await db.createProject(meta("a"), [
      { path: "main.nf", text: "x" },
      { path: "lib/b.nf", text: "x" },
      { path: ".nf-builder/layout.json", text: "{}" },
      { path: "logo.png", bytes: new Uint8Array([1]) },
    ]);
    await db.createProject(meta("ab"), [{ path: "one.nf", text: "x" }]);
    await db.createProject(meta("empty"), []);
    await db.createProject(meta("layout-only"), [
      { path: ".nf-builder/layout.json", text: "{}" },
    ]);
    const counts = await db.fileCounts();
    expect([...counts].sort()).toEqual([
      ["a", 3],
      ["ab", 1],
    ]);
    db.close();
  });
});

const PNG3 = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 7]);

describe("F-402 schema v3 (ADR 0117)", () => {
  it("F-402 IO-15 ADR-0114: version 3 has projects (id), files ([projectId, path]), settings (key) and baselines ([projectId, path]), and nothing else; DB_VERSION is 3", async () => {
    const { factory, db } = fresh();
    (await db).close();
    expect(DB_VERSION).toBe(3);
    const shape = await raw(factory, (d) => {
      const tx = d.transaction([...d.objectStoreNames]);
      return {
        version: d.version,
        stores: [...d.objectStoreNames].sort(),
        projects: tx.objectStore("projects").keyPath,
        files: tx.objectStore("files").keyPath,
        settings: tx.objectStore("settings").keyPath,
        baselines: tx.objectStore("baselines").keyPath,
      };
    });
    expect(shape).toEqual({
      version: 3,
      stores: ["baselines", "files", "projects", "settings"],
      projects: "id",
      files: ["projectId", "path"],
      settings: "key",
      baselines: ["projectId", "path"],
    });
  });

  it("F-402 ADR-0045: a v2 database migrates to v3 with every project and file (text and bytes), an empty settings store and an empty baselines store", async () => {
    const factory = new IDBFactory();
    const v2 = await openProjectDb(factory, undefined, { version: 2 });
    await v2.createProject(meta("a"), [
      { path: "main.nf", text: "1" },
      { path: "logo.png", bytes: PNG3 },
    ]);
    await v2.createProject(meta("b"), [{ path: "x.nf", text: "x" }]);
    v2.close();
    const db = await openProjectDb(factory);
    expect((await db.listProjects()).map((p) => p.id).sort()).toEqual([
      "a",
      "b",
    ]);
    expect((await db.readProject("a"))?.files).toEqual([
      { path: "logo.png", bytes: PNG3 },
      { path: "main.nf", text: "1" },
    ]);
    expect(await db.getSetting("github.account")).toBeUndefined();
    db.close();
    const counts = await raw(factory, async (d) => {
      const tx = d.transaction(["settings", "baselines"]);
      const count = (name: string) =>
        new Promise<number>((resolve, reject) => {
          const r = tx.objectStore(name).count();
          r.onsuccess = () => resolve(r.result);
          r.onerror = () => reject(r.error);
        });
      return [await count("settings"), await count("baselines")];
    });
    expect(counts).toEqual([0, 0]);
    expect(await raw(factory, (d) => d.version)).toBe(3);
  });

  it("F-402 ADR-0045: a v2 build opening a v3 database gets StorageVersionError; an open v2 connection is closed with the reload message", async () => {
    const factory = new IDBFactory();
    (await openProjectDb(factory)).close();
    const error = await openProjectDb(factory, undefined, {
      version: 2,
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(StorageVersionError);
    expect((error as Error).message).toMatch(/Reload to update/);
    const other = new IDBFactory();
    const reasons: string[] = [];
    const v2 = await openProjectDb(other, (r) => reasons.push(r), {
      version: 2,
    });
    const v3 = await openProjectDb(other);
    expect(reasons).toEqual([
      "nf-builder was updated in another tab. Reload this page.",
    ]);
    v2.close();
    v3.close();
  });

  it("F-402 IO-15: putSetting, getSetting and deleteSetting store, read and remove one record; readAllProjects returns the same projects with or without a setting", async () => {
    const db = await fresh().db;
    await db.createProject(meta("a"), [{ path: "main.nf", text: "1" }]);
    const before = await db.readAllProjects();
    await db.putSetting("github.account", { token: "t", login: "l" });
    await db.putSetting("other", 1);
    expect(await db.getSetting("github.account")).toEqual({
      token: "t",
      login: "l",
    });
    expect(await db.readAllProjects()).toEqual(before);
    await db.deleteSetting("github.account");
    expect(await db.getSetting("github.account")).toBeUndefined();
    expect(await db.getSetting("other")).toBe(1);
    await db.deleteSetting("absent");
    db.close();
  });
});

describe("F-408 baselines (ADR 0114, ADR 0118)", () => {
  const sha = (c: string) => c.repeat(40);
  const source = (s: string) =>
    ({ kind: "github", repo: "o/n", ref: "main", sha: s }) as const;
  const entry = (path: string, c: string) => ({
    path,
    sha: sha(c),
    mode: "100644" as const,
  });
  const baselines = (factory: IDBFactory) =>
    raw(
      factory,
      (d) =>
        new Promise<unknown[]>((resolve, reject) => {
          const r = d
            .transaction("baselines")
            .objectStore("baselines")
            .getAll();
          r.onsuccess = () => resolve(r.result);
          r.onerror = () => reject(r.error);
        }),
    );

  it("F-408 step 1 IO-16: createProject with a baseline stores {projectId, path, sha, mode} in the same transaction; readBaseline returns it; a failed create stores neither", async () => {
    const { factory, db: opening } = fresh();
    const db = await opening;
    await db.createProject(
      meta("a", { source: source(sha("1")) }),
      [{ path: "m.nf", text: "1" }],
      [entry("m.nf", "2")],
    );
    expect(await db.readBaseline("a")).toEqual([entry("m.nf", "2")]);
    expect(await baselines(factory)).toEqual([
      { projectId: "a", ...entry("m.nf", "2") },
    ]);
    await expect(
      db.createProject(
        meta("a"),
        [{ path: "x.nf", text: "x" }],
        [entry("x.nf", "3")],
      ),
    ).rejects.toBeDefined();
    expect(await db.readBaseline("a")).toEqual([entry("m.nf", "2")]);
    expect((await db.readProject("a"))?.files).toEqual([
      { path: "m.nf", text: "1" },
    ]);
    expect(await db.readBaseline("none")).toEqual([]);
    db.close();
  });

  it("F-408 IO-16: deleteProject removes the project's baselines and leaves others", async () => {
    const db = await fresh().db;
    await db.createProject(meta("a"), [], [entry("m.nf", "1")]);
    await db.createProject(meta("ab"), [], [entry("m.nf", "2")]);
    await db.deleteProject("a");
    expect(await db.readBaseline("a")).toEqual([]);
    expect(await db.readBaseline("ab")).toEqual([entry("m.nf", "2")]);
    db.close();
  });

  it("F-408 step 3 IO-04: readAllProjects returns each project's baseline from the same read; createProjects stores them all", async () => {
    const db = await fresh().db;
    await db.createProjects([
      {
        meta: meta("a", { openedAt: 2 }),
        files: [],
        baseline: [entry("m.nf", "1")],
      },
      { meta: meta("b", { openedAt: 1 }), files: [] },
    ]);
    const all = await db.readAllProjects();
    expect(all.map((p) => [p.project.id, p.baseline])).toEqual([
      ["a", [entry("m.nf", "1")]],
      ["b", []],
    ]);
    db.close();
  });

  it("F-408 ADR-0114: adoptBaseline writes only when none is stored and source.sha matches", async () => {
    const db = await fresh().db;
    await db.createProject(meta("a", { source: source(sha("1")) }), [
      { path: "m.nf", text: "1" },
    ]);
    await db.createProject(meta("z"), []);
    expect(await db.adoptBaseline("a", sha("9"), [entry("m.nf", "2")])).toBe(
      false,
    );
    expect(await db.adoptBaseline("z", sha("1"), [entry("m.nf", "2")])).toBe(
      false,
    );
    expect(await db.adoptBaseline("missing", sha("1"), [])).toBe(false);
    expect(await db.readBaseline("a")).toEqual([]);
    expect(await db.adoptBaseline("a", sha("1"), [entry("m.nf", "2")])).toBe(
      true,
    );
    expect(await db.adoptBaseline("a", sha("1"), [entry("m.nf", "3")])).toBe(
      false,
    );
    expect(await db.readBaseline("a")).toEqual([entry("m.nf", "2")]);
    db.close();
  });

  it("F-409 IO-18: recordPush sets source.sha and ref and pushed, puts written and deletes deleted in one transaction, and refuses (writing nothing) when source.sha moved", async () => {
    const db = await fresh().db;
    await db.createProject(
      meta("a", { source: source(sha("1")), updatedAt: 55 }),
      [{ path: "m.nf", text: "1" }],
      [entry("m.nf", "2"), entry("old.nf", "3")],
    );
    const push = {
      from: sha("1"),
      sha: sha("4"),
      ref: "nf-builder/2026-12-16-1",
      written: [entry("m.nf", "5"), entry("new.nf", "6")],
      deleted: ["old.nf"],
    };
    await expect(
      db.recordPush("a", { ...push, from: sha("8") }),
    ).rejects.toThrow();
    await expect(db.recordPush("missing", push)).rejects.toThrow();
    expect((await db.readProject("a"))?.project.source).toEqual(
      source(sha("1")),
    );
    expect(await db.readBaseline("a")).toHaveLength(2);

    const next = await db.recordPush("a", push);
    expect(next.source).toEqual({
      ...source(sha("4")),
      ref: push.ref,
      pushed: true,
    });
    expect(source(sha("1"))).not.toHaveProperty("pushed");
    expect(next.updatedAt).toBe(55);
    expect((await db.readProject("a"))?.project).toEqual(next);
    expect((await db.readBaseline("a")).map((e) => e.path)).toEqual([
      "m.nf",
      "new.nf",
    ]);
    expect((await db.readBaseline("a"))[0]?.sha).toBe(sha("5"));
    db.close();
  });

  it("F-725 IO-22 IO-13: linkProject stores the source and the whole baseline in one transaction and leaves updatedAt alone", async () => {
    const db = await fresh().db;
    await db.createProject(
      meta("a", {
        source: { kind: "zip", name: "x.zip", sha256: "f".repeat(64) },
        updatedAt: 55,
      }),
      [{ path: "m.nf", text: "1" }],
    );
    await db.createProject(
      meta("b", { source: source(sha("1")) }),
      [{ path: "m.nf", text: "1" }],
      [entry("m.nf", "2")],
    );
    const link = source(sha("4"));
    await expect(
      db.linkProject("b", link, [entry("README.md", "5")]),
    ).rejects.toThrow("This project was linked to GitHub in another tab.");
    await expect(
      db.linkProject("missing", link, [entry("README.md", "5")]),
    ).rejects.toThrow("This project was deleted in another tab.");
    expect((await db.readProject("b"))?.project.source).toEqual(
      source(sha("1")),
    );
    expect((await db.readBaseline("b")).map((e) => e.path)).toEqual(["m.nf"]);
    expect(await db.readBaseline("missing")).toEqual([]);

    const next = await db.linkProject("a", link, [
      entry("README.md", "5"),
      entry("m.nf", "6"),
    ]);
    expect(next.source).toEqual(link);
    expect(next.updatedAt).toBe(55);
    expect((await db.readProject("a"))?.project).toEqual(next);
    expect((await db.readBaseline("a")).map((e) => e.path)).toEqual([
      "README.md",
      "m.nf",
    ]);
    db.close();
  });
});
