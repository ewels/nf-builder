// The meta.yml store (F-604, AR-30): the page's read-only copy of each open meta.yml tab's view, pulled from the engine
// once per revision, and one command per edit. The engine is injected so tests use a fake.
import {
  type ApplyOutcome,
  commandLabel,
  type EditCommand,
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
import { createRevisionViews } from "../workspace/revision-views";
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

export function createModuleSpecStore(options: {
  engine: () => PageEngineApi;
  workspace: StoreApi<WorkspaceState & WorkspaceActions>;
  /** Defers a pull by one macrotask, so the canvas store's own requests reach the worker first. */
  schedule?: (fn: () => void) => void;
}): StoreApi<ModuleSpecState & ModuleSpecActions> {
  const { engine, workspace } = options;
  return createStore<ModuleSpecState & ModuleSpecActions>()((set, get) => {
    const update = (path: string, patch: Partial<ModuleSpecTabState>): void =>
      set((s) => ({
        tabs: {
          ...s.tabs,
          [path]: { ...(s.tabs[path] ?? NEW_TAB), ...patch },
        },
      }));

    const views = createRevisionViews<ModuleSpecView>({
      workspace,
      schedule: options.schedule,
      paths: (state) =>
        state.tabs.filter((t) => t.kind === "moduleSpec").map((t) => t.path),
      revisionOf: (path) => get().tabs[path]?.revision,
      load: (path) => engine().moduleSpecView(path),
      update,
      reset: () => set({ tabs: {} }),
    });

    const send = (
      path: string,
      command: EditCommand,
    ): Promise<ApplyOutcome | null> =>
      views.send(
        () => command,
        (outcome) =>
          update(
            path,
            outcome.ok
              ? { notice: commandLabel(command) }
              : { notice: outcome.message, revision: null },
          ),
      );

    return {
      tabs: {},
      refresh: views.pull,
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
