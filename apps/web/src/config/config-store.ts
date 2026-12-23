// The config store (F-601, AR-30): the page's read-only copy of each watched config file's view, pulled from the engine
// once per revision, and the files' session-only state (selection, collapsed cards). The engine is injected so tests use a fake.
import {
  type ApplyOutcome,
  type ConfigContext,
  type ConfigSchema,
  type ConfigValue,
  type ConfigValueKind,
  type ConfigView,
  commandLabel,
  type EditCommand,
  type OptionRow,
} from "@nf-builder/engine";
import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";
import {
  canvasStore,
  type WorkspaceActions,
  type WorkspaceState,
} from "../canvas/canvas-store";
import { getEngine } from "../engine/engine-client";
import { isReadOnly } from "../read-only/read-only-store";
import { pluginStore } from "../registry/plugin-store";
import {
  createRevisionViews,
  createWatchList,
} from "../workspace/revision-views";
import type { PageEngineApi } from "../workspace/types";

/** An option the user picked in Add option or Add parameter, shown as an empty row until a value is committed. */
export interface PendingRow {
  readonly key: string;
  readonly context: ConfigContext;
  readonly option: readonly string[];
  readonly valueKind: ConfigValueKind;
}

export interface ConfigTabState {
  readonly status: "loading" | "ready" | "failed";
  /** The revision `view` was made at. */
  readonly revision: number | null;
  readonly view: ConfigView | null;
  readonly message: string | null;
  /** The key of the selected row, card or selector, for the details pane. */
  readonly selected: string | null;
  /** The keys of cards whose collapsed state differs from their default: scope cards start open, and selector cards start collapsed in a process card of more than 20. */
  readonly toggled: readonly string[];
  readonly pending: readonly PendingRow[];
  /** What the last edit did or why it was refused, for a status line. */
  readonly notice: string | null;
}

export interface ConfigState {
  readonly schema: ConfigSchema | null;
  readonly tabs: Readonly<Record<string, ConfigTabState>>;
}

export interface ConfigActions {
  /** Pulls the views of the watched config files that are not at the current revision, and the schema once. */
  refresh(): Promise<void>;
  /** Pulls `path`'s view, at once and at each new revision, until the returned release is called (ADR 0132). */
  watch(path: string): () => void;
  /** Each sends one command as one undo step, after the pending code edits; null when no project is open. */
  set(
    path: string,
    context: ConfigContext,
    option: readonly string[],
    value: ConfigValue,
  ): Promise<ApplyOutcome | null>;
  remove(
    path: string,
    context: ConfigContext,
    option: readonly string[],
  ): Promise<ApplyOutcome | null>;
  addBlock(
    path: string,
    context: ConfigContext,
    scope: readonly string[],
  ): Promise<ApplyOutcome | null>;
  addPlugin(path: string, id: string): Promise<ApplyOutcome | null>;
  removePlugin(path: string, id: string): Promise<ApplyOutcome | null>;
  addPending(path: string, row: PendingRow): void;
  discardPending(path: string, key: string): void;
  select(path: string, key: string | null): void;
  toggle(path: string, cardKey: string): void;
  /** Shows a range of the file in Split (F-309's reveal); nothing while the app is read-only. */
  editInCode(path: string, range: OptionRow["range"]): void;
}

const NEW_TAB: ConfigTabState = {
  status: "loading",
  revision: null,
  view: null,
  message: null,
  selected: null,
  toggled: [],
  pending: [],
  notice: null,
};

/** The key of a pending row: its context and full option path. */
export const pendingKey = (
  context: ConfigContext,
  option: readonly string[],
): string =>
  `pending:${context.profile ?? ""}:${context.selector === null ? "" : `${context.selector.kind}:${context.selector.pattern}`}:${option.join(".")}`;

