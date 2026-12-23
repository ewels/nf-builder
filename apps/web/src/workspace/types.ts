// Shared shapes of the workspace (F-202): stored records, the autosave state and the status the worker pushes to the page.
// Everything is plain data, so it survives structuredClone (ADR 0003).
import type {
  AddConflict,
  EngineApi,
  EngineRefusal,
  ImportPipelinePlanResult,
  ImportPipelineRequest,
  LoadProgress,
  PipelineEntryRequest,
  PipelineEntryResult,
  PipelineReviewRequest,
  PipelineReviewResult,
  ProjectChange,
  ProjectFile,
  ProjectSummary,
} from "@nf-builder/engine";
import type {
  BaselineEntry,
  BaselineMode,
  ChangeList,
  GithubSource,
  ImportRefusal,
  ImportSummary,
  ProjectSource,
  PushFile,
  SkipGroup,
} from "@nf-builder/sources";

import type { SettingKey, Settings } from "./settings";

export type {
  BaselineEntry,
  ChangeList,
  GithubSource,
  ProjectSource,
  PushFile,
};

/** A project record as stored in IndexedDB (schema v3). `source` is optional and additive: no version bump (F-401). Times are milliseconds since the epoch. */
export interface ProjectMeta {
  readonly id: string;
  readonly name: string;
  readonly languageVersion: string;
  readonly createdAt: number;
  /** Changes on every save and rename. */
  readonly updatedAt: number;
  /** Changes on every open; the welcome lists the most recently opened project first. */
  readonly openedAt: number;
  readonly source?: ProjectSource;
}

/** A staged import (F-403): the stage's id and the ignore list text to select the files with. */
export interface ImportChoice {
  readonly id: string;
  readonly ignore: string;
}

/** What a staged backup would restore (F-406, IO-04). */
export interface BackupSummary {
  readonly createdAt: string;
  readonly projects: readonly {
    readonly name: string;
    readonly languageVersion: string;
    readonly files: number;
    readonly bytes: number;
    /** Why this project can't be restored, or null. */
    readonly problem: string | null;
  }[];
  /** Files left out under IO-12, grouped by reason across projects; paths start with the project's name. */
  readonly skipped: readonly SkipGroup[];
  /** How many paths the manifest doesn't account for. */
  readonly unlisted: number;
  /** How many projects had a source that wasn't recognised. */
  readonly droppedSources: number;
}

/** What staging a zip returns: the summary of what would be imported, or why the zip is refused. `backup` is set when the zip is a backup (F-406). */
export type ImportStageResult =
  | {
      readonly ok: true;
      readonly id: string;
      readonly summary: ImportSummary;
      readonly backup: BackupSummary | null;
    }
  | ImportRefusal;

/** `binaries: false` stages a zip to add to an open project, which keeps skipping binary files (UX-16, ADR 0089). */
export interface StageZipOptions {
  readonly binaries?: boolean;
}

/** A file chosen or dropped into the page, with its name: a cloned `Blob` loses it (F-210). */
export interface NamedBlob {
  readonly blob: Blob;
  readonly name: string;
}

/** What to add from a staged import (F-210): the stage, the zip's ignore list, whether a stripped folder is kept, and the target folder ("" is the project root). */
export interface AddChoice {
  readonly id: string;
  readonly ignore: string;
  readonly keepFolder: boolean;
  readonly folder: string;
}

/** What adding would do. `replaced` and `conflicts` list at most 100 entries; the counts are complete. */
export interface AddPreview {
  readonly ok: true;
  readonly id: string;
  readonly summary: ImportSummary;
  readonly folder: string;
  /** Files that would be written, including the ones that replace others. */
  readonly adds: number;
  readonly replaced: readonly string[];
  readonly replacedCount: number;
  readonly conflicts: readonly AddConflict[];
  readonly conflictCount: number;
}

export type AddPreviewResult = AddPreview | ImportRefusal | EngineRefusal;

