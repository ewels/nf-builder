// IndexedDB storage for projects (F-202, ADR 0002 as amended: no IndexedDB library). Two stores: `projects` (keyPath
// `id`) and `files` (keyPath `[projectId, path]`). A file record holds `text` or, from schema v2, `bytes` (F-407,
// ADR 0089). From schema v3 there are also `settings` (keyPath `key`, ADR 0117) and `baselines` (keyPath
// `[projectId, path]`, a GitHub project's blob SHAs and modes, F-408). Every write is one transaction.
import type { BaselineEntry } from "@nf-builder/sources";
import type {
  FileChange,
  GithubSource,
  ProjectMeta,
  RecordedPush,
  StoredFile,
} from "./types";
import { LINK_REFUSALS } from "./types";

export const DB_NAME = "nf-builder";
export const DB_VERSION = 3;

export const BLOCKED_MESSAGE =
  "Close other nf-builder tabs to finish updating.";

export class StorageVersionError extends Error {
  constructor() {
    super(
      "This browser has projects from a newer nf-builder. Reload to update.",
    );
    this.name = "StorageVersionError";
  }
}

export interface ProjectDb {
  listProjects(): Promise<ProjectMeta[]>;
  readProject(
    id: string,
  ): Promise<{ project: ProjectMeta; files: StoredFile[] } | null>;
  /** With a `baseline`, the project and its baseline are stored in the same transaction (F-408). */
  createProject(
    meta: ProjectMeta,
    files: readonly StoredFile[],
    baseline?: readonly BaselineEntry[],
  ): Promise<void>;
  /** Every project with its files and baseline, from one read transaction so the copy is consistent (F-406). Most recently opened first. */
  readAllProjects(): Promise<
    { project: ProjectMeta; files: StoredFile[]; baseline: BaselineEntry[] }[]
  >;
  /** Stores several projects in one transaction: all or nothing (F-406). */
  createProjects(
    list: readonly {
      meta: ProjectMeta;
      files: readonly StoredFile[];
      baseline?: readonly BaselineEntry[];
    }[],
  ): Promise<void>;
  /** One project's baseline entries; empty when it has none. */
  readBaseline(id: string): Promise<BaselineEntry[]>;
  /** Legacy GitHub projects (ADR 0114 point 4): stores `entries` only while none are stored and `source.sha` is `sha`; false otherwise. */
  adoptBaseline(
    id: string,
    sha: string,
    entries: readonly BaselineEntry[],
  ): Promise<boolean>;
  /** IO-18: in one transaction, checks `source.sha` is `push.from`, sets `source` to `{sha, ref}`, puts `written` and deletes `deleted` in the baseline. Throws when the project or the expected SHA is gone. `updatedAt` is left alone: pushing is not an edit. */
  recordPush(id: string, push: RecordedPush): Promise<ProjectMeta>;
  /** F-725: source and baseline in one transaction; refuses a missing project and one already linked to GitHub. `updatedAt` stays. */
  linkProject(
    id: string,
    source: GithubSource,
    baseline: readonly BaselineEntry[],
  ): Promise<ProjectMeta>;
  /** F-725: throws `linkProject`'s refusal for the stored project, if it has one. */
  checkLinkable(id: string): Promise<void>;
  renameProject(
    id: string,
    name: string,
    now: number,
  ): Promise<ProjectMeta | null>;
  /** How many files each project has, from the keys alone; paths under `.nf-builder/` (the layout) are left out and a project without files has no entry (F-714). */
  fileCounts(): Promise<ReadonlyMap<string, number>>;
  /** Sets `openedAt`. */
  touchProject(id: string, now: number): Promise<ProjectMeta | null>;
  deleteProject(id: string): Promise<void>;
  /** Writes every change and each touched project's `updatedAt` in one transaction; all or nothing. */
  saveFiles(changes: readonly FileChange[], now: number): Promise<void>;
  /** One remembered setting's stored value, or undefined (ADR 0117). */
  getSetting(key: string): Promise<unknown>;
  putSetting(key: string, value: unknown): Promise<void>;
  deleteSetting(key: string): Promise<void>;
  close(): void;
}