export function createConfigStore(options: {
  engine: () => PageEngineApi;
  workspace: StoreApi<WorkspaceState & WorkspaceActions>;
  /** The plugin store's key: a new key pulls the schema and the open views again (F-505, FI-01). */
  pluginsKey?: StoreApi<{ readonly pluginsKey: string }>;
  /** Defers a pull by one macrotask, so the canvas store's own requests reach the worker first. */
  schedule?: (fn: () => void) => void;
  readOnly?: () => boolean;
}): StoreApi<ConfigState & ConfigActions> {
  const { engine, workspace } = options;
  const readOnly = options.readOnly ?? isReadOnly;
  return createStore<ConfigState & ConfigActions>()((set, get) => {
    const watched = createWatchList();

    const update = (path: string, patch: Partial<ConfigTabState>): void =>
      set((s) => ({
        tabs: {
          ...s.tabs,
          [path]: { ...(s.tabs[path] ?? NEW_TAB), ...patch },
        },
      }));

    const views = createRevisionViews<ConfigView | null>({
      workspace,
      schedule: options.schedule,
      paths: () => watched.paths(),
      revisionOf: (path) => get().tabs[path]?.revision,
      load: (path) => engine().configView(path),
      update,
      reset: () => set({ schema: null, tabs: {} }),
      async prepare(summary, mine) {
        if (get().schema !== null || watched.paths().length === 0) return;
        try {
          const schema = await engine().configSchema(summary.version);
          if (workspace.getState().session === mine) set({ schema });
        } catch {
          // the form still shows its rows; the details pane says there is no description
        }
      },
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

    // the plugins' scopes changed what the rules and the schema know: the same revision is viewed again
    options.pluginsKey?.subscribe(({ pluginsKey }, prev) => {
      if (pluginsKey === prev.pluginsKey) return;
      const tabs = get().tabs;
      set({
        schema: null,
        tabs: Object.fromEntries(
          Object.entries(tabs).map(([path, tab]) => [
            path,
            { ...tab, revision: null },
          ]),
        ),
      });
      views.later();
    });

    return {
      schema: null,
      tabs: {},

      refresh: views.pull,

      watch(path) {
        const release = watched.add(path);
        if (get().tabs[path] === undefined) update(path, NEW_TAB);
        void views.pull();
        return release;
      },

      set: async (path, context, option, value) => {
        const outcome = await send(path, {
          kind: "setConfigOption",
          path,
          context,
          option,
          value,
        });
        if (outcome?.ok)
          get().discardPending(path, pendingKey(context, option));
        return outcome;
      },

      remove: (path, context, option) =>
        send(path, { kind: "removeConfigOption", path, context, option }),

      addBlock: (path, context, scope) =>
        send(path, { kind: "addConfigBlock", path, context, scope }),

      addPlugin: (path, id) =>
        send(path, { kind: "addConfigPlugin", path, id }),

      removePlugin: (path, id) =>
        send(path, { kind: "removeConfigPlugin", path, id }),

      addPending(path, row) {
        const pending = get().tabs[path]?.pending ?? [];
        if (pending.some((p) => p.key === row.key)) return;
        update(path, { pending: [...pending, row] });
      },

      discardPending(path, key) {
        update(path, {
          pending: (get().tabs[path]?.pending ?? []).filter(
            (p) => p.key !== key,
          ),
        });
      },

      select(path, key) {
        update(path, { selected: key });
      },

      toggle(path, cardKey) {
        const toggled = get().tabs[path]?.toggled ?? [];
        update(path, {
          toggled: toggled.includes(cardKey)
            ? toggled.filter((k) => k !== cardKey)
            : [...toggled, cardKey],
        });
      },

      editInCode(path, range) {
        if (readOnly()) return;
        workspace.getState().revealCode(path, range);
      },
    };
  });
}

export const configStore = createConfigStore({
  engine: getEngine,
  workspace: canvasStore,
  pluginsKey: pluginStore,
});

export function useConfig<T>(
  selector: (state: ConfigState & ConfigActions) => T,
): T {
  return useStore(configStore, selector);
}
