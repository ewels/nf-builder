// The Samplesheets page's store (F-721, AR-30): the engine's listing, pulled once per revision, what is picked on the
// page, and its three actions. The file shown is the page's file in the page store; the engine decides what the files
// look like (AR-31).
import {
  type ApplyOutcome,
  commandLabel,
  type EditCommand,
  type SamplesheetRow,
  type SamplesheetsView,
} from "@nf-builder/engine";
import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";
import {
  canvasStore,
  type WorkspaceActions,
  type WorkspaceState,
} from "../canvas/canvas-store";
import { getEngine } from "../engine/engine-client";
import { PAGE_PATHS } from "../shell/page-files";
import { type PageState, pageStore } from "../shell/page-store";
import {
  createRevisionViews,
  NOT_PULLED,
  type PulledView,
} from "../workspace/revision-views";
import type { PageEngineApi } from "../workspace/types";

export type SheetSelection =
  | { readonly kind: "none" }
  | { readonly kind: "linked"; readonly row: SamplesheetRow }
  | {
      readonly kind: "unlinked";
      readonly path: string;
      readonly columns: number;
    };

/** `adding` and `row` hold only while the page's chosen path is still `path`, so opening a file from elsewhere wins. */
export type SheetOverlay =
  | { readonly kind: "adding"; readonly path: string | null }
  | {
      readonly kind: "row";
      readonly param: string;
      readonly path: string | null;
    };

export function selectSheet(
  view: SamplesheetsView,
  path: string | null,
  overlay: SheetOverlay | null,
): SheetSelection {
  const unlinked = (at: string): SheetSelection | null => {
    const found = view.unlinked.find((u) => u.path === at);
    if (found) return { kind: "unlinked", ...found };
    return null;
  };
  /** A JSON file of the project that isn't listed: one that stopped being a samplesheet schema, say. */
  const unlisted = (at: string): SheetSelection | null =>
    view.files.some((f) => f.path === at)
      ? { kind: "unlinked", path: at, columns: 0 }
      : null;
  const linked = (test: (r: SamplesheetRow) => boolean) => {
    const row = view.linked.find(test);
    return row ? ({ kind: "linked", row } as const) : null;
  };
  const picked =
    overlay?.kind === "row" && overlay.path === path
      ? linked((r) => r.param === overlay.param)
      : null;
  const chosen =
    path === null
      ? null
      : (linked((r) => r.path === path) ?? unlinked(path) ?? unlisted(path));
  const fallback = PAGE_PATHS.samplesheets;
  return (
    picked ??
    chosen ??
    linked(() => true) ??
    (view.unlinked[0] ? unlinked(view.unlinked[0].path) : null) ??
    unlisted(fallback) ?? { kind: "none" }
  );
}

/** `assets/schema_<param>.json`, then `_2`, `_3`, ... while a file has the name. */
export function freshSheetPath(
  param: string,
  files: readonly { readonly path: string }[],
): string {
  const taken = new Set(files.map((f) => f.path));
  const base = `assets/schema_${param}`;
  let path = `${base}.json`;
  for (let n = 2; taken.has(path); n++) path = `${base}_${n}.json`;
  return path;
}

export interface SamplesheetsState extends PulledView<SamplesheetsView> {
  readonly overlay: SheetOverlay | null;
  /** What the last action did, for a status line; why one was refused is shown where it was asked. */
  readonly notice: string | null;
  /** Keeps the listing up to date until the returned release is called. */
  watch(): () => void;
  startAdding(): void;
  cancelAdding(): void;
  chooseRow(row: SamplesheetRow): void;
  chooseUnlinked(path: string): void;
  create(
    param: string,
    path: string,
    columns: "record" | "blank",
  ): Promise<ApplyOutcome | null>;
  link(
    param: string,
    path: string,
    from?: string,
  ): Promise<ApplyOutcome | null>;
  unlink(param: string): Promise<ApplyOutcome | null>;
}

