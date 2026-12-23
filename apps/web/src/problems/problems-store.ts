// The problems store (F-309, AR-30): the UI's read-only copy of the project's diagnostics, pulled once per revision, and
// the problems panel's session-only state. Diagnostics are plain data (messages, ranges, codes and fix edits of a few
// characters), never file text. The engine is injected so tests use a fake.
import {
  type ApplyOutcome,
  type Diagnostic,
  type DocumentationTarget,
  NO_FILTER,
  nodeAtRange,
  type ProblemFilter,
  type ProblemSections,
  type ProblemsView,
  problemKey,
  problemSections,
  problemTarget,
  type RegistryFolder,
} from "@nf-builder/engine";
import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";
import {
  canvasStore,
  tabFor,
  type WorkspaceActions,
  type WorkspaceState,
} from "../canvas/canvas-store";
import { getEngine } from "../engine/engine-client";
import {
  openPopup as openPopupDefault,
  type PopupRequest,
} from "../popup/popup-store";
import { isReadOnly } from "../read-only/read-only-store";
import { pluginStore } from "../registry/plugin-store";
import { type SchemaActions, schemaStore } from "../schema/schema-store";
import { pageStore } from "../shell/page-store";
import type { PageEngineApi } from "../workspace/types";

export type DiagnosticsStatus =
  | "idle"
  | "loading"
  | "ready"
  | "refreshing"
  | "failed";

/** The key of a file group of a tab in the store's `collapsed` set. */
export const groupKey = (view: ProblemsView, path: string): string =>
  `${view}\0${path}`;

export interface ProblemsState {
  readonly status: DiagnosticsStatus;
  /** The revision the diagnostics were made at. */
  readonly revision: number | null;
  readonly diagnostics: readonly Diagnostic[];
  readonly sections: ProblemSections;
  /** The registry module folders, for the workflow summary's registry list (F-405). */
  readonly registry: readonly RegistryFolder[];
  /** Where each diagnostic's Describe action goes, by problem key (F-312). */
  readonly documentation: Readonly<Record<string, DocumentationTarget>>;
  readonly message: string | null;
  /** The panel is open (session only: no stored format). */
  readonly open: boolean;
  readonly view: ProblemsView;
  /** The panel's severity and text filter (F-717, UX-03); kept while the panel is closed and cleared by a focus request. */
  readonly filter: ProblemFilter;
  /** The file groups the user collapsed, by `groupKey` (F-717, UX-03); session only. */
  readonly collapsed: ReadonlySet<string>;
  /** The key of the problem to focus when the panel opens. */
  readonly focus: string | null;
  /** The key of the problem whose fix is being applied. */
  readonly applying: string | null;
  readonly notice: string | null;
}

export interface ProblemsActions {
  /** Opens the panel on `view`; a `focus` request (the details pane's link) clears the filter so the problem is listed. */
  show(view: ProblemsView, focus?: string | null): void;
  setFilter(filter: ProblemFilter): void;
  /** Collapses a file's group on a tab, or expands it again. */
  toggleGroup(view: ProblemsView, path: string): void;
  /** Opens the panel on `view`, or closes it when it is already open there. */
  toggle(view: ProblemsView): void;
  close(): void;
  /**
   * Activates a problem (F-309, UX-30): selects and centres its node; otherwise shows its code, in Split for a Graph tab
   * or in a code-only tab for a file without workflows. Focus stays where it is, in the panel.
   */
  goTo(d: Diagnostic): Promise<void>;
  /** Applies the problem's quick fix as one undo step; null when it has none or no diagnostics are held. */
  applyFix(d: Diagnostic): Promise<ApplyOutcome | null>;
  /**
   * Takes a documentation suggestion to where it is put right (F-312, LA-54): the popup field of a typed process, else
   * its code. Nothing in read-only, or for a problem with no action.
   */
  describe(d: Diagnostic): Promise<void>;
}

const NONE = problemSections([]);