/** A repository just created for a project: a new one (F-413, ADR 0125), keeping the baseline entries for the files it creates, or an open one linked from the GitHub page (F-725), keeping them all. */
export interface NewProjectLink {
  /** `ref: null` (the default branch) and `sha`: the repository's starting commit. */
  readonly source: GithubSource;
  /** Every blob of the starting tree. */
  readonly baseline: readonly BaselineEntry[];
}

export interface NewProject {
  readonly name: string;
  readonly languageVersion: string;
  readonly files: readonly ProjectFile[];
  /** A template id from the pack, or the engine's `BLANK_TEMPLATE` (F-203): the project starts with that template's files, so `files` must be empty. */
  readonly template?: string;
  /** The Publish docs to GitHub Pages choice (UX-60). With a template (or the blank start) the project also gets docs/usage.md, docs/output.md and .github/workflows/docs.yml (F-606); true with an import is refused. */
  readonly publishDocs?: boolean;
  /** The Generate metro map choice (UX-60). With a template (or the blank start) the project also gets assets/metro_map.mmd, `manifest.diagram` and a README embed (F-607, FI-50, FI-53); true with an import is refused. */
  readonly metroMap?: boolean;
  /** A staged zip import (F-403): the worker copies its selected files, so `files` must be empty and there is no `template`. */
  readonly import?: ImportChoice;
  /** A new GitHub repository to link the project to (F-413): needs a template (or the blank start), no `files` and no `import`. */
  readonly github?: NewProjectLink;
}

/** A downloaded file: raw bytes, decoded in the worker so a BOM and line endings survive (F-401). */
export interface ImportFile {
  readonly path: string;
  readonly bytes: ArrayBuffer;
}

export interface ImportProject {
  readonly name: string;
  readonly languageVersion: string;
  readonly source: GithubSource;
  readonly files: readonly ImportFile[];
  /** Blob SHA and mode of each imported file at `source.sha`, from the tree listing (F-408); every path must be among `files`. */
  readonly baseline: readonly BaselineEntry[];
}

/** One project's changes against its GitHub baseline (F-408, IO-16). */
export type ProjectChanges =
  | { readonly kind: "not-linked" }
  | { readonly kind: "no-baseline"; readonly source: GithubSource }
  | {
      readonly kind: "ok";
      readonly source: GithubSource;
      readonly changes: ChangeList;
      /** The baseline blob SHA of each modified and deleted path, for the baseline side of a diff (F-411, IO-17). */
      readonly baselineShas: Readonly<Record<string, string>>;
      /** Added, modified and deleted files; the layout sidecar isn't counted (ADR 0118 point 1). */
      readonly count: number;
    };

/** What a push needs from the open project (F-409): its added and modified files with contents, local SHAs and modes, and the deleted baseline paths. */
export interface PushPlan {
  readonly ok: true;
  readonly source: GithubSource;
  readonly changes: ChangeList;
  readonly files: readonly PushFile[];
  readonly deleted: readonly string[];
  /** The same paths with their baseline modes, for the tree write. */
  readonly deletedFiles: readonly {
    readonly path: string;
    readonly mode: BaselineMode;
  }[];
}

/** A push GitHub accepted, to be stored in one transaction (IO-18). */
export interface RecordedPush {
  /** The `source.sha` the push started from; the record is refused when it has moved. */
  readonly from: string;
  readonly sha: string;
  readonly ref: string;
  readonly written: readonly BaselineEntry[];
  readonly deleted: readonly string[];
}

export interface ImportedProject {
  readonly meta: ProjectMeta;
}

/** A stored file (schema v2, ADR 0089): text, or the bytes of a binary file. */
export type StoredFile =
  | {
      readonly path: string;
      readonly text: string;
      readonly bytes?: undefined;
    }
  | {
      readonly path: string;
      readonly text?: undefined;
      readonly bytes: Uint8Array;
    };

/** One file write: a `null` text without `bytes` deletes the file; `bytes` writes a binary file (ADR 0089). */
export interface FileChange {
  readonly projectId: string;
  readonly path: string;
  readonly text: string | null;
  readonly bytes?: Uint8Array;
}

export interface SaveState {
  readonly status: "saved" | "saving" | "failed";
  readonly error: string | null;
}

