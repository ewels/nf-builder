// The main-thread project store (F-202): it mirrors the workspace status pushed from the worker and runs the storage checks
// of IO-03. Nothing starts at import. Storage trouble (no API, a refusal, an unreachable worker) shows up as state, never
// as an exception, so the app also works in a cross-origin frame (ADR 0044).
import {
  installedPackVersions,
  type ProjectSummary,
  type UpdateMetroMap,
} from "@nf-builder/engine";
import { baselineFromTree, type ImportPlan } from "@nf-builder/sources";
import { type GithubClient, repoSlug } from "@nf-builder/sources/github";
import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";
import { canvasStore } from "../canvas/canvas-store";
import { getEngine } from "../engine/engine-client";
import { linkFor } from "../github/create-repo-flow";
import { download, githubClient, type Review } from "../import/github-import";
import type { ImportReport } from "../import/import-report-dialog";
import type { MetroSettingsChange } from "../metro/metro-settings";
import type { RegenerateOptions } from "../metro/regenerate-dialog";
import { requestPaletteView } from "../palette/use-palette-view";
import { isReadOnly, READ_ONLY_REFUSAL } from "../read-only/read-only-store";
import { toast } from "../ui/toast-store";
import {
  INITIAL_STATUS,
  type NewProjectLink,
  type ProjectMeta,
  type RestoredBackup,
  type WorkspaceApi,
  type WorkspaceStatus,
} from "../workspace/types";
import { downloadBytes } from "./download";
import type { NewProjectRequest, NewProjectRoute } from "./new-project-dialog";
import {
  nearQuota,
  requestPersistence,
  type StorageUsage,
  storageUsage,
} from "./storage-health";
import { requestTemplates } from "./templates";

/** The dialog that is open, if any; it lives here so the header can open it (F-203). */
export type ProjectDialog =
  | { readonly kind: "new"; readonly route: NewProjectRoute }
  | { readonly kind: "rename" }
  /** `id` names a stored project (the welcome page's bin); without it, the open project. */
  | { readonly kind: "delete"; readonly id?: string }
  | { readonly kind: "export" }
  | { readonly kind: "export-all" }
  | { readonly kind: "regenerate-metro" };

interface ProjectUiState {
  readonly dialog: ProjectDialog | null;
  /** True once `start` has loaded the stored projects (it opens none); before it the shell shows no welcome (F-319). */
  readonly started: boolean;
  /** The route the New project dialog was last on, for the header and the switcher to open it on again (F-319, UX-01). */
  readonly newRoute: NewProjectRoute;
  /** The element that had focus when the dialog was requested; focus returns to it on close (QA-10, WCAG 2.4.3). */
  readonly opener: HTMLElement | null;
  readonly status: WorkspaceStatus;
  /** Set while usage is at or above the warning fraction. */
  readonly storageWarning: StorageUsage | null;
  /** The last usage and quota the browser reported, below the warning fraction too; null when it can't say (F-714, IO-03). */
  readonly storageUsage: StorageUsage | null;
  /** Set by `closeProject`: the welcome page moves focus to its heading once, then clears it (F-714, UX-20). */
  readonly welcomeFocus: boolean;
  /** The number of files in each stored project, from the last `loadFileCounts`; null until loaded (F-714, UX-60). */
  readonly fileCounts: Readonly<Record<string, number>> | null;
  /** Whether the browser granted persistent storage: null until asked or when unsupported, false when refused. */
  readonly persisted: boolean | null;
  /** The report of the last GitHub import, shown once and then dropped (session-only, F-401). */
  readonly importReport: ImportReport | null;
  /** The report of the last backup restore, shown once and then dropped (session-only, F-406). */
  readonly backupReport: RestoredBackup | null;
}

/** What a GitHub import needs once the user has reviewed the repository. */
export interface GithubImportRun {
  readonly name: string;
  readonly languageVersion: string;
  readonly review: Review;
  readonly plan: ImportPlan;
}

