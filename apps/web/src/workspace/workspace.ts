// The workspace (F-202): projects in IndexedDB on top of the engine service. It runs in the worker, with no Comlink, so it
// also runs in Node. One queue serialises everything that opens, changes or removes a project, so the project id a change
// is saved under is always the project the engine applied it to. `palette`, `project`, `diagnostics`, and
// `details`, `declarationForm`, `formAt`, `parseDeclaration`, `formatDeclaration`, `declarationText`, `configView`, `schemaView`, `schemaKind`, `configSchema`, `readFile` and `history` pass straight through; `undo` and `redo` are changes like `apply`, so they are autosaved
// (F-209). Nothing here assumes a top-level page (ADR 0044): an unavailable database becomes a status, not a crash.
import {
  type EngineApi,
  type EngineRefusal,
  type FileText,
  installedPackVersions,
  isManagedPath,
  LAYOUT_PATH,
  type LayoutChange,
  type MetroSvgChange,
  type ProjectChange,
  type ProjectFile,
  planAdd,
  projectTreeOf,
  templateFiles,
} from "@nf-builder/engine";
import {
  type BaselineEntry,
  changeCount,
  diffBaseline,
  newFileMode,
  storedBytes,
  validBaseline,
} from "@nf-builder/sources";
import { createAutosaver, type Timer } from "./autosave";
import { backupMeta, backupStatsOf, planRestore } from "./backup";
import { createBlobShaCache } from "./blob-shas";
import { createImportStager } from "./import-stage";
import type { ProjectDb } from "./project-db";
import { normaliseProjectName } from "./project-name";
import { parseSetting } from "./settings";
import {
  type AddChoice,
  type AddPreviewResult,
  type BackupExportResult,
  type ExportResult,
  type ImportedProject,
  type ImportProject,
  INITIAL_STATUS,
  type NewProject,
  type OpenedProject,
  type ProjectChanges,
  type ProjectMeta,
  type ProjectSource,
  type PushFile,
  type PushPlan,
  type RestoredBackup,
  type WorkspaceApi,
  type WorkspaceStatus,
} from "./types";

interface WorkspaceOptions {
  readonly engine: EngineApi;
  /** `onClosed` reports a connection that closed later (another tab upgraded the database). */
  readonly openDb: (
    onClosed: (reason: string) => void,
    /** Reports an upgrade that waits for other tabs to close (F-407, ADR 0089). */
    onBlocked: (message: string) => void,
  ) => Promise<ProjectDb>;
  readonly now?: () => number;
  readonly newId?: () => string;
  readonly timer?: Timer;
  /** Git blob SHA of some bytes; for tests that count hashing (F-408). Default: `gitBlobSha`. */
  readonly hash?: (bytes: Uint8Array) => Promise<string>;
  /** Loads the zip writer; the default is a dynamic import, so it is a separate worker chunk (F-404). */
  readonly loadExport?: () => Promise<
    typeof import("@nf-builder/sources/export")
  >;
}

/** `crypto.randomUUID` exists only in secure contexts, and a frame inside an insecure page isn't one (ADR 0044). */
export function randomId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Replaced and conflicting paths listed for a preview (UX-61 style cap). */
const LIST_MAX = 100;

