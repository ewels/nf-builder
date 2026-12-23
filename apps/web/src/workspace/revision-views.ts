// What the page stores that show the engine's views share (AR-30): pull once per revision, drop a result for another
// project or revision, and send a command after the pending code edits. A "path" is the key of one view.
import type {
  ApplyOutcome,
  EditCommand,
  EngineRefusal,
  ProjectSummary,
} from "@nf-builder/engine";
import type { StoreApi } from "zustand/vanilla";
import type { WorkspaceActions, WorkspaceState } from "../canvas/canvas-store";

/** A view as a store holds it. */
export interface PulledView<V> {
  readonly status: "loading" | "ready" | "failed";
  /** The revision `view` was made at. */
  readonly revision: number | null;
  readonly view: V | null;
  readonly message: string | null;
}

export const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** What a store holds before the first pull. */
export const NOT_PULLED = {
  status: "loading",
  revision: null,
  view: null,
  message: null,
} as const;

/** The paths the mounted pages watch, each with a release. */
function createWatchList(): {
  paths(): string[];
  add(path: string): () => void;
} {
  /** How many mounted pages watch each path. */
  const watched = new Map<string, number>();
  return {
    paths: () => [...watched.keys()],
    add(path) {
      watched.set(path, (watched.get(path) ?? 0) + 1);
      let released = false;
      return () => {
        if (released) return;
        released = true;
        const left = (watched.get(path) ?? 1) - 1;
        if (left > 0) watched.set(path, left);
        else watched.delete(path);
      };
    },
  };
}

export function createRevisionViews<V>(options: {
  readonly workspace: StoreApi<WorkspaceState & WorkspaceActions>;
  /** Defers a pull by one macrotask, so the canvas store's own requests reach the worker first. */
  readonly schedule?: (fn: () => void) => void;
  /** The paths whose views are kept up to date; those passed to `watch` when left out. */
  readonly paths?: (state: WorkspaceState) => readonly string[];
  /** The revision of the view held for `path`; undefined when there is none yet. */
  readonly revisionOf: (path: string) => number | null | undefined;
  readonly load: (
    path: string,
  ) => Promise<{ readonly revision: number; readonly view: V } | EngineRefusal>;
  /** Merges into what is held for `path`, which an empty patch creates. */
  readonly update: (path: string, patch: Partial<PulledView<V>>) => void;
  /** Another project opened: drop everything. */
  readonly reset: () => void;
  /** Runs before each round of pulls that has a path. */
  readonly prepare?: (
    summary: ProjectSummary,
    session: number,
  ) => Promise<void>;
}) {
  const { workspace, revisionOf, load, update } = options;
  const watched = createWatchList();
  const paths = options.paths ?? watched.paths;
  const schedule = options.schedule ?? ((fn) => void setTimeout(fn, 0));
  let inFlight = false;
  let again = false;
  let session = -1;

  async function pull(): Promise<void> {
    if (inFlight) {
      again = true;
      return;
    }
    inFlight = true;
    try {
      do {
        again = false;
        const now = workspace.getState();
        if (now.summary === null) break;
        const mine = now.session;
        if (paths(now).length > 0) await options.prepare?.(now.summary, mine);
        for (const path of paths(workspace.getState())) {
          const state = workspace.getState();
          if (state.session !== mine || state.summary === null) break;
          if (revisionOf(path) === state.summary.revision) continue;
          let next: Partial<PulledView<V>>;
          try {
            const result = await load(path);
            if ("ok" in result)
              next = { status: "failed", message: result.message };
            else {
              const after = workspace.getState();
              // a result for another project or revision is dropped: the change that moved on pulls again
              if (
                after.session !== mine ||
                after.summary?.revision !== result.revision
              ) {
                again = true;
                continue;
              }
              next = {
                status: "ready",
                revision: result.revision,
                view: result.view,
                message: null,
              };
            }
          } catch (error) {
            next = { status: "failed", message: messageOf(error) };
          }
          if (workspace.getState().session === mine) update(path, next);
        }
      } while (again);
    } finally {
      inFlight = false;
    }
  }

  const follow = (state: WorkspaceState): void => {
    if (state.session !== session) {
      session = state.session;
      options.reset();
    }
    const revision = state.summary?.revision ?? null;
    if (revision === null) return;
    let needed = false;
    for (const path of paths(state)) {
      const have = revisionOf(path);
      if (have === undefined) update(path, {});
      if (have !== revision) needed = true;
    }
    if (needed) schedule(() => void pull());
  };
  // the first state comes after the store's initialiser returns
  queueMicrotask(() => {
    workspace.subscribe(follow);
    follow(workspace.getState());
  });

  return {
    pull,

    /** Pulls `path`'s view, at once and at each new revision, until the returned release is called (ADR 0132). */
    watch(path: string): () => void {
      const release = watched.add(path);
      if (revisionOf(path) === undefined) update(path, {});
      void pull();
      return release;
    },

    /** Pulls after the current task. */
    later: (): void => schedule(() => void pull()),

    /**
     * Sends one command: pending code edits first, so they can't overwrite the change later. `settle` notes the outcome
     * in the store, and a refusal pulls the view again. Null when no project is open.
     */
    async send(
      command: () => EditCommand,
      settle: (outcome: ApplyOutcome, sent: EditCommand) => void,
    ): Promise<ApplyOutcome | null> {
      const ws = workspace.getState();
      if (ws.summary === null) return null;
      const mine = ws.session;
      await ws.flushEdits();
      const sent = command();
      const outcome = await workspace.getState().apply(sent, mine);
      if (workspace.getState().session !== mine) return outcome;
      settle(outcome, sent);
      if (!outcome.ok) schedule(() => void pull());
      return outcome;
    },
  };
}
