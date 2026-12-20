// The meta.yml store (F-604, AR-30): the page's read-only copy of each open meta.yml tab's view, pulled from the engine
// once per revision, and one command per edit. The engine is injected so tests use a fake.

import {
  type ApplyOutcome,
  commandLabel,
  type EditCommand,
  type EngineApi,
  type ModuleSpecView,
  type SpecJson,
  type SpecPointer,
} from "@nf-builder/engine";
import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";
import {
  canvasStore,
  type WorkspaceActions,
  type WorkspaceState,
} from "../canvas/canvas-store";
import { getEngine } from "../engine/engine-client";
import type { PageEngineApi } from "../workspace/types";

export interface ModuleSpecTabState {
  readonly status: "loading" | "ready" | "failed";
  /** The revision `view` was made at. */
  readonly revision: number | null;
  readonly view: ModuleSpecView | null;
  readonly message: string | null;
  /** What the last edit did or why it was refused, for a status line. */
  readonly notice: string | null;
}

export interface ModuleSpecState {
  readonly tabs: Readonly<Record<string, ModuleSpecTabState>>;
}

export interface ModuleSpecActions {
  /** Pulls the views of the open meta.yml tabs that are not at the current revision. */
  refresh(): Promise<void>;
  /** Sets (or with undefined removes) one form field as one undo step, after the pending code edits; null when no project is open. */
  set(
    path: string,
    field: SpecPointer,
    value: SpecJson | undefined,
  ): Promise<ApplyOutcome | null>;
  /** Update from process as one undo step. */
  update(path: string): Promise<ApplyOutcome | null>;
}

const NEW_TAB: ModuleSpecTabState = {
  status: "loading",
  revision: null,
  view: null,
  message: null,
  notice: null,
};

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export function createModuleSpecStore(options: {
  engine: () => PageEngineApi;
  workspace: StoreApi<WorkspaceState & WorkspaceActions>;
  /** Defers a pull by one macrotask, so the canvas store's own requests reach the worker first. */
  schedule?: (fn: () => void) => void;
}): StoreApi<ModuleSpecState & ModuleSpecActions> {
  const { engine, workspace } = options;
  const schedule = options.schedule ?? ((fn) => void setTimeout(fn, 0));
  return createStore<ModuleSpecState & ModuleSpecActions>()((set, get) => {
    let inFlight = false;
    let again = false;
    let session = -1;

    const openPaths = (state: WorkspaceState): string[] =>
      state.tabs.filter((t) => t.kind === "moduleSpec").map((t) => t.path);

    const update = (path: string, patch: Partial<ModuleSpecTabState>): void =>
      set((s) => ({
        tabs: {
          ...s.tabs,
          [path]: { ...(s.tabs[path] ?? NEW_TAB), ...patch },
        },
      }));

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
          for (const path of openPaths(workspace.getState())) {
            const state = workspace.getState();
            if (state.session !== mine || state.summary === null) break;
            if (get().tabs[path]?.revision === state.summary.revision) continue;
            let next: Partial<ModuleSpecTabState>;
            try {
              const result = await engine().moduleSpecView(path);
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

    /** Sends one command: pending code edits first, so they can't overwrite the change later. */
    async function send(
      path: string,
      command: EditCommand,
    ): Promise<ApplyOutcome | null> {
      const ws = workspace.getState();
      if (ws.summary === null) return null;
      const mine = ws.session;
      await ws.flushEdits();
      const outcome = await workspace.getState().apply(command, mine);
      if (workspace.getState().session !== mine) return outcome;
      if (outcome.ok) update(path, { notice: commandLabel(command) });
      else {
        update(path, { notice: outcome.message, revision: null });
        schedule(() => void pull());
      }
      return outcome;
    }

    const follow = (state: WorkspaceState): void => {
      if (state.session !== session) {
        session = state.session;
        set({ tabs: {} });
      }
      const revision = state.summary?.revision ?? null;
      if (revision === null) return;
      const tabs = get().tabs;
      let needed = false;
      for (const path of openPaths(state)) {
        const have = tabs[path];
        if (have === undefined) update(path, NEW_TAB);
        if (have?.revision !== revision) needed = true;
      }
      if (needed) schedule(() => void pull());
    };
    queueMicrotask(() => {
      workspace.subscribe(follow);
      follow(workspace.getState());
    });

    return {
      tabs: {},
      refresh: pull,
      set: (path, field, value) =>
        send(path, { kind: "setModuleSpecField", path, field, value }),
      update: (path) => send(path, { kind: "updateModuleSpec", path }),
    };
  });
}

export const moduleSpecStore = createModuleSpecStore({
  engine: getEngine,
  workspace: canvasStore,
});

export function useModuleSpec<T>(
  selector: (state: ModuleSpecState & ModuleSpecActions) => T,
): T {
  return useStore(moduleSpecStore, selector);
}