const NOTHING_TO_ADD =
  "Nothing to add: every file was skipped or clashes with the project.";

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export function createWorkspace(options: WorkspaceOptions): WorkspaceApi {
  const { engine } = options;
  const now = options.now ?? (() => Date.now());
  const newId = options.newId ?? randomId;
  const importer = createImportStager();
  const shas = createBlobShaCache(options.hash);
  const loadExport =
    options.loadExport ?? (() => import("@nf-builder/sources/export"));

  let db: ProjectDb | null = null;
  let currentId: string | null = null;
  let listener: ((status: WorkspaceStatus) => void) | undefined;
  let status = INITIAL_STATUS;

  const push = (patch: Partial<WorkspaceStatus>) => {
    status = { ...status, ...patch, seq: status.seq + 1 };
    try {
      // across Comlink the listener returns a promise; a dead listener must not break the workspace
      Promise.resolve(listener?.(status)).catch(() => undefined);
    } catch {
      // ignored for the same reason
    }
  };

  const needDb = (): ProjectDb => {
    if (!db)
      throw new Error(
        status.storageError ?? "Projects can't be stored in this browser.",
      );
    return db;
  };

  const autosaver = createAutosaver({
    timer: options.timer,
    write: (changes) => needDb().saveFiles(changes, now()),
    onState: (save) => push({ save }),
  });

  const ready: Promise<void> = options
    .openDb(
      (reason) => {
        db = null;
        push({ storage: "unavailable", storageError: reason });
      },
      (blocked) => push({ storageError: blocked }),
    )
    .then(async (opened) => {
      db = opened;
      push({
        storage: "ready",
        storageError: null,
        projects: await opened.listProjects(),
      });
    })
    .catch((error: unknown) => {
      push({ storage: "unavailable", storageError: message(error) });
    });
  const refresh = async () => push({ projects: await needDb().listProjects() });

  let tail: Promise<unknown> = Promise.resolve();
  /** Runs `fn` after every earlier queued call has settled and the database has opened (or failed to). */
  const serial = <T>(fn: () => Promise<T> | T): Promise<T> => {
    const result = tail.then(() => ready).then(fn);
    tail = result.catch(() => undefined);
    return result;
  };

  /** The result with each binary file's bytes replaced by `binary: true`: the bytes never reach the page (AR-30, ADR 0089). */
  const withoutBytes = <R extends { readonly files: readonly FileText[] }>(
    result: R,
  ): R =>
    result.files.some((f) => f.bytes)
      ? ({
          ...result,
          files: result.files.map(({ bytes, ...file }) =>
            bytes ? { ...file, binary: true as const } : file,
          ),
        } as R)
      : result;

  /** A change that is recorded for autosave when it succeeds; a refusal has no `files`. */
  const change = <
    R extends ProjectChange | LayoutChange | MetroSvgChange | EngineRefusal,
  >(
    call: () => Promise<R>,
  ): Promise<R> =>
    serial(async () => {
      const result = await call();
      if (!("files" in result)) return result;
      shas.open.forget(result.files.map((f) => f.path));
      if (currentId) autosaver.record(currentId, result.files);
      return withoutBytes(result) as R;
    });

  const invalid = (text: string, revision: number | null): EngineRefusal => ({
    ok: false,
    revision,
    code: "invalid",
    message: text,
    path: null,
    problems: [],
  });

  /** The files a staged import would write into `choice.folder`, planned against the open project (F-210). */
  const planFor = async (choice: AddChoice) => {
    const listed = await engine.listFiles();
    if ("ok" in listed) return listed;
    const chosen = await importer.files(choice.id, choice.ignore, {
      keepFolder: choice.keepFolder,
    });
    if (!chosen.ok) return { chosen, listed };
    const plan = planAdd({
      paths: chosen.files.map((f) => f.path),
      folder: choice.folder,
      tree: projectTreeOf(listed.files.map((f) => f.path)),
      registry: listed.registry,
    });
    return { chosen, listed, plan };
  };

  /** The local blob SHA of every file of a project: the open one from the engine, others from storage (F-408). */
  const localShas = async (
    meta: ProjectMeta,
  ): Promise<ReadonlyMap<string, string> | null> => {
    const store = needDb();
    if (currentId === meta.id) {
      const listed = await engine.listFiles();
      if (!("ok" in listed)) {
        const out = new Map<string, string>();
        for (const { path, binary } of listed.files) {
          const sha = await shas.open.sha(path, async () => {
            if (binary) return engine.readBytes(path);
            const text = await engine.readFile(path);
            return text === null ? null : storedBytes({ text });
          });
          if (sha !== null) out.set(path, sha);
        }
        return out;
      }
    }
    const stored = await store.readProject(meta.id);
    if (!stored) return null;
    return shas.stored(meta.id, stored.project.updatedAt, stored.files);
  };

  const metaOf = (id: string): ProjectMeta | undefined =>
    status.current?.id === id
      ? status.current
      : status.projects.find((p) => p.id === id);

  /** Changes against a stored baseline; `null` baseline entries means none (F-408). */
  const changesOf = async (id: string): Promise<ProjectChanges> => {
    const meta = metaOf(id);
    if (!meta) throw new Error("That project no longer exists.");
    const { source } = meta;
    if (source?.kind !== "github") return { kind: "not-linked" };
    const baseline = await needDb().readBaseline(id);
    if (baseline.length === 0) return { kind: "no-baseline", source };
    const local = await localShas(meta);
    if (local === null) throw new Error("That project no longer exists.");
    const changes = diffBaseline(local, baseline);
    const shaOfPath = new Map(baseline.map((e) => [e.path, e.sha]));
    const baselineShas: Record<string, string> = {};
    for (const path of [...changes.modified, ...changes.deleted]) {
      const sha = shaOfPath.get(path);
      if (sha !== undefined) baselineShas[path] = sha;
    }
    return {
      kind: "ok",
      source,
      changes,
      baselineShas,
      count: changeCount(changes),
    };
  };

  const flushAll = async () => (db ? autosaver.flush() : status.save);

  return {
    backupStats: () =>
      serial(async () => {
        const { IMPORT_LIMITS } = await import("@nf-builder/sources/import");
        return backupStatsOf(await needDb().readAllProjects(), IMPORT_LIMITS);
      }),

    exportAll: () =>
      serial(async (): Promise<BackupExportResult | EngineRefusal> => {
        const store = needDb();
        // the open project's edits may still be waiting for autosave; a backup without them would lose them
        const saved = await flushAll();
        if (saved.status === "failed")
          return invalid(
            `The open project couldn't be saved: ${saved.error ?? "unknown error"}`,
            null,
          );
        const all = await store.readAllProjects();
        if (all.length === 0) return invalid("No projects to export.", null);
        const { zipBackup, backupFileName } = await loadExport();
        const time = new Date(now());
        const { bytes, files } = zipBackup(
          all.map(({ project, files, baseline }) => ({
            meta: backupMeta(project, baseline),
            files,
          })),
          { now: time },
        );
        return {
          ok: true,
          fileName: backupFileName(time),
          bytes,
          projects: all.length,
          files,
        };
      }),

    restoreBackup: (id) =>
      serial(async (): Promise<RestoredBackup> => {
        const store = needDb();
        const read = await importer.backup(id);
        if (read === null) throw new Error("This zip isn't a backup.");
        if ("ok" in read) throw new Error(read.message);
        const { list, report } = planRestore(read, {
          installed: installedPackVersions(),
          newId,
        });
        if (list.length === 0)
          throw new Error(
            "Nothing to restore: no project in this backup can be restored.",
          );
        await store.createProjects(list);
        importer.discard(id);
        await refresh();
        return report;
      }),

    exportProject: (exportOptions) =>
      serial(async (): Promise<ExportResult | EngineRefusal> => {
        const listed = await engine.listFiles();
        if ("ok" in listed) return listed;
        const entries: ProjectFile[] = [];
        for (const { path, binary } of listed.files) {
          if (path === LAYOUT_PATH && !exportOptions.layout) continue;
          if (binary) {
            const bytes = await engine.readBytes(path);
            if (bytes !== null) entries.push({ path, bytes });
            continue;
          }
          const text = await engine.readFile(path);
          if (text !== null) entries.push({ path, text });
        }
        if (entries.length === 0)
          return invalid("Nothing to export.", listed.revision);
        const { exportFileName, exportSlug, zipProject } = await loadExport();
        const name = status.current?.name ?? "";
        return {
          ok: true,
          fileName: exportFileName(name),
          bytes: zipProject(entries, { folder: exportSlug(name) }),
          files: entries.length,
          revision: listed.revision,
        };
      }),

    palette: (version) => engine.palette(version),
    templates: (version) => engine.templates(version),
    project: (path, workflow) => engine.project(path, workflow),
    diagnostics: () => engine.diagnostics(),
    details: (path, workflow, node) => engine.details(path, workflow, node),
    declarationForm: (path, workflow, node) =>
      engine.declarationForm(path, workflow, node),
    formAt: (at) => engine.formAt(at),
    migrationPreview: (request) => engine.migrationPreview(request),
    parseDeclaration: (request) => engine.parseDeclaration(request),
    formatDeclaration: (request) => engine.formatDeclaration(request),
    declarationText: (request) => engine.declarationText(request),
    draftDiagnostics: (request) => engine.draftDiagnostics(request),
    hover: (request) => engine.hover(request),
    outline: (path) => engine.outline(path),
    report: () => engine.report(),
    configView: (path) => engine.configView(path),
    schemaView: (path) => engine.schemaView(path),
    schemaKind: (path) => engine.schemaKind(path),
    moduleSpecView: (path) => engine.moduleSpecView(path),
    moduleSpecUpdatePreview: (path) => engine.moduleSpecUpdatePreview(path),
    docsPublishingPreview: () => engine.docsPublishingPreview(),
    metroPreview: () => engine.metroPreview(),
    configSchema: (version) => engine.configSchema(version),
    plugins: () => engine.plugins(),
    setPluginScopes: (scopes) => engine.setPluginScopes(scopes),
    readFile: (path) => engine.readFile(path),
    readBytes: (path) => engine.readBytes(path),
    listFiles: () => engine.listFiles(),
    connectionTargets: (request) => engine.connectionTargets(request),
    portDropPlan: (request) => engine.portDropPlan(request),
    freshName: (request) => engine.freshName(request),
    paletteAddPlan: (request) => engine.paletteAddPlan(request),
    registryModules: () => engine.registryModules(),
    registryInsertPlan: (request) => engine.registryInsertPlan(request),
    pipelineEntry: (request) => engine.pipelineEntry(request),
    pipelineReview: (request) => engine.pipelineReview(request),
    importPipelinePlan: (request) => engine.importPipelinePlan(request),
    includeCandidates: (request) => engine.includeCandidates(request),
    calleeWorkflow: (request) => engine.calleeWorkflow(request),
    callPath: (ref) => engine.callPath(ref),
    history: () => engine.history(),
    copy: (request) => engine.copy(request),
    clipboard: () => engine.clipboard(),
    planPaste: (request) => engine.planPaste(request),

    open: (request, onProgress) =>
      serial(async () => {
        await flushAll();
        currentId = null;
        shas.open.reset();
        push({ current: null, openError: null });
        return engine.open(request, onProgress);
      }),

    close: () =>
      serial(async () => {
        await flushAll();
        await engine.close();
        currentId = null;
        shas.open.reset();
        push({ current: null });
      }),

    writeFiles: (files) => change(() => engine.writeFiles(files)),
    apply: (command, revision, options) =>
      change(() => engine.apply(command, revision, options)),
    applyFix: (fix, revision, options) =>
      change(() => engine.applyFix(fix, revision, options)),
    undo: (revision, options) => change(() => engine.undo(revision, options)),
    redo: (revision) => change(() => engine.redo(revision)),
    applyPatches: (patches, revision) =>
      change(() => engine.applyPatches(patches, revision)),
    paste: (request, revision) => change(() => engine.paste(request, revision)),
    setLayout: (write) => change(() => engine.setLayout(write)),
    setMetroSvg: (write) => change(() => engine.setMetroSvg(write)),

    watch: async (next) => {
      listener = next;
      await ready;
      return status;
    },

    // Staging touches neither the database nor the open project, so it stays off the queue.
    stageZip: (file, name, options) => importer.stageZip(file, name, options),
    restageImport: (id, ignore) => importer.restage(id, ignore),
    discardImport: async (id) => importer.discard(id),
    stageFiles: (files) => importer.stageFiles(files),

    previewAdd: async (choice): Promise<AddPreviewResult> => {
      const staged = await importer.restage(choice.id, choice.ignore);
      if (!staged.ok) return staged;
      const planned = await planFor(choice);
      if ("ok" in planned) return planned;
      const { plan } = planned;
      return {
        ok: true,
        id: choice.id,
        summary: staged.summary,
        folder: choice.folder,
        adds: plan?.writes.length ?? 0,
        replaced: plan?.replaced.slice(0, LIST_MAX) ?? [],
        replacedCount: plan?.replaced.length ?? 0,
        conflicts: plan?.conflicts.slice(0, LIST_MAX) ?? [],
        conflictCount: plan?.conflicts.length ?? 0,
      };
    },

    addFiles: (choice) =>
      change(async () => {
        const planned = await planFor(choice);
        if ("ok" in planned) return planned;
        const { chosen, listed, plan } = planned;
        if (!chosen.ok) return invalid(chosen.message, listed.revision);
        if (!plan || plan.writes.length === 0)
          return invalid(NOTHING_TO_ADD, listed.revision);
        const text = new Map(chosen.files.map((f) => [f.path, f.text]));
        const result = await engine.writeFiles(
          plan.writes.map((w) => ({
            path: w.to,
            text: text.get(w.from) as string,
          })),
        );
        if ("files" in result) importer.discard(choice.id);
        return result;
      }),

    createProject: (input: NewProject) =>
      serial(async (): Promise<ProjectMeta> => {
        const store = needDb();
        const name = normaliseProjectName(input.name);
        if (name === null)
          throw new Error("A project name needs 1 to 100 characters.");
        if (!installedPackVersions().includes(input.languageVersion))
          throw new Error(`No language pack for ${input.languageVersion}.`);
        if (input.template !== undefined && input.files.length > 0)
          throw new Error("A template can't be combined with files.");
        if (
          input.import !== undefined &&
          (input.template !== undefined || input.files.length > 0)
        )
          throw new Error(
            "An import can't be combined with a template or files.",
          );
        if (input.import !== undefined && input.publishDocs === true)
          throw new Error("Publish docs can't be combined with an import.");
        if (input.import !== undefined && input.metroMap === true)
          throw new Error("A metro map can't be added during an import.");
        if (
          input.github !== undefined &&
          (input.import !== undefined ||
            input.files.length > 0 ||
            input.template === undefined)
        )
          throw new Error(
            "A repository link needs a template, with no import or files.",
          );
        let files = input.files;
        let source: ProjectSource | undefined;
        let baseline: BaselineEntry[] | undefined;
        if (input.import !== undefined) {
          const staged = await importer.backup(input.import.id);
          if (staged !== null && !("ok" in staged))
            throw new Error("This zip is a backup. Restore it instead.");
          const chosen = await importer.files(
            input.import.id,
            input.import.ignore,
          );
          if (!chosen.ok) throw new Error(chosen.message);
          files = chosen.files;
          source = chosen.source;
        } else if (input.template !== undefined)
          files = await templateFiles(
            input.languageVersion,
            input.template,
            undefined,
            {
              publishDocs: input.publishDocs === true,
              metroMap: input.metroMap === true,
            },
          );
        if (input.github !== undefined) {
          const link = input.github.source;
          if (
            link.kind !== "github" ||
            !/^[0-9a-f]{40}$/.test(link.sha) ||
            link.repo === ""
          )
            throw new Error("The repository link's source is not valid.");
          const valid = validBaseline(input.github.baseline);
          if (valid === null)
            throw new Error("The repository link's baseline is not valid.");
          const created = new Set(files.map((f) => f.path));
          baseline = valid.filter((e) => created.has(e.path));
          if (baseline.length === 0)
            throw new Error(
              "The new repository shares no file with the project.",
            );
          source = {
            kind: "github",
            repo: link.repo,
            ref: link.ref,
            sha: link.sha,
          };
        }
        const time = now();
        const meta: ProjectMeta = {
          id: newId(),
          name,
          languageVersion: input.languageVersion,
          createdAt: time,
          updatedAt: time,
          openedAt: time,
          ...(source === undefined ? {} : { source }),
        };
        await store.createProject(meta, files, baseline);
        if (input.import !== undefined) importer.discard(input.import.id);
        await refresh();
        return meta;
      }),

    importProject: (input: ImportProject) =>
      serial(async (): Promise<ImportedProject> => {
        const store = needDb();
        const name = normaliseProjectName(input.name);
        if (name === null)
          throw new Error("A project name needs 1 to 100 characters.");
        if (!installedPackVersions().includes(input.languageVersion))
          throw new Error(`No language pack for ${input.languageVersion}.`);
        const { source } = input;
        if (
          source.kind !== "github" ||
          !/^[0-9a-f]{40}$/.test(source.sha) ||
          source.repo === ""
        )
          throw new Error("The import's source is not valid.");
        // loaded on first use, so the unzip code stays out of the worker's main chunk (import-stage.ts)
        const { binaryByName, decodeText, entryPath, IMPORT_LIMITS } =
          await import("@nf-builder/sources/import");
        // IO-12 again here: the worker doesn't trust the main thread's plan
        if (input.files.length > IMPORT_LIMITS.maxEntries)
          throw new Error("The import has too many files (limit 20,000).");
        let total = 0;
        for (const f of input.files) {
          if (binaryByName(f.path)) {
            if (f.bytes.byteLength > IMPORT_LIMITS.maxBinaryFileBytes)
              throw new Error(
                `${f.path} is too large (limit 10 MB per binary file).`,
              );
          } else if (f.bytes.byteLength > IMPORT_LIMITS.maxTextFileBytes)
            throw new Error(`${f.path} is too large (limit 1 MB per file).`);
          total += f.bytes.byteLength;
        }
        if (total > IMPORT_LIMITS.maxTotalBytes)
          throw new Error("The import is too large (limit 200 MB in all).");
        const seen = new Set<string>();
        const files: ProjectFile[] = [];
        for (const f of input.files) {
          if (entryPath(f.path).kind !== "file" || seen.has(f.path))
            throw new Error(`${f.path} is not a unique, safe file path.`);
          seen.add(f.path);
          const data = new Uint8Array(f.bytes);
          const text =
            data.byteLength > IMPORT_LIMITS.maxTextFileBytes
              ? null
              : decodeText(data);
          // not text: kept as bytes (ADR 0089); nf-builder writes `.nf-builder/` itself, as text
          if (text !== null) files.push({ path: f.path, text });
          else if (isManagedPath(f.path))
            throw new Error(
              `${f.path} is a binary file under .nf-builder/, which nf-builder writes itself as text.`,
            );
          else files.push({ path: f.path, bytes: data });
        }
        const baseline = validBaseline(input.baseline);
        if (baseline === null || baseline.some((e) => !seen.has(e.path)))
          throw new Error("The import's baseline is not valid.");
        const time = now();
        const meta: ProjectMeta = {
          id: newId(),
          name,
          languageVersion: input.languageVersion,
          createdAt: time,
          updatedAt: time,
          openedAt: time,
          source,
        };
        await store.createProject(meta, files, baseline);
        await refresh();
        return { meta };
      }),

    openProject: (id) =>
      serial(async (): Promise<OpenedProject> => {
        const store = needDb();
        await autosaver.flush();
        const stored = await store.readProject(id);
        if (!stored) throw new Error("That project no longer exists.");
        currentId = null;
        shas.open.reset();
        push({
          current: null,
          openError: null,
          opening: { project: stored.project, progress: null },
        });
        try {
          const summary = await engine.open(
            { version: stored.project.languageVersion, files: stored.files },
            (progress) =>
              push({ opening: { project: stored.project, progress } }),
          );
          const touched =
            (await store.touchProject(id, now())) ?? stored.project;
          currentId = id;
          shas.open.reset();
          push({
            current: touched,
            opening: null,
            projects: await store.listProjects(),
          });
          return { summary, seq: status.seq };
        } catch (error) {
          await engine.close().catch(() => undefined);
          push({
            current: null,
            opening: null,
            openError: { project: stored.project, message: message(error) },
          });
          throw error;
        }
      }),

    renameProject: (id, name) =>
      serial(async (): Promise<ProjectMeta> => {
        const store = needDb();
        const clean = normaliseProjectName(name);
        if (clean === null)
          throw new Error("A project name needs 1 to 100 characters.");
        const renamed = await store.renameProject(id, clean, now());
        if (!renamed) throw new Error("That project no longer exists.");
        push({
          projects: await store.listProjects(),
          ...(currentId === id ? { current: renamed } : {}),
        });
        return renamed;
      }),

    deleteProject: (id) =>
      serial(async () => {
        const store = needDb();
        autosaver.discard(id);
        shas.drop(id);
        if (currentId === id) {
          await engine.close();
          currentId = null;
          shas.open.reset();
          push({ current: null });
        }
        await store.deleteProject(id);
        push({
          projects: await store.listProjects(),
          ...(status.openError?.project.id === id ? { openError: null } : {}),
        });
      }),

    changes: (id) => serial(() => changesOf(id)),

    changeCounts: () =>
      serial(async () => {
        const out: Record<string, number | null> = {};
        for (const meta of status.projects) {
          if (meta.source?.kind !== "github") continue;
          const result = await changesOf(meta.id);
          out[meta.id] = result.kind === "ok" ? result.count : null;
        }
        return out;
      }),

    adoptBaseline: (id, sha, entries) =>
      serial(async (): Promise<ProjectChanges> => {
        const meta = metaOf(id);
        if (!meta) throw new Error("That project no longer exists.");
        if (meta.source?.kind === "github" && meta.source.sha === sha) {
          const local = await localShas(meta);
          const kept: BaselineEntry[] = local
            ? entries.filter((e) => local.has(e.path))
            : [];
          const valid = validBaseline(kept);
          if (valid === null) throw new Error("The baseline is not valid.");
          if (valid.length > 0) await needDb().adoptBaseline(id, sha, valid);
        }
        return changesOf(id);
      }),

    pushPlan: (id) =>
      serial(async (): Promise<PushPlan | EngineRefusal> => {
        const store = needDb();
        const saved = await flushAll();
        if (saved.status === "failed")
          return invalid(
            `The project couldn't be saved: ${saved.error ?? "unknown error"}`,
            null,
          );
        const meta = metaOf(id);
        if (!meta || currentId !== id)
          return invalid("Open the project to push it.", null);
        const { source } = meta;
        if (source?.kind !== "github")
          return invalid("This project isn't linked to GitHub.", null);
        const baseline = await store.readBaseline(id);
        if (baseline.length === 0)
          return invalid("Check the project's changes first.", null);
        const local = await localShas(meta);
        if (local === null)
          return invalid("That project no longer exists.", null);
        const changes = diffBaseline(local, baseline);
        const modes = new Map(baseline.map((e) => [e.path, e.mode]));
        const listed = await engine.listFiles();
        const binary = new Set(
          "ok" in listed
            ? []
            : listed.files.filter((f) => f.binary).map((f) => f.path),
        );
        const paths = [
          ...changes.added,
          ...changes.modified,
          ...changes.managed
            .filter((m) => m.change !== "deleted")
            .map((m) => m.path),
        ];
        const files: PushFile[] = [];
        for (const path of paths) {
          const sha = local.get(path);
          if (sha === undefined) continue;
          const mode = modes.get(path) ?? newFileMode(path);
          if (binary.has(path)) {
            const bytes = await engine.readBytes(path);
            if (bytes === null) continue;
            files.push({ path, mode, sha, bytes });
          } else {
            const text = await engine.readFile(path);
            if (text === null) continue;
            files.push({ path, mode, sha, text });
          }
        }
        const deleted = [
          ...changes.deleted,
          ...changes.managed
            .filter((m) => m.change === "deleted")
            .map((m) => m.path),
        ];
        const deletedFiles = deleted.map((path) => ({
          path,
          mode: modes.get(path) ?? ("100644" as const),
        }));
        return { ok: true, source, changes, files, deleted, deletedFiles };
      }),

    recordPush: (id, recorded) =>
      serial(async (): Promise<ProjectMeta> => {
        const store = needDb();
        const next = await store.recordPush(id, recorded);
        push({
          projects: await store.listProjects(),
          ...(currentId === id ? { current: next } : {}),
        });
        return next;
      }),

    projectFileCounts: () =>
      serial(async () => Object.fromEntries(await needDb().fileCounts())),

    flush: () => serial(flushAll),

    // Behind `ready` only, not the queue: a long project open must not delay reading the token at start (ADR 0117).
    readSetting: async (key) => {
      await ready;
      if (!db) return null;
      return parseSetting(key, await db.getSetting(key));
    },
    writeSetting: async (key, value) => {
      await ready;
      await needDb().putSetting(key, value);
    },
    deleteSetting: async (key) => {
      await ready;
      if (db) await db.deleteSetting(key);
    },
  };
}
