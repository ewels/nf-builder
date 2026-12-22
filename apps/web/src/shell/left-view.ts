import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { expandColumn } from "../layout/layout-store";
import { showWorkflow } from "./page-store";

export type LeftView = "components" | "files";

/**
 * Which view the left column shows; the `/` key switches it to Components before it focuses the search (F-701). The
 * search text is here so that it outlives the column, which leaves with the Workflow page (F-719).
 */
export const leftViewStore = createStore<{
  readonly view: LeftView;
  setView(view: LeftView): void;
  readonly query: string;
  setQuery(query: string): void;
}>()((set) => ({
  view: "components",
  setView: (view) => set({ view }),
  query: "",
  setQuery: (query) => set({ query }),
}));

export const useLeftView = (): [LeftView, (view: LeftView) => void] => [
  useStore(leftViewStore, (s) => s.view),
  leftViewStore.getState().setView,
];

/**
 * Shows the Files view, expanding the left column, and puts focus on its tree (UX-20, ADR 0103). The panel stays `hidden`
 * and the tree draws its rows only after React has shown it, so the focus is tried on the next frames, up to a second.
 */
export function openFilesView(): void {
  showWorkflow();
  expandColumn("left");
  leftViewStore.getState().setView("files");
  let frames = 0;
  const focusTree = () => {
    const panel = document.getElementById("left-panel-files");
    const target =
      panel?.querySelector<HTMLElement>('[role="treeitem"][tabindex="0"]') ??
      panel?.querySelector<HTMLElement>('[role="treeitem"]');
    if (target != null) target.focus();
    else if (++frames < 60) requestAnimationFrame(focusTree);
  };
  requestAnimationFrame(focusTree);
}