function assertLinkable(
  meta: ProjectMeta | undefined,
): asserts meta is ProjectMeta {
  if (!meta) throw new Error(LINK_REFUSALS.deleted);
  if (meta.source?.kind === "github") throw new Error(LINK_REFUSALS.linked);
}

/** `MIGRATIONS[v]` upgrades a database from version `v - 1` to `v`. A shipped step is never edited. */
export const MIGRATIONS: Record<
  number,
  (db: IDBDatabase, tx: IDBTransaction) => void
> = {
  1: (db) => {
    db.createObjectStore("projects", { keyPath: "id" });
    db.createObjectStore("files", { keyPath: ["projectId", "path"] });
  },
  // v1 records are valid v2 records: the step copies nothing. It refuses a store that holds anything but text, which
  // only a newer build could have written, and the aborted upgrade leaves v1 untouched (ADR 0089).
  2: (_db, tx) => {
    const cursor = tx.objectStore("files").openCursor();
    cursor.onsuccess = () => {
      const at = cursor.result;
      if (!at) return;
      if (typeof (at.value as { text?: unknown }).text !== "string") {
        tx.abort();
        return;
      }
      at.continue();
    };
  },
  // v2 records are valid v3 records: the step copies nothing (ADR 0117).
  3: (db) => {
    db.createObjectStore("settings", { keyPath: "key" });
    db.createObjectStore("baselines", { keyPath: ["projectId", "path"] });
  },
};

export interface OpenOptions {
  /** Reports an upgrade that waits for other tabs to close. */
  onBlocked?: (message: string) => void;
  /** For tests only: open at an older version. */
  version?: number;
  /** For tests only: replace the migration steps. */
  migrations?: typeof MIGRATIONS;
}

const req = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/** Settles when the transaction commits; rejects when it aborts. */
const done = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    // a failed request aborts the transaction, which carries that request's error
    tx.onabort = () =>
      reject(tx.error ?? new DOMException("Transaction aborted", "AbortError"));
  });

/** Every key of one project's files: `[id, path]` sorts below `[id, []]` because arrays sort after strings. */
const filesOf = (id: string) => IDBKeyRange.bound([id], [id, []]);

const WITH_BASELINES = ["projects", "files", "baselines"];

