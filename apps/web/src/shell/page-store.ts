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
}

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

export const pageStore = createStore<PageState>()((set, get) => ({
  page: "workflow",
  focusPending: false,
  opens: 0,
  files: NO_FILES,
  modes: {},
  open: (page) => {
    if (get().page !== page) set({ page, focusPending: true });
  },
  openFile: (page, path) => {
    const now = get();
    const changed = now.page !== page || fileOf(page, now.files) !== path;
    set({
      opens: now.opens + 1,
      page,
      files: page === "params" ? now.files : { ...now.files, [page]: path },
      focusPending: !isReadOnly() && (changed || now.focusPending),
    });
  },
  chooseFile: (page, path) => set({ files: { ...get().files, [page]: path } }),
  setMode: (path, mode) => set({ modes: { ...get().modes, [path]: mode } }),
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
  reset: () =>
    set({ page: "workflow", focusPending: false, files: NO_FILES, modes: {} }),
  clearFocus: () => set({ focusPending: false }),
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