interface ProjectActions {
  start(): Promise<void>;
  /** Creates and opens the project; resolves to its id, or to null when `signal` aborted while the new repository was being read: nothing is stored then (F-413). */
  create(
    request: NewProjectRequest,
    signal?: AbortSignal,
  ): Promise<string | null>;
  showDialog(dialog: ProjectDialog): void;
  /** The New project dialog moved to this route. */
  setNewRoute(route: NewProjectRoute): void;
  closeDialog(): void;
  open(id: string): Promise<void>;
  /** Flushes pending edits and closes the open project, which shows the welcome page; reloads the file counts and the usage (F-714, UX-60). */
  closeProject(): Promise<void>;
  /** The welcome page took the focus it was asked to take. */
  clearWelcomeFocus(): void;
  /** Reads each stored project's file count from the worker; a failure keeps the counts already shown. */
  loadFileCounts(): Promise<void>;
  /** Reads the storage usage again (F-714, IO-03). */
  checkStorage(): Promise<void>;
  rename(id: string, name: string): Promise<void>;
  remove(id: string): Promise<void>;
  /** Downloads the planned files, stores the project with its source, opens it and builds the report (F-401). */
  importGithub(
    run: GithubImportRun,
    o: { signal: AbortSignal; onProgress(done: number, total: number): void },
  ): Promise<void>;
  closeImportReport(): void;
  /** Restores the staged backup as new projects, opens the most recently opened one when nothing is open, and builds the report (F-406, IO-04). */
  restoreBackup(id: string): Promise<void>;
  closeBackupReport(): void;
  /** Flushes pending code edits, zips the project and downloads it; throws the refusal's message (F-404, IO-20). */
  exportProject(layout: boolean): Promise<void>;
  /** Flushes pending code edits, then adds the docs files and the README section as one undo step labelled "Add docs publishing"; throws the refusal's message (F-606, FI-43). */
  addDocsPublishing(): Promise<void>;
  /** Flushes pending code edits, then adds assets/metro_map.mmd, `manifest.diagram` and the README embed as one undo step labelled "Add metro map"; `title` becomes manifest.name when it differs and `readme` false leaves README.md alone; throws the refusal's message (F-607, FI-50, F-712). */
  addMetroMap(options?: {
    readonly title?: string;
    readonly readme?: boolean;
  }): Promise<void>;
  /**
   * The same for replacing a map with the generated one, labelled "Regenerate metro map" (F-607, FI-52), or "Replace
   * metro map" for one nf-builder didn't make; `replaceSvg` removes the user's own SVG in the same step (F-724).
   */
  regenerateMetroMap(options?: RegenerateOptions): Promise<void>;
  /** Changes settings of the builder's metro map as one undo step, with no toast; throws the refusal's message (F-723, FI-55). */
  updateMetroMap(change: MetroSettingsChange): Promise<void>;
  /** Flushes pending code edits, zips every stored project into one backup and downloads it; throws the refusal's message (F-406, IO-04). */
  exportAll(): Promise<void>;
}

export interface ProjectStoreDeps {
  readonly workspace: () => WorkspaceApi;
  readonly github: () => GithubClient;
  readonly palette: (version: string) => Promise<unknown>;
  /** The template list, requested up front like the palette so the New project dialog finds it ready (F-203). */
  readonly templates: (version: string) => Promise<unknown>;
  readonly storage: () => StorageManager | undefined;
  /** Whether the app is read-only (F-703, UX-04); create, rename, delete and GitHub import are refused then. Default: the page's mode. */
  readonly readOnly?: () => boolean;
  /** Waits between reads of a repository that was just created; default: a timer (F-413). */
  readonly sleep?: (ms: number) => Promise<void>;
  /** Saves bytes as a file; default: a download link (F-404). */
  readonly download?: (bytes: Uint8Array, fileName: string) => void;
  /** Applies Code-view text that is still pending; default: the canvas store's (F-404). */
  readonly flushEdits?: () => Promise<void>;
  readonly languageVersion: string | undefined;
  /** The canvas (F-205): shown every project the worker opens, and told when the stored project is gone. */
  readonly canvas: {
    show(summary: ProjectSummary): Promise<void>;
    projectGone(): void;
  };
}

