import { flushSync } from "react-dom";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { expandColumn } from "../layout/layout-store";

export type LeftView = "components" | "files";

/** Which view the left column shows; the `/` key switches it to Components before it focuses the search (F-701). */
export const leftViewStore = createStore<{
  readonly view: LeftView;
  setView(view: LeftView): void;
}>()((set) => ({
  view: "components",
  setView: (view) => set({ view }),
}));

export const useLeftView = (): [LeftView, (view: LeftView) => void] => [
  useStore(leftViewStore, (s) => s.view),
  leftViewStore.getState().setView,
];

/** Shows the Files view, expanding the left column, and puts focus on its tree (UX-20, ADR 0103). */
export function openFilesView(): void {
  expandColumn("left");
  flushSync(() => leftViewStore.getState().setView("files"));
  const panel = document.getElementById("left-panel-files");
  const target =
    panel?.querySelector<HTMLElement>('[role="treeitem"][tabindex="0"]') ??
    panel?.querySelector<HTMLElement>('[role="treeitem"]') ??
    panel;
  target?.focus();
}
