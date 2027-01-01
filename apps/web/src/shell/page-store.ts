// Which page the builder shows (F-719, ADR 0131): Workflow or one of the rail's pages. Session state only; below 1024 px
// there is no rail, so Workflow shows and widening brings the page back.
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { isReadOnly, useReadOnly } from "../read-only/read-only-store";
import type { ViewMode } from "../views/view-mode";
import { movedPath, PAGE_PATHS, pageForPath } from "./page-files";

export type Page =
  | "workflow"
  | "params"
  | "samplesheets"
  | "config"
  | "metro"
  | "docs"
  | "github"
  | "settings";

/** The pages that edit a file. */
export type FilePage = "params" | "samplesheets" | "config" | "metro";

/** The pages with more than one file, and the one last picked. */
interface ChosenFiles {
  readonly config: string | null;
  readonly samplesheets: string | null;
  readonly metro: string | null;
}

export interface PageState {
  readonly page: Page;
  /** True from a page opening until that page has taken the focus. */
  readonly focusPending: boolean;
  /** How many times `openFile` was called, so a page can tell that a file was opened again (ADR 0131). */
  readonly opens: number;
  readonly files: ChosenFiles;
  /** The view mode of each page file, by path (ADR 0132). */
  readonly modes: Readonly<Record<string, ViewMode>>;
  open(page: Page): void;
  /** Opens a page on a file; while read-only it is only recorded, and widening shows it. */
  openFile(page: FilePage, path: string): void;
  /** A pick from the page's own list: the focus stays. */
  chooseFile(page: keyof ChosenFiles, path: string): void;
  setMode(path: string, mode: ViewMode): void;
  /** Files that moved (or whose folder did) keep their place and mode; deleted ones lose them. */
  follow(
    moves: readonly { readonly from: string; readonly to: string }[],
    deleted: ReadonlySet<string>,
  ): void;
  reset(): void;
  clearFocus(): void;
  /**
   * The page shown has something to finish before it goes (F-727): `leave` says null when it hasn't, and the switch is
   * then at once. Returns the removal of the hold.
   */
  hold(leave: Leave): () => void;
  /** Resolves once no switch waits on a hold; null when none does. */
  settled(): Promise<void> | null;
}

export type Leave = () => Promise<void> | null;

const NO_FILES: ChosenFiles = {
  config: null,
  samplesheets: null,
  metro: null,
};

/** The file a page works on; null for a page without one, or a Samplesheet page with none picked. */
function fileOf(page: Page, files: ChosenFiles): string | null {
  switch (page) {
    case "params":
      return PAGE_PATHS.params;
    case "metro":
      return files.metro ?? PAGE_PATHS.metro;
    case "config":
      return files.config ?? PAGE_PATHS.config;
    case "samplesheets":
      return files.samplesheets;
    default:
      return null;
  }
}

const holds = new Set<Leave>();
/** Counts the switches, so that a waiting one that was replaced or dropped does nothing. */
let switches = 0;
/** Who waits for the switch that waits on a hold; null when none does. */
let waiting: (() => void)[] | null = null;

const done = (): void => {
  const settled = waiting;
  waiting = null;
  for (const resolve of settled ?? []) resolve();
};

/** Applies a switch of what is shown, after the holds when it `leaves` something. It replaces a waiting one. */
function switchShown(leaves: boolean, apply: () => void): void {
  const mine = ++switches;
  const waits = (leaves ? [...holds] : []).flatMap((leave) => leave() ?? []);
  if (waits.length === 0) {
    apply();
    done();
    return;
  }
  waiting ??= [];
  void Promise.allSettled(waits).then(() => {
    if (mine !== switches) return;
    apply();
    done();
  });
}

export const pageStore = createStore<PageState>()((set, get) => ({
  page: "workflow",
  focusPending: false,
  opens: 0,
  files: NO_FILES,
  modes: {},
  open: (page) => {
    switchShown(get().page !== page, () => {
      if (get().page !== page) set({ page, focusPending: true });
    });
  },
  openFile: (page, path) => {
    const leaves = (): boolean =>
      get().page !== page || fileOf(page, get().files) !== path;
    switchShown(leaves(), () => {
      const now = get();
      const changed = leaves();
      set({
        opens: now.opens + 1,
        page,
        files: page === "params" ? now.files : { ...now.files, [page]: path },
        focusPending: !isReadOnly() && (changed || now.focusPending),
      });
    });
  },
  chooseFile: (page, path) => {
    const apply = () => set({ files: { ...get().files, [page]: path } });
    if (get().page !== page) {
      apply();
      return;
    }
    const { files } = get();
    switchShown(
      fileOf(page, { ...files, [page]: path }) !== fileOf(page, files),
      apply,
    );
  },
  setMode: (path, mode) => {
    const apply = () => set({ modes: { ...get().modes, [path]: mode } });
    if (fileOf(get().page, get().files) !== path) {
      apply();
      return;
    }
    // only Code takes the map or form away
    switchShown(mode === "code" && get().modes[path] !== "code", apply);
  },
  follow: (moves, deleted) => {
    // a move deletes the old path: it is the new one that must still be there
    const to = (path: string): string | null => {
      const at = movedPath(path, moves);
      return deleted.has(at) ? null : at;
    };
    const { files, modes } = get();
    const config = files.config === null ? null : to(files.config);
    set({
      files: {
        // a config file renamed to another kind of file isn't the Config page's any more
        config:
          config === null || pageForPath(config) !== "config" ? null : config,
        samplesheets:
          files.samplesheets === null ? null : to(files.samplesheets),
        metro: files.metro === null ? null : to(files.metro),
      },
      modes: Object.fromEntries(
        Object.entries(modes).flatMap(([path, mode]) => {
          const at = to(path);
          return at === null ? [] : [[at, mode]];
        }),
      ),
    });
  },
  reset: () => {
    switches++;
    set({ page: "workflow", focusPending: false, files: NO_FILES, modes: {} });
    done();
  },
  clearFocus: () => set({ focusPending: false }),
  hold: (leave) => {
    holds.add(leave);
    return () => void holds.delete(leave);
  },
  settled: () => {
    const queue = waiting;
    return queue === null
      ? null
      : new Promise<void>((resolve) => queue.push(resolve));
  },
}));

export const showWorkflow = (): void => pageStore.getState().open("workflow");

/** The page shown: Workflow while read-only (UX-04). */
export const currentPage = (): Page =>
  isReadOnly() ? "workflow" : pageStore.getState().page;

export function usePage(): Page {
  const page = useStore(pageStore, (s) => s.page);
  return useReadOnly() ? "workflow" : page;
}

export const onWorkflowPage = (): boolean => currentPage() === "workflow";

/** The file the current page shows, or null. */
export const shownPath = (): string | null =>
  fileOf(currentPage(), pageStore.getState().files);

/** Whether the current page shows `path`; its form or map then makes room for the code (ADR 0132). */
export function revealOnPage(path: string): boolean {
  if (shownPath() !== path) return false;
  const { modes, setMode } = pageStore.getState();
  if ((modes[path] ?? "graph") === "graph") setMode(path, "split");
  return true;
}