/** The open project's report, or the reason it couldn't be made (F-401, UX-61). */
async function projectReport(
  workspace: WorkspaceApi,
): Promise<ImportReport["project"]> {
  try {
    const report = await workspace.report();
    return "ok" in report ? { error: report.message } : report;
  } catch (failure) {
    return {
      error: failure instanceof Error ? failure.message : String(failure),
    };
  }
}

export function createProjectStore(
  deps: ProjectStoreDeps,
): StoreApi<ProjectUiState & ProjectActions> {
  const readOnly = deps.readOnly ?? isReadOnly;
  const refuseWhenReadOnly = (): void => {
    if (readOnly()) throw new Error(READ_ONLY_REFUSAL);
  };
  const storage = (): StorageManager | undefined => {
    try {
      return deps.storage();
    } catch {
      return undefined; // reading navigator.storage can throw in a sandboxed frame
    }
  };

  return createStore<ProjectUiState & ProjectActions>()((set, get) => {
    let checks = 0;
    let newest = 0; // the highest status `seq` applied or reported by an open
    const checkUsage = async () => {
      const id = ++checks;
      const usage = await storageUsage(storage());
      if (id === checks)
        set({
          storageUsage: usage,
          storageWarning: nearQuota(usage) ? usage : null,
        });
    };
    const askPersistence = async () => {
      const granted = await requestPersistence(storage());
      if (granted !== null) set({ persisted: granted });
    };
    const applyMetro = async (
      command:
        | { kind: "addMetroMap"; title?: string; readme?: boolean }
        | { kind: "regenerateMetroMap"; replaceSvg?: boolean }
        | UpdateMetroMap,
      done?: { readonly text: string; readonly key: string },
      options?: { readonly label: string },
    ) => {
      refuseWhenReadOnly();
      const before = canvasStore.getState();
      if (before.summary === null) throw new Error("No project is open.");
      const session = before.session;
      await (deps.flushEdits ?? (() => canvasStore.getState().flushEdits()))();
      const outcome = await canvasStore
        .getState()
        .apply(command, session, options);
      if (!outcome.ok) throw new Error(outcome.message);
      if (done) toast({ ...done, tone: "success" });
    };
    const onStatus = (status: WorkspaceStatus) => {
      if (status.seq < newest) return; // overtaken: an older push arriving after a newer one
      newest = status.seq;
      const savedNow =
        get().status.save.status === "saving" && status.save.status === "saved";
      const failedNow =
        get().status.save.status !== "failed" &&
        status.save.status === "failed";
      set({ status });
      // autosave says nothing when it works (the header does); a failure is an error toast (F-319, UX-05)
      if (failedNow)
        toast({
          text: `Couldn't save the project${status.save.error ? `: ${status.save.error}` : "."}`,
          tone: "error",
          key: "save-failed",
        });
      // a status sent while a project opens can arrive after that open's summary; it must not clear the canvas
      if (status.current === null && status.opening === null)
        deps.canvas.projectGone();
      if (savedNow) {
        void askPersistence();
        void checkUsage();
      }
    };

    /** Opens a stored project in the worker, then shows it on the canvas. */
    const openAndShow = async (id: string) => {
      const { summary, seq } = await deps.workspace().openProject(id);
      // the reply is newer than any status pushed before it, even one still on its way
      newest = Math.max(newest, seq);
      void deps.canvas.show(summary).catch(() => undefined);
    };

    return {
      dialog: null,
      started: false,
      newRoute: "blank",
      opener: null,
      status: INITIAL_STATUS,
      storageWarning: null,
      storageUsage: null,
      welcomeFocus: false,
      fileCounts: null,
      persisted: null,
      importReport: null,
      backupReport: null,

      async start() {
        try {
          // the palette request goes first: the worker's queue is serial and a long open would delay it (ADR 0029)
          if (deps.languageVersion !== undefined)
            void deps.palette(deps.languageVersion).catch(() => undefined);
          if (deps.languageVersion !== undefined)
            void deps.templates(deps.languageVersion).catch(() => undefined);
          const workspace = deps.workspace();
          const initial = await workspace.watch(onStatus);
          if (initial.seq >= newest) {
            newest = initial.seq;
            set({ status: initial });
          }
          void checkUsage();
        } catch (error) {
          set({
            status: {
              ...get().status,
              storage: "unavailable",
              storageError:
                error instanceof Error ? error.message : String(error),
            },
          });
        } finally {
          set({ started: true });
        }
      },

      showDialog(dialog) {
        // read before the dialog mounts: its own effects move focus into it
        const active =
          typeof document === "undefined" ? null : document.activeElement;
        set({
          dialog,
          newRoute: dialog.kind === "new" ? dialog.route : get().newRoute,
          opener:
            typeof HTMLElement !== "undefined" && active instanceof HTMLElement
              ? active
              : null,
        });
      },

      setNewRoute(route) {
        set({ newRoute: route });
      },

      closeDialog() {
        set({ dialog: null });
      },

      async create(request, signal) {
        refuseWhenReadOnly();
        const workspace = deps.workspace();
        // read before storing anything, so the source and the baseline land in the one transaction (ADR 0125 point 2)
        let github: NewProjectLink | undefined;
        if (request.github !== undefined) {
          try {
            github = await linkFor(deps.github(), request.github, {
              sleep: deps.sleep,
              signal,
            });
          } catch (error) {
            if (signal?.aborted === true) return null;
            throw error;
          }
          // the dialog closed during the read: store nothing, open nothing
          if (signal?.aborted === true) return null;
        }
        const meta = await workspace.createProject({
          ...(github === undefined ? {} : { github }),
          name: request.name,
          languageVersion: request.languageVersion,
          files: [],
          template: request.template,
          import: request.import,
          publishDocs: request.publishDocs,
          metroMap: request.metroMap,
        });
        void askPersistence();
        void checkUsage();
        await openAndShow(meta.id);
        const summary = request.importSummary;
        if (request.import === undefined) return meta.id;
        const count = summary?.files;
        toast({
          text:
            count === undefined
              ? `Imported ${meta.name}.`
              : `Imported ${meta.name}: ${count} ${count === 1 ? "file" : "files"}.`,
          tone: "success",
          key: "import",
        });
        if (summary !== undefined)
          set({
            importReport: {
              source: { kind: "zip", name: summary.source },
              projectName: meta.name,
              imported: summary.files,
              skipped: summary.skipped,
              project: await projectReport(deps.workspace()),
            },
          });
        return meta.id;
      },

      async open(id) {
        await openAndShow(id);
      },

      async closeProject() {
        await (
          deps.flushEdits ?? (() => canvasStore.getState().flushEdits())
        )();
        await deps.workspace().close();
        set({ welcomeFocus: true });
        await Promise.all([get().loadFileCounts(), checkUsage()]);
      },

      clearWelcomeFocus() {
        set({ welcomeFocus: false });
      },

      async loadFileCounts() {
        try {
          set({ fileCounts: await deps.workspace().projectFileCounts() });
        } catch {
          // the rows read without a count
        }
      },

      checkStorage: checkUsage,

      async importGithub(run, o) {
        refuseWhenReadOnly();
        const files = await download(deps.github(), run.review, run.plan, o);
        const workspace = deps.workspace();
        const { input, listing } = run.review;
        const source = {
          kind: "github",
          repo: repoSlug(input.repo),
          ref: input.ref,
          sha: listing.sha,
        } as const;
        const { meta } = await workspace.importProject({
          name: run.name,
          languageVersion: run.languageVersion,
          source,
          files,
          baseline: baselineFromTree(
            listing.entries,
            files.map((f) => f.path),
          ),
        });
        void askPersistence();
        void checkUsage();
        await openAndShow(meta.id);
        const project = await projectReport(workspace);
        set({
          importReport: {
            source,
            projectName: meta.name,
            imported: files.length,
            skipped: run.plan.summary.skipped,
            project,
          },
        });
      },

      closeImportReport() {
        set({ importReport: null });
      },

      async restoreBackup(id) {
        refuseWhenReadOnly();
        const report = await deps.workspace().restoreBackup(id);
        void askPersistence();
        void checkUsage();
        const { current, opening } = get().status;
        const latest = [...report.projects].sort(
          (a, b) => b.openedAt - a.openedAt,
        )[0];
        if (latest !== undefined && current === null && opening === null)
          await openAndShow(latest.id).catch(() => undefined); // the status carries `openError`
        set({ backupReport: report });
      },

      closeBackupReport() {
        set({ backupReport: null });
      },

      async exportProject(layout) {
        await (
          deps.flushEdits ?? (() => canvasStore.getState().flushEdits())
        )();
        const result = await deps.workspace().exportProject({ layout });
        if (!result.ok) throw new Error(result.message);
        (deps.download ?? downloadBytes)(result.bytes, result.fileName);
        toast({
          text: `Exported ${result.fileName}.`,
          tone: "success",
          key: "export",
        });
      },

      async addDocsPublishing() {
        refuseWhenReadOnly();
        const before = canvasStore.getState();
        if (before.summary === null) throw new Error("No project is open.");
        const session = before.session;
        await (
          deps.flushEdits ?? (() => canvasStore.getState().flushEdits())
        )();
        const outcome = await canvasStore
          .getState()
          .apply({ kind: "addDocsPublishing" }, session);
        if (!outcome.ok) throw new Error(outcome.message);
        toast({
          text: "Added docs publishing.",
          tone: "success",
          key: "add-docs",
        });
      },

      async addMetroMap(options = {}) {
        await applyMetro(
          { kind: "addMetroMap", ...options },
          { text: "Added the metro map.", key: "add-metro" },
        );
      },

      async regenerateMetroMap(options) {
        const replacing = options?.replacing === true;
        await applyMetro(
          {
            kind: "regenerateMetroMap",
            ...(options?.replaceSvg ? { replaceSvg: true } : {}),
          },
          {
            text: `${replacing ? "Replaced" : "Regenerated"} the metro map.`,
            key: "regenerate-metro",
          },
          replacing ? { label: "Replace metro map" } : undefined,
        );
      },

      async updateMetroMap(change) {
        await applyMetro({ kind: "updateMetroMap", ...change });
      },

      async exportAll() {
        await (
          deps.flushEdits ?? (() => canvasStore.getState().flushEdits())
        )();
        const result = await deps.workspace().exportAll();
        if (!result.ok) throw new Error(result.message);
        (deps.download ?? downloadBytes)(result.bytes, result.fileName);
        toast({
          text: `Exported ${result.fileName}.`,
          tone: "success",
          key: "export",
        });
      },

      async rename(id, name) {
        refuseWhenReadOnly();
        await deps.workspace().renameProject(id, name);
      },

      async remove(id) {
        refuseWhenReadOnly();
        await deps.workspace().deleteProject(id);
        void checkUsage();
      },
    };
  });
}