export interface WorkspaceStatus {
  /**
   * Counts the statuses the worker has pushed. Pushes and call replies travel on different ports and can overtake each
   * other, so the page ignores a status older than one it has applied.
   */
  readonly seq: number;
  readonly storage: "starting" | "ready" | "unavailable";
  readonly storageError: string | null;
  readonly projects: readonly ProjectMeta[];
  readonly current: ProjectMeta | null;
  readonly opening: {
    readonly project: ProjectMeta;
    readonly progress: LoadProgress | null;
  } | null;
  readonly openError: {
    readonly project: ProjectMeta;
    readonly message: string;
  } | null;
  readonly save: SaveState;
}

/** Why a project can't be linked to a repository (F-725): another tab got there first. */
export const LINK_REFUSALS = {
  linked: "This project was linked to GitHub in another tab.",
  deleted: "This project was deleted in another tab.",
} as const;

/** The status before the database has opened, on both sides of the bridge. */
export const INITIAL_STATUS: WorkspaceStatus = {
  seq: 0,
  storage: "starting",
  storageError: null,
  projects: [],
  current: null,
  opening: null,
  openError: null,
  save: { status: "saved", error: null },
};

/** What `openProject` returns: the summary, and the `seq` of the status that made the project current. */
export interface OpenedProject {
  readonly summary: ProjectSummary;
  readonly seq: number;
}

/** What to export (F-404): whether the layout sidecar goes in the zip (UX-62, ADR 0008). */
export interface ExportOptions {
  readonly layout: boolean;
}

/** The zip of the project at one revision (F-404). `files` counts the entries. */
export interface ExportResult {
  readonly ok: true;
  readonly fileName: string;
  readonly bytes: Uint8Array;
  readonly files: number;
  readonly revision: number;
}

/** What "Export all projects" would produce, from the stored projects (F-406). */
export interface BackupStats {
  readonly projects: number;
  /** Zip entries: every file plus the manifest. */
  readonly files: number;
  readonly bytes: number;
  /** The backup couldn't be imported back in one go under IO-12. */
  readonly overFiles: boolean;
  readonly overBytes: boolean;
}

/** The backup zip of every stored project (F-406). `files` counts the entries, the manifest included. */
export interface BackupExportResult {
  readonly ok: true;
  readonly fileName: string;
  readonly bytes: Uint8Array;
  readonly projects: number;
  readonly files: number;
}

/** What restoring a backup did. `skipped` lists projects not restored. */
export interface RestoredBackup {
  readonly projects: readonly ProjectMeta[];
  readonly skipped: readonly {
    readonly name: string;
    readonly reason: string;
  }[];
  readonly files: readonly SkipGroup[];
  readonly unlisted: readonly string[];
  readonly droppedSources: readonly string[];
}

/** A pipeline request with its files as downloaded bytes, decoded in the worker (F-414, ADR 0128). */
type Downloaded<R extends { readonly files: readonly unknown[] }> = Omit<
  R,
  "files"
> & { readonly files: readonly ImportFile[] };

/** The engine's API without the three pipeline-import calls, which the page makes through `WorkspaceApi` with downloaded bytes (F-414). */
export type PageEngineApi = Omit<
  EngineApi,
  "pipelineEntry" | "pipelineReview" | "importPipelinePlan"
>;

