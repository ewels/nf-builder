// Which page the builder shows (F-719, ADR 0131): Workflow or one of the rail's pages. Session state only; below 1024 px
// there is no rail, so Workflow shows and widening brings the page back.
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { isReadOnly, useReadOnly } from "../read-only/read-only-store";

export type Page =
  | "workflow"
  | "params"
  | "samplesheets"
  | "config"
  | "metro"
  | "docs"
  | "github"
  | "settings";

export interface PageState {
  readonly page: Page;
  /** True from a page opening until that page has taken the focus. */
  readonly focusPending: boolean;
  open(page: Page): void;
  reset(): void;
  clearFocus(): void;
}

export const pageStore = createStore<PageState>()((set, get) => ({
  page: "workflow",
  focusPending: false,
  open: (page) => {
    if (get().page !== page) set({ page, focusPending: true });
  },
  reset: () => set({ page: "workflow", focusPending: false }),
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
