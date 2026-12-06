import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";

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
