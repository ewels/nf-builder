// What the page knows about the open project's GitHub state (F-409, F-410): whether the Commit and push dialog is open, and the last
// head check, the open project's changes and the welcome page's counts (F-410). Vanilla zustand plus a hook, like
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
  /** The last head check for a project (the dialog opened, or Refresh); memory only. */
  readonly remote: {
    readonly projectId: string;
    readonly sourceSha: string;
    readonly head: string | null;
  } | null;
  readonly push: {
    readonly open: boolean;
    readonly opener: HTMLElement | null;
    /** Whether closing the dialog gives focus back to its opener; false when it closed to show a change. */
    readonly returnFocus: boolean;
    /** The dialog closed to show a change, so the host keeps the draft. */
    readonly handOff: boolean;
  };
  /** The Changes tab's selected path, memory only; `focus` goes up when the selected row should take focus (F-411). */
  readonly changes: {
    readonly path: string | null;
    readonly focus: number;
  };
}

export interface GithubSyncActions {
  /** Reads the open project's changes again. A stale answer (the project changed meanwhile) is dropped. */
  refresh(): Promise<void>;
  /** Reads the counts for the welcome page; a failure keeps the ones shown. */
  loadCounts(): Promise<void>;
  noteRemote(projectId: string, sourceSha: string, head: string | null): void;
  openPush(opener?: HTMLElement | null): void;
  closePush(options?: {
    readonly returnFocus?: boolean;
    readonly handOff?: boolean;
  }): void;
  /** Selects a path in the Changes tab; `focus` raises the focus counter. */
  selectChange(
    path: string | null,
    options?: { readonly focus?: boolean },
  ): void;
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
    async refresh() {
      const id = deps.projects().getState().status.current?.id ?? null;
      if (id === null) {
        set({ current: null, currentId: null });
        return;
      }
      try {
        const current = await deps.workspace().changes(id);
        if (deps.projects().getState().status.current?.id === id)
          set({ current, currentId: id });
      } catch {
        // the control keeps what it showed
      }
    },
    async loadCounts() {
      try {
        set({ counts: await deps.workspace().changeCounts() });
      } catch {
        // the rows read without a count
      }
    },
    push: { open: false, opener: null, returnFocus: true, handOff: false },
    changes: { path: null, focus: 0 },
    noteRemote(projectId, sourceSha, head) {
      set({ remote: { projectId, sourceSha, head } });
    },
    openPush(opener) {
      set({
        push: {
          open: true,
          opener: opener ?? null,
          returnFocus: true,
          handOff: false,
        },
      });
    },
    closePush(options) {
      set((s) => ({
        push: {
          open: false,
          opener: s.push.opener,
          returnFocus: options?.returnFocus ?? true,
          handOff: options?.handOff ?? false,
        },
      }));
    },
    selectChange(path, options) {
      set((s) => ({
        changes: {
          path,
          focus: options?.focus ? s.changes.focus + 1 : s.changes.focus,
        },
      }));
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
    // the Changes tab's selection belongs to one project
    if (id !== lastId) sync.setState({ changes: { path: null, focus: 0 } });
    lastId = id;
    lastProject = project;
    lastSave = save;
    if (projectChanged && sync.getState().currentId !== (c?.id ?? null))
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