const EMPTY = {
  ...NOT_PULLED,
  overlay: null,
  notice: null,
} as const;

/** The one key of the listing: it is a view of the whole project. */
const LISTING = "samplesheets";

export function createSamplesheetsStore(options: {
  engine: () => PageEngineApi;
  workspace: StoreApi<WorkspaceState & WorkspaceActions>;
  pages: StoreApi<PageState>;
  schedule?: (fn: () => void) => void;
}): StoreApi<SamplesheetsState> {
  const { engine, workspace, pages } = options;
  return createStore<SamplesheetsState>()((set, get) => {
    /** What each create and link showed, by its undo step's label, so that redo shows it again. */
    const made = new Map<string, { param: string; path: string }>();
    const chosen = (): string | null => pages.getState().files.samplesheets;
    const choose = (path: string): void =>
      pages.getState().chooseFile("samplesheets", path);

    const views = createRevisionViews<SamplesheetsView>({
      workspace,
      schedule: options.schedule,
      revisionOf: () => get().revision,
      load: () => engine().samplesheets(),
      update: (_, patch) => set(patch),
      reset: () => {
        made.clear();
        set(EMPTY);
      },
    });

    const send = (
      command: EditCommand,
      done: () => void,
    ): Promise<ApplyOutcome | null> =>
      views.send(
        () => command,
        (outcome) => {
          if (!outcome.ok) {
            set({ notice: null, revision: null });
            return;
          }
          set({ notice: commandLabel(command) });
          done();
        },
      );

    /** The page shows the param's row of the file at `path`. */
    const showRow = (param: string, path: string): void => {
      choose(path);
      set({ overlay: { kind: "row", param, path } });
    };
    /** The same after a command, noted for its redo. */
    const showMade = (
      command: EditCommand,
      param: string,
      path: string,
    ): void => {
      made.set(commandLabel(command), { param, path });
      showRow(param, path);
    };

    // a file opened from elsewhere wins, the one already chosen too (ADR 0131)
    pages.subscribe((state, before) => {
      if (state.opens !== before.opens && get().overlay !== null)
        set({ overlay: null });
    });
    // redo puts the file back on the page's choice; it doesn't open the page, and it leaves a form being filled in
    workspace.subscribe(({ historyNotice }, before) => {
      if (historyNotice === before.historyNotice) return;
      const label = historyNotice?.match(/^Redone: (.*)$/)?.[1];
      const again = label === undefined ? undefined : made.get(label);
      if (again && get().overlay?.kind !== "adding")
        showRow(again.param, again.path);
    });

    return {
      ...EMPTY,

      watch: () => views.watch(LISTING),

      startAdding: () => set({ overlay: { kind: "adding", path: chosen() } }),
      cancelAdding: () => set({ overlay: null }),

      chooseRow(row) {
        if (row.path !== null) choose(row.path);
        set({ overlay: { kind: "row", param: row.param, path: chosen() } });
      },

      chooseUnlinked(path) {
        choose(path);
        set({ overlay: null });
      },

      create(param, path, columns) {
        const command = {
          kind: "createSamplesheet",
          param,
          path,
          columns,
        } as const;
        return send(command, () => {
          // the new file opens in its form (ADR 0132)
          pages.getState().setMode(path, "graph");
          showMade(command, param, path);
        });
      },

      link(param, path, from) {
        const command = {
          kind: "linkSamplesheet",
          param,
          path,
          ...(from === undefined ? {} : { from }),
        } as const;
        return send(command, () => showMade(command, param, path));
      },

      unlink: (param) =>
        send({ kind: "unlinkSamplesheet", param }, () =>
          set({ overlay: null }),
        ),
    };
  });
}

export const samplesheetsStore = createSamplesheetsStore({
  engine: getEngine,
  workspace: canvasStore,
  pages: pageStore,
});

export function useSamplesheets<T>(
  selector: (state: SamplesheetsState) => T,
): T {
  return useStore(samplesheetsStore, selector);
}