export async function openProjectDb(
  factory: IDBFactory,
  onClosed?: (reason: string) => void,
  options: OpenOptions = {},
): Promise<ProjectDb> {
  const version = options.version ?? DB_VERSION;
  const migrations = options.migrations ?? MIGRATIONS;
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open(DB_NAME, version);
    request.onupgradeneeded = (event) => {
      const tx = request.transaction;
      for (let v = event.oldVersion + 1; v <= version; v += 1) {
        const step = migrations[v];
        if (!step || !tx) throw new Error(`No migration to version ${v}.`);
        step(request.result, tx);
      }
    };
    request.onerror = () => {
      const error = request.error;
      reject(
        error?.name === "VersionError" ? new StorageVersionError() : error,
      );
    };
    // the upgrade waits for the other connections to close: report it and keep waiting
    request.onblocked = () => options.onBlocked?.(BLOCKED_MESSAGE);
    request.onsuccess = () => resolve(request.result);
  });
  db.onclose = () =>
    onClosed?.(
      "The project database closed (site data cleared or storage evicted). Reload this page.",
    );
  db.onversionchange = () => {
    db.close();
    onClosed?.("nf-builder was updated in another tab. Reload this page.");
  };

  const readMeta = (tx: IDBTransaction, id: string) =>
    req<ProjectMeta | undefined>(tx.objectStore("projects").get(id));

  /** Runs `body` in one readwrite transaction over `stores`; a throw aborts it, so nothing is written. */
  const write = async (
    body: (tx: IDBTransaction) => Promise<void> | void,
    stores: string[] = ["projects", "files"],
  ): Promise<void> => {
    const tx = db.transaction(stores, "readwrite");
    const committed = done(tx);
    try {
      await body(tx);
    } catch (error) {
      committed.catch(() => undefined);
      try {
        tx.abort();
      } catch {
        // already aborted by a failed request
      }
      throw error;
    }
    await committed;
  };

  const update = async (
    id: string,
    change: (meta: ProjectMeta) => ProjectMeta,
  ): Promise<ProjectMeta | null> => {
    const tx = db.transaction("projects", "readwrite");
    const committed = done(tx);
    const meta = await readMeta(tx, id);
    if (!meta) {
      tx.abort();
      await committed.catch(() => undefined);
      return null;
    }
    const next = change(meta);
    tx.objectStore("projects").put(next);
    await committed;
    return next;
  };

  const insert = (
    list: readonly {
      meta: ProjectMeta;
      files: readonly StoredFile[];
      baseline?: readonly BaselineEntry[];
    }[],
  ): Promise<void> =>
    write(
      (tx) => {
        for (const { meta, files, baseline } of list) {
          tx.objectStore("projects").add(meta);
          for (const f of files)
            tx.objectStore("files").put({ projectId: meta.id, ...f });
          for (const e of baseline ?? [])
            tx.objectStore("baselines").put({ projectId: meta.id, ...e });
        }
      },
      list.some((l) => l.baseline?.length) ? WITH_BASELINES : undefined,
    );

  const baselineOf = async (
    tx: IDBTransaction,
    id: string,
  ): Promise<BaselineEntry[]> =>
    (
      await req<(BaselineEntry & { projectId: string })[]>(
        tx.objectStore("baselines").getAll(filesOf(id)),
      )
    ).map(({ path, sha, mode }) => ({ path, sha, mode }));

  return {
    async listProjects() {
      const tx = db.transaction("projects");
      const all = await req<ProjectMeta[]>(tx.objectStore("projects").getAll());
      return all.sort((a, b) => b.openedAt - a.openedAt);
    },

    async readProject(id) {
      const tx = db.transaction(["projects", "files"]);
      const project = await readMeta(tx, id);
      if (!project) return null;
      const stored = await req<
        { path: string; text?: string; bytes?: Uint8Array }[]
      >(tx.objectStore("files").getAll(filesOf(id)));
      return {
        project,
        files: stored.map(
          ({ path, text, bytes }): StoredFile =>
            bytes ? { path, bytes } : { path, text: text ?? "" },
        ),
      };
    },

    async readAllProjects() {
      const tx = db.transaction(["projects", "files", "baselines"]);
      const [projects, stored, baselines] = await Promise.all([
        req<ProjectMeta[]>(tx.objectStore("projects").getAll()),
        req<
          {
            projectId: string;
            path: string;
            text?: string;
            bytes?: Uint8Array;
          }[]
        >(tx.objectStore("files").getAll()),
        req<(BaselineEntry & { projectId: string })[]>(
          tx.objectStore("baselines").getAll(),
        ),
      ]);
      const baselineBy = new Map<string, BaselineEntry[]>();
      for (const { projectId, path, sha, mode } of baselines) {
        const entry = { path, sha, mode };
        const have = baselineBy.get(projectId);
        if (have) have.push(entry);
        else baselineBy.set(projectId, [entry]);
      }
      const byProject = new Map<string, StoredFile[]>();
      for (const { projectId, path, text, bytes } of stored) {
        const file: StoredFile = bytes
          ? { path, bytes }
          : { path, text: text ?? "" };
        const files = byProject.get(projectId);
        if (files) files.push(file);
        else byProject.set(projectId, [file]);
      }
      return projects
        .sort((a, b) => b.openedAt - a.openedAt)
        .map((project) => ({
          project,
          files: byProject.get(project.id) ?? [],
          baseline: baselineBy.get(project.id) ?? [],
        }));
    },

    async readBaseline(id) {
      return baselineOf(db.transaction("baselines"), id);
    },

    async adoptBaseline(id, sha, entries) {
      const tx = db.transaction(["projects", "baselines"], "readwrite");
      const committed = done(tx);
      const meta = await readMeta(tx, id);
      const have = await req<IDBValidKey[]>(
        tx.objectStore("baselines").getAllKeys(filesOf(id), 1),
      );
      if (
        !meta ||
        meta.source?.kind !== "github" ||
        meta.source.sha !== sha ||
        have.length > 0
      ) {
        tx.abort();
        await committed.catch(() => undefined);
        return false;
      }
      for (const e of entries)
        tx.objectStore("baselines").put({ projectId: id, ...e });
      await committed;
      return true;
    },

    async recordPush(id, push) {
      let next: ProjectMeta | undefined;
      await write(async (tx) => {
        const meta = await readMeta(tx, id);
        if (!meta) throw new Error("This project was deleted.");
        if (meta.source?.kind !== "github" || meta.source.sha !== push.from)
          throw new Error(
            "This project's GitHub source changed in another tab.",
          );
        next = {
          ...meta,
          source: {
            ...meta.source,
            sha: push.sha,
            ref: push.ref,
            pushed: true,
          },
        };
        tx.objectStore("projects").put(next);
        const baselines = tx.objectStore("baselines");
        for (const e of push.written) baselines.put({ projectId: id, ...e });
        for (const path of push.deleted) baselines.delete([id, path]);
        tx.commit?.();
      }, WITH_BASELINES);
      return next as ProjectMeta;
    },

    async linkProject(id, source, baseline) {
      let next: ProjectMeta | undefined;
      await write(async (tx) => {
        const meta = await readMeta(tx, id);
        assertLinkable(meta);
        next = { ...meta, source };
        tx.objectStore("projects").put(next);
        const baselines = tx.objectStore("baselines");
        baselines.delete(filesOf(id));
        for (const e of baseline) baselines.put({ projectId: id, ...e });
        tx.commit?.();
      }, WITH_BASELINES);
      return next as ProjectMeta;
    },

    async checkLinkable(id) {
      assertLinkable(await readMeta(db.transaction("projects"), id));
    },

    async fileCounts() {
      const tx = db.transaction("files");
      const keys = await req<IDBValidKey[]>(
        tx.objectStore("files").getAllKeys(),
      );
      const counts = new Map<string, number>();
      for (const key of keys) {
        const [projectId, path] = key as [string, string];
        if (path.startsWith(".nf-builder/")) continue;
        counts.set(projectId, (counts.get(projectId) ?? 0) + 1);
      }
      return counts;
    },

    createProject: (meta, files, baseline) =>
      insert([{ meta, files, baseline }]),

    createProjects: (list) => insert(list),

    renameProject: (id, name, now) =>
      update(id, (m) => ({ ...m, name, updatedAt: now })),

    touchProject: (id, now) => update(id, (m) => ({ ...m, openedAt: now })),

    deleteProject: (id) =>
      write((tx) => {
        tx.objectStore("projects").delete(id);
        tx.objectStore("files").delete(filesOf(id));
        tx.objectStore("baselines").delete(filesOf(id));
      }, WITH_BASELINES),

    async saveFiles(changes, now) {
      if (changes.length === 0) return;
      await write(async (tx) => {
        // every request is issued before anything is awaited, so a page that is closing gets them into the transaction
        const files = tx.objectStore("files");
        for (const c of changes) {
          if (c.bytes)
            files.put({
              projectId: c.projectId,
              path: c.path,
              bytes: c.bytes,
            });
          else if (c.text === null) files.delete([c.projectId, c.path]);
          else
            files.put({ projectId: c.projectId, path: c.path, text: c.text });
        }
        const ids = [...new Set(changes.map((c) => c.projectId))];
        const metas = await Promise.all(ids.map((id) => readMeta(tx, id)));
        if (metas.some((m) => !m))
          throw new Error("This project was deleted in another tab.");
        for (const meta of metas)
          if (meta) tx.objectStore("projects").put({ ...meta, updatedAt: now });
        tx.commit?.();
      });
    },

    async getSetting(key) {
      const tx = db.transaction("settings");
      const record = await req<{ key: string; value: unknown } | undefined>(
        tx.objectStore("settings").get(key),
      );
      return record?.value;
    },

    async putSetting(key, value) {
      const tx = db.transaction("settings", "readwrite");
      const committed = done(tx);
      tx.objectStore("settings").put({ key, value });
      await committed;
    },

    async deleteSetting(key) {
      const tx = db.transaction("settings", "readwrite");
      const committed = done(tx);
      tx.objectStore("settings").delete(key);
      await committed;
    },

    close: () => db.close(),
  };
}