const INITIAL: ProblemsState = {
  status: "idle",
  revision: null,
  diagnostics: [],
  sections: NONE,
  registry: [],
  documentation: {},
  message: null,
  open: false,
  view: "problems",
  filter: NO_FILTER,
  collapsed: new Set(),
  focus: null,
  applying: null,
  notice: null,
};

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export function createProblemsStore(options: {
  engine: () => PageEngineApi;
  workspace: StoreApi<WorkspaceState & WorkspaceActions>;
  /** The plugin store's key: a new key pulls the diagnostics again at the same revision (F-505, FI-03). */
  pluginsKey?: StoreApi<{ readonly pluginsKey: string }>;
  /** Defers a pull by one macrotask, so the canvas store's projection request reaches the worker first. */
  schedule?: (fn: () => void) => void;
  /** Whether the app is read-only (F-703): navigation then never changes a tab's mode or asks for the code. */
  readOnly?: () => boolean;
  /** Opens the edit popup; the popup store's by default. */
  openPopup?: (request: PopupRequest) => Promise<void>;
  /** The schema builder's actions; the schema store's by default (F-602). */
  schema?: Pick<SchemaActions, "select" | "create">;
}): StoreApi<ProblemsState & ProblemsActions> {
  const { engine, workspace } = options;
  const readOnly = options.readOnly ?? isReadOnly;
  const openPopup = options.openPopup ?? openPopupDefault;
  const schema = options.schema ?? schemaStore.getState();
  const schedule = options.schedule ?? ((fn) => void setTimeout(fn, 0));
  return createStore<ProblemsState & ProblemsActions>()((set, get) => {
    let inFlight = false;
    let again = false;

    async function pull(): Promise<void> {
      if (inFlight) {
        again = true;
        return;
      }
      inFlight = true;
      try {
        do {
          again = false;
          const { summary, session } = workspace.getState();
          if (summary === null) break;
          let next: Partial<ProblemsState>;
          try {
            const result = await engine().diagnostics();
            if ("ok" in result) next = failure(result.message);
            else {
              const now = workspace.getState();
              // a result for another project or revision is dropped: the change that moved on pulls again
              if (
                now.session !== session ||
                now.summary?.revision !== result.revision
              )
                continue;
              next = {
                status: "ready",
                revision: result.revision,
                diagnostics: result.diagnostics,
                sections: problemSections(result.diagnostics, result.registry),
                registry: result.registry,
                documentation: result.documentation,
                message: null,
              };
            }
          } catch (error) {
            next = failure(messageOf(error));
          }
          if (workspace.getState().session !== session) continue;
          set(next);
        } while (again);
      } finally {
        inFlight = false;
      }
    }

    const failure = (message: string): Partial<ProblemsState> => ({
      status: "failed",
      message,
    });

    let shown: { session: number; revision: number | null } = {
      session: -1,
      revision: null,
    };
    const follow = (state: WorkspaceState): void => {
      const revision = state.summary?.revision ?? null;
      if (state.session === shown.session && revision === shown.revision)
        return;
      const sessionChanged = state.session !== shown.session;
      shown = { session: state.session, revision };
      if (revision === null) {
        set({ ...INITIAL, view: get().view });
        return;
      }
      if (sessionChanged)
        set({ ...INITIAL, view: get().view, status: "loading" });
      else if (get().status === "ready") set({ status: "refreshing" });
      schedule(() => void pull());
    };
    // the first state comes after the initialiser returns
    queueMicrotask(() => {
      workspace.subscribe(follow);
      follow(workspace.getState());
    });

    options.pluginsKey?.subscribe(({ pluginsKey }, prev) => {
      if (pluginsKey === prev.pluginsKey) return;
      if (workspace.getState().summary === null) return;
      if (get().status === "ready") set({ status: "refreshing" });
      schedule(() => void pull());
    });

    return {
      ...INITIAL,

      show(view, focus = null) {
        if (focus === null) {
          set({ open: true, view, focus });
          return;
        }
        // the problem must be listed: no filter, and its file's group open
        const collapsed = new Set(get().collapsed);
        collapsed.delete(groupKey(view, focus.split("\0")[0] ?? ""));
        set({ open: true, view, focus, filter: NO_FILTER, collapsed });
      },

      toggleGroup(view, path) {
        const collapsed = new Set(get().collapsed);
        const key = groupKey(view, path);
        if (!collapsed.delete(key)) collapsed.add(key);
        set({ collapsed });
      },

      setFilter(filter) {
        set({ filter });
      },

      toggle(view) {
        const { open, view: current } = get();
        if (open && current === view) get().close();
        else get().show(view);
      },

      close() {
        set({ open: false, focus: null });
      },

      async goTo(d) {
        const ws = () => workspace.getState();
        const summary = ws().summary;
        if (summary === null) return;
        const target = problemTarget(d, summary.workflows);
        if (target.kind === "file") {
          await ws().openFile(target.path);
          if (!readOnly()) ws().revealCode(target.path, d.range);
          return;
        }
        // an active tab is not reloaded, so its selection and viewport are kept
        if (
          ws().activeTab !==
          tabFor({ path: target.path, name: target.workflow }).id
        )
          await ws().openWorkflow(target.path, target.workflow);
        const { content, tabs, activeTab } = ws();
        const tab = tabs.find((t) => t.id === activeTab);
        if (tab === undefined) return;
        const node =
          content.status === "ready"
            ? nodeAtRange(content.projection, d.path, d.range)
            : null;
        if (node !== null) {
          await ws().select(node);
          ws().focusOn(node);
          if (tab.mode !== "graph" && !readOnly())
            ws().revealCode(d.path, d.range);
          return;
        }
        if (readOnly()) return;
        if (tab.mode === "graph") ws().setMode(tab.id, "split");
        ws().revealCode(d.path, d.range);
      },

      async describe(d) {
        const target = get().documentation[problemKey(d)];
        if (d.open === undefined || target === undefined || readOnly()) return;
        const ws = () => workspace.getState();
        if (target.kind === "popup") {
          const opener =
            typeof document === "undefined"
              ? null
              : (document.activeElement as HTMLElement | null);
          await openPopup({ at: target.at, opener, focus: target.field });
          return;
        }
        if (target.kind === "schema") {
          // no file yet: it is created from the params block as one undo step first (ADR 0079)
          if (target.create) {
            const created = await schema.create(target.path);
            if (created !== "exists" && (created === null || !created.ok)) {
              set({
                notice:
                  created?.message ?? "Open a project to create the schema.",
              });
              return;
            }
          }
          if ((await ws().openPath(target.path)) === "missing") {
            set({
              notice: `${target.path} doesn't exist in this project yet.`,
            });
            return;
          }
          // the Parameters page, in Form at the field
          pageStore.getState().setMode(target.path, "graph");
          schema.select(target.path, target.param, "description");
          return;
        }
        const opened = await ws().openPath(target.path);
        if (opened === "missing") {
          set({ notice: `${target.path} doesn't exist in this project yet.` });
          return;
        }
        // a page turns to Split in revealCode; the active tab is about another file then
        if (opened !== "page") {
          const tab = ws().tabs.find((t) => t.id === ws().activeTab);
          if (tab?.mode === "graph") ws().setMode(tab.id, "split");
        }
        ws().revealCode(target.path, target.range);
      },

      async applyFix(d) {
        const { revision } = get();
        if (d.fix === undefined || revision === null) return null;
        const mine = workspace.getState().session;
        set({ applying: problemKey(d), notice: null });
        try {
          const outcome = await workspace
            .getState()
            .applyFix(d.fix, revision, mine);
          set({
            notice: outcome.ok ? `Applied: ${d.fix.title}` : outcome.message,
          });
          // no retry: the file changed, so the user decides again on fresh problems
          if (!outcome.ok) void pull();
          return outcome;
        } finally {
          // an overlapping fix that started later keeps its own marker
          if (get().applying === problemKey(d)) set({ applying: null });
        }
      },
    };
  });
}

export const problemsStore = createProblemsStore({
  engine: getEngine,
  workspace: canvasStore,
  pluginsKey: pluginStore,
});

export function useProblems<T>(
  selector: (state: ProblemsState & ProblemsActions) => T,
): T {
  return useStore(problemsStore, selector);
}