export interface WorkspaceApi extends PageEngineApi {
  /** Decodes the files, then `EngineApi.pipelineEntry`; a file IO-12 refuses is a refusal (F-414). */
  pipelineEntry(
    request: Downloaded<PipelineEntryRequest>,
  ): Promise<PipelineEntryResult | EngineRefusal>;
  pipelineReview(
    request: Downloaded<PipelineReviewRequest>,
  ): Promise<PipelineReviewResult | EngineRefusal>;
  importPipelinePlan(
    request: Downloaded<ImportPipelineRequest>,
  ): Promise<ImportPipelinePlanResult | EngineRefusal>;
  /** Counts what Export all would write, without zipping (F-406). */
  backupStats(): Promise<BackupStats>;
  /** Flushes autosave, then zips every stored project with a manifest (F-406, IO-04). */
  exportAll(): Promise<BackupExportResult | EngineRefusal>;
  /** Stores the staged backup's projects as new projects, all or nothing (F-406). */
  restoreBackup(id: string): Promise<RestoredBackup>;
  /** A zip of every project file at the current revision, ordered after earlier changes (F-404, IO-20). */
  exportProject(options: ExportOptions): Promise<ExportResult | EngineRefusal>;
  watch(listener: (status: WorkspaceStatus) => void): Promise<WorkspaceStatus>;
  /** Reads a zip in the worker and stages it; the page gets the summary only (F-403). `name` is the file's name, which a cloned `Blob` loses. */
  stageZip(
    file: Blob,
    name: string,
    options?: StageZipOptions,
  ): Promise<ImportStageResult>;
  /** The summary of the staged import under another ignore list. */
  restageImport(id: string, ignore: string): Promise<ImportStageResult>;
  discardImport(id: string): Promise<void>;
  /** Reads loose files in the worker and stages them like a zip, without an ignore list (F-210). */
  stageFiles(files: readonly NamedBlob[]): Promise<ImportStageResult>;
  /** What `addFiles` would do with the staged import, without changing the project (F-210). */
  previewAdd(choice: AddChoice): Promise<AddPreviewResult>;
  /** Writes the staged import into a folder of the open project as raw writes: they replace files and clear the undo history (ADR 0051). */
  addFiles(choice: AddChoice): Promise<ProjectChange | EngineRefusal>;
  createProject(input: NewProject): Promise<ProjectMeta>;
  /** Stores a project from downloaded bytes with its source, in one transaction (F-401). Stores nothing when it throws. */
  importProject(input: ImportProject): Promise<ImportedProject>;
  openProject(id: string): Promise<OpenedProject>;
  renameProject(id: string, name: string): Promise<ProjectMeta>;
  deleteProject(id: string): Promise<void>;
  /** IO-16: the changes of one project against its baseline. The open project is read from the engine (unsaved edits included), others from storage. */
  changes(projectId: string): Promise<ProjectChanges>;
  /** Counted changes per GitHub-linked project; null when it has no baseline yet. Unlinked projects have no entry. */
  changeCounts(): Promise<Readonly<Record<string, number | null>>>;
  /** Legacy projects (ADR 0114 point 4): stores the tree entries for the paths the project has, then returns its changes. Stores nothing unless the project has no baseline and `sha` is its `source.sha`. */
  adoptBaseline(
    projectId: string,
    sha: string,
    entries: readonly BaselineEntry[],
  ): Promise<ProjectChanges>;
  /** F-409: flushes autosave (refusing when the save failed), then returns the contents of every added and modified file with its local blob SHA and mode. Open project only. */
  pushPlan(projectId: string): Promise<PushPlan | EngineRefusal>;
  /** IO-18: records a push in one transaction (source, written and deleted baseline entries) and pushes the new `current` and `projects`. Rejects when the project's `source.sha` is no longer `push.from`. */
  recordPush(projectId: string, push: RecordedPush): Promise<ProjectMeta>;
  /** F-725: links a stored project that has no GitHub source to a repository just created for it: source and the whole starting tree as baseline, in one transaction. Not an edit. */
  linkProject(projectId: string, link: NewProjectLink): Promise<ProjectMeta>;
  /** F-725: rejects as `linkProject` would for the stored project, read afresh, so no repository is created for it. Either refusal pushes the fresh `projects` and `current`. */
  checkLinkable(projectId: string): Promise<void>;
  /** The number of files in each stored project, counted from the keys; `.nf-builder/` is left out and an empty project has no entry (F-714, UX-60). */
  projectFileCounts(): Promise<Readonly<Record<string, number>>>;
  flush(): Promise<SaveState>;
  /** A remembered setting, or null when absent, malformed or storage is unavailable (IO-15). */
  readSetting<K extends SettingKey>(key: K): Promise<Settings[K] | null>;
  /** Rejects with the storage message when storage is unavailable. */
  writeSetting<K extends SettingKey>(key: K, value: Settings[K]): Promise<void>;
  /** Resolves when nothing is stored or storage is unavailable. */
  deleteSetting(key: SettingKey): Promise<void>;
}
