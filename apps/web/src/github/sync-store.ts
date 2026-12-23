// What the page knows about the open project's GitHub state (F-409, F-410): the last head check, the open project's changes,
// the file chosen on the GitHub page and the welcome page's counts (F-410). Vanilla zustand plus a hook, like
// `account-store.ts`. Nothing polls GitHub: the changes are read when the open project, its source or its save state changes.
import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";
import { getEngine } from "../engine/engine-client";
import { projectStore } from "../project/project-store";
import type {
  ProjectChanges,
  WorkspaceApi,
  WorkspaceStatus,
} from "../workspace/types";

export interface GithubSyncState {
  /** The open project's changes against its baseline (IO-16); null until read, and while no project is open. */
  readonly current: ProjectChanges | null;
  /** The project `current` belongs to. */
  readonly currentId: string | null;
  /** Counted changes per GitHub-linked project for the welcome page; null until loaded or when the project has no baseline yet. */
  readonly counts: Readonly<Record<string, number | null>> | null;
  /** The last head check for a project (the GitHub page checked it); memory only. */
  readonly remote: {
    readonly projectId: string;
    readonly sourceSha: string;
    readonly head: string | null;
  } | null;
  /** Ids of projects created with a new repository in this session: until their first push the GitHub page starts on the direct option (F-413, ADR 0125 point 4). Memory only. */
  readonly createdWithRepo: ReadonlySet<string>;
  /** True when the last read of the open project's changes failed and nothing is shown for it (F-411). */
  readonly refreshFailed: boolean;
  /** The file chosen on the GitHub page, memory only (F-411). */
  readonly changePath: string | null;
}

export interface GithubSyncActions {
  /** Reads the open project's changes again. A stale answer (the project changed meanwhile) is dropped. */
  refresh(): Promise<void>;
  /** Reads the counts for the welcome page; a failure keeps the ones shown. */
  loadCounts(): Promise<void>;
  noteRemote(projectId: string, sourceSha: string, head: string | null): void;
  /** Records that this project was created with a new repository (F-413). */
  markCreated(projectId: string): void;
  /** Chooses the file whose diff the GitHub page shows. */
  selectChange(path: string): void;
}

export type GithubSyncStore = StoreApi<GithubSyncState & GithubSyncActions>;

export interface GithubSyncDeps {
  workspace(): WorkspaceApi;
  projects(): StoreApi<{ readonly status: WorkspaceStatus }>;
}

const defaultDeps: GithubSyncDeps = {
  workspace: getEngine,
  projects: projectStore,
};

export function createGithubSyncStore(
  deps: GithubSyncDeps = defaultDeps,
): GithubSyncStore {
  return createStore<GithubSyncState & GithubSyncActions>((set) => ({
    current: null,
    currentId: null,
    counts: null,
    remote: null,
    refreshFailed: false,
    createdWithRepo: new Set<string>(),
    markCreated(projectId) {
      set((s) => ({
        createdWithRepo: new Set([...s.createdWithRepo, projectId]),
      }));
    },
    async refresh() {
      const id = deps.projects().getState().status.current?.id ?? null;
      if (id === null) {
        set({ current: null, currentId: null, refreshFailed: false });
        return;
      }
      try {
        const current = await deps.workspace().changes(id);
        if (deps.projects().getState().status.current?.id === id)
          set({ current, currentId: id, refreshFailed: false });
      } catch {
        // the rail keeps what it showed; the GitHub page offers Retry when it has nothing
        if (deps.projects().getState().status.current?.id === id)
          set({ refreshFailed: true });
      }
    },
    async loadCounts() {
      try {
        set({ counts: await deps.workspace().changeCounts() });
      } catch {
        // the rows read without a count
      }
    },
    changePath: null,
    noteRemote(projectId, sourceSha, head) {
      // there is one slot: a push ending for another project mustn't replace the open one's (its page checks again)
      if (deps.projects().getState().status.current?.id !== projectId) return;
      set({ remote: { projectId, sourceSha, head } });
    },
    selectChange(path) {
      set({ changePath: path });
    },
  }));
}

let store: GithubSyncStore | undefined;

export function githubSync(): GithubSyncStore {
  store ??= createGithubSyncStore();
  return store;
}

/**
 * Reads the open project's changes when the project, its GitHub source or its save state changes (a push records a new source;
 * autosave has already debounced edits). Returns the unsubscribe.
 */
export function watchProjects(
  sync: GithubSyncStore,
  deps: Pick<GithubSyncDeps, "projects"> = defaultDeps,
): () => void {
  const projects = deps.projects();
  let lastProject = "";
  let lastId = "";
  let lastSave = "";
  const run = (status: WorkspaceStatus) => {
    const c = status.current;
    const project = `${c?.id ?? ""}|${c?.source?.kind === "github" ? c.source.sha : ""}`;
    const save = status.save.status;
    if (project === lastProject && save === lastSave) return;
    const projectChanged = project !== lastProject;
    const id = c?.id ?? "";
    // the chosen file belongs to one project
    if (id !== lastId)
      sync.setState({ changePath: null, refreshFailed: false });
    lastId = id;
    lastProject = project;
    lastSave = save;
    // a project just linked to GitHub is no longer "not linked", before its changes are read
    const linked =
      sync.getState().current?.kind === "not-linked" &&
      c?.source?.kind === "github";
    if (
      projectChanged &&
      (linked || sync.getState().currentId !== (c?.id ?? null))
    )
      sync.setState({ current: null, currentId: null });
    if (projectChanged || save === "saved") void sync.getState().refresh();
  };
  run(projects.getState().status);
  return projects.subscribe((state) => run(state.status));
}

export function startGithubSync(): void {
  watchProjects(githubSync());
}

export function useGithubSync<T>(
  selector: (state: GithubSyncState & GithubSyncActions) => T,
): T {
  return useStore(githubSync(), selector);
}
