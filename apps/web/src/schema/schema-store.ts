// The schema store (F-602, AR-30): the page's read-only copy of the schema tab's view, pulled from the engine once per
// revision, and the tab's session-only state (the selected row, the rows open for editing). The engine is injected so
// tests use a fake. Every change goes out as one `UpdateSchema` (`UpdateSamplesheetSchema` for a samplesheet schema's
// columns, F-603); the engine decides what the file looks like (AR-31).
import {
  type ApplyOutcome,
  commandLabel,
  type EngineRefusal,
  type SamplesheetColumn,
  type SchemaForm,
  type SchemaView,
  type SchemaViewResult,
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
import {
  addRow,
  columnsAsForm,
  columnsOfForm,
  formFromOffers,
  type RowHome,
  renamesOf,
} from "./schema-ops";

export interface SchemaTabState {
  readonly status: "loading" | "ready" | "failed";
  /** The revision `view` was made at. */
  readonly revision: number | null;
  readonly view: SchemaView | null;
  readonly message: string | null;
  /** The name of the selected param. */
  readonly selected: string | null;
  /** The names of the params whose editor is open. */
  readonly expanded: readonly string[];
  /** The field to focus once its editor is on screen (Describe, F-312), then cleared. */
  readonly focus: { readonly name: string; readonly field: string } | null;
  /** What the last edit did or why it was refused, for a status line. */
  readonly notice: string | null;
}

export interface SchemaState {
  readonly tabs: Readonly<Record<string, SchemaTabState>>;
}

export interface SchemaActions {
  /** Pulls the views of the open schema tabs that are not at the current revision. */
  refresh(): Promise<void>;
  /** Pulls `path`'s view, at once and at each new revision, until the returned release is called (ADR 0132). */
  watch(path: string): () => void;
  /** Sends `form` as one `UpdateSchema` and one undo step, after the pending code edits; null when no project is open. */
  apply(
    path: string,
    form: SchemaForm,
    label: string,
  ): Promise<ApplyOutcome | null>;
  /** Adds the record's field `name` as a column of the samplesheet schema (F-603). */
  addColumnOffer(path: string, name: string): Promise<ApplyOutcome | null>;
  /** Adds the params-block param `name` to the group `home` (null: the ungrouped rows). */
  addOffer(
    path: string,
    name: string,
    home: RowHome,
  ): Promise<ApplyOutcome | null>;
  /** Creates the file from the params block's params as one undo step (ADR 0079); "exists" when it is already there, null with no project. */
  create(path: string): Promise<ApplyOutcome | "exists" | null>;
  select(path: string, name: string | null, focus?: string): void;
  toggle(path: string, name: string): void;
  clearFocus(path: string): void;
}

const NEW_TAB: SchemaTabState = {
  status: "loading",
  revision: null,
  view: null,
  message: null,
  selected: null,
  expanded: [],
  focus: null,
  notice: null,
};

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export function createSchemaStore(options: {
  engine: () => PageEngineApi;
  workspace: StoreApi<WorkspaceState & WorkspaceActions>;
  /** Defers a pull by one macrotask, so the canvas store's own requests reach the worker first. */
  schedule?: (fn: () => void) => void;
}): StoreApi<SchemaState & SchemaActions> {
  const { engine, workspace } = options;
  const schedule = options.schedule ?? ((fn) => void setTimeout(fn, 0));
  return createStore<SchemaState & SchemaActions>()((set, get) => {
    let inFlight = false;
    let again = false;
    let session = -1;

    /** How many mounted pages watch each path. */
    const watched = new Map<string, number>();
    /** The paths whose views are kept up to date: open schema tabs and watched files. */
    const openPaths = (state: WorkspaceState): string[] => [
      ...new Set([
        ...state.tabs.filter((t) => t.kind === "schema").map((t) => t.path),
        ...watched.keys(),
      ]),
    ];

    const update = (path: string, patch: Partial<SchemaTabState>): void =>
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
            let next: Partial<SchemaTabState>;
            try {
              const result = await engine().schemaView(path);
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
      form: SchemaForm,
      label: string,
    ): Promise<ApplyOutcome | null> {
      const ws = workspace.getState();
      if (ws.summary === null) return null;
      const mine = ws.session;
      await ws.flushEdits();
      // a samplesheet schema's columns travel as the one group of the shared form (F-603)
      const command =
        get().tabs[path]?.view?.mode === "rows"
          ? ({
              kind: "updateSamplesheetSchema",
              path,
              form: columnsOfForm(form),
            } as const)
          : ({ kind: "updateSchema", path, form } as const);
      const outcome = await workspace.getState().apply(command, mine);
      if (workspace.getState().session !== mine) return outcome;
      if (outcome.ok) {
        // a renamed row keeps its selection and its open editor
        const renames = renamesOf(form);
        const tab = get().tabs[path] ?? NEW_TAB;
        const follow = (name: string): string => renames.get(name) ?? name;
        update(path, {
          notice: label || commandLabel(command),
          selected: tab.selected === null ? null : follow(tab.selected),
          expanded: tab.expanded.map(follow),
        });
      } else {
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
    // the first state comes after the initialiser returns
    queueMicrotask(() => {
      workspace.subscribe(follow);
      follow(workspace.getState());
    });

    return {
      tabs: {},

      refresh: pull,

      watch(path) {
        watched.set(path, (watched.get(path) ?? 0) + 1);
        if (get().tabs[path] === undefined) update(path, NEW_TAB);
        void pull();
        let released = false;
        return () => {
          if (released) return;
          released = true;
          const left = (watched.get(path) ?? 1) - 1;
          if (left > 0) watched.set(path, left);
          else watched.delete(path);
        };
      },

      apply: (path, form, label) => send(path, form, label),

      async addOffer(path, name, home) {
        const view = get().tabs[path]?.view;
        const offer = view?.offers.find((o) => o.name === name);
        if (view?.form == null || offer === undefined) return null;
        const outcome = await send(
          path,
          addRow(view.form, home, offer.entry),
          `Added ${name} to the schema`,
        );
        if (outcome?.ok) get().select(path, name);
        return outcome;
      },

      async addColumnOffer(path, name) {
        const view = get().tabs[path]?.view;
        const offer = view?.offers.find((o) => o.name === name);
        if (view?.rows == null || offer === undefined) return null;
        const outcome = await send(
          path,
          columnsAsForm({
            columns: [
              ...view.rows.columns,
              { ...(offer.entry as SamplesheetColumn) },
            ],
          }),
          `Added column ${name} to the samplesheet schema`,
        );
        if (outcome?.ok) get().select(path, name);
        return outcome;
      },

      async create(path) {
        let result: SchemaViewResult | EngineRefusal;
        try {
          result = await engine().schemaView(path);
        } catch (error) {
          return {
            ok: false,
            revision: null,
            code: "no-project",
            message: messageOf(error),
            path: null,
            problems: [],
          };
        }
        if ("ok" in result) return result;
        // a file that exists is left alone: the caller only opens it
        if (result.view.status !== "missing") return "exists";
        return send(
          path,
          formFromOffers(result.view.offers.map((o) => o.entry)),
          `Created ${path}`,
        );
      },

      select(path, name, focus) {
        const tab = get().tabs[path] ?? NEW_TAB;
        update(path, {
          selected: name,
          expanded:
            name === null || tab.expanded.includes(name)
              ? tab.expanded
              : [...tab.expanded, name],
          focus:
            name !== null && focus !== undefined
              ? { name, field: focus }
              : null,
        });
      },

      toggle(path, name) {
        const expanded = get().tabs[path]?.expanded ?? [];
        update(path, {
          expanded: expanded.includes(name)
            ? expanded.filter((n) => n !== name)
            : [...expanded, name],
        });
      },

      clearFocus(path) {
        update(path, { focus: null });
      },
    };
  });
}

export const schemaStore = createSchemaStore({
  engine: getEngine,
  workspace: canvasStore,
});

export function useSchema<T>(
  selector: (state: SchemaState & SchemaActions) => T,
): T {
  return useStore(schemaStore, selector);
}