let store: StoreApi<ProjectUiState & ProjectActions> | undefined;

export function projectStore() {
  store ??= createProjectStore({
    workspace: getEngine,
    github: githubClient,
    palette: requestPaletteView,
    templates: requestTemplates,
    storage: () =>
      typeof navigator === "undefined" ? undefined : navigator.storage,
    languageVersion: installedPackVersions()[0],
    canvas: {
      show: (summary) => canvasStore.getState().show(summary),
      projectGone: () => canvasStore.getState().projectGone(),
    },
  });
  return store;
}

export function useProjects<T>(
  selector: (state: ProjectUiState & ProjectActions) => T,
): T {
  return useStore(projectStore(), selector);
}

/** A project by id: from the list, or the open one. */
export function storedProject(id: string): ProjectMeta | null {
  const { current, projects } = projectStore().getState().status;
  return (
    projects.find((p) => p.id === id) ?? (current?.id === id ? current : null)
  );
}

/** Starts the workspace once from `main.tsx`. */
export function startProjects(): void {
  void projectStore().getState().start();
}

/** Closes the open project, which shows the welcome page (F-714, UX-20). */
export function closeOpenProject(): Promise<void> {
  return projectStore().getState().closeProject();
}

/** Closes whichever project dialog is open: read-only mode starts with none (F-703). */
export function closeProjectDialog(): void {
  projectStore().getState().closeDialog();
}
