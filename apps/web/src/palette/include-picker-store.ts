// The Include and Include pipeline dialog's state (F-314, ADR 0076): what it lists, and where the add goes once a choice
// is made. Session only; nothing is stored.
import type { IncludeCandidate, Point } from "@nf-builder/engine";
import { createStore } from "zustand/vanilla";

export interface IncludePick {
  readonly item: { readonly key: string; readonly label?: string };
  readonly kind: "include" | "pipeline";
  /** The scripts this project offers; for a pipeline it may be empty, and the dialog then opens on GitHub (F-414). */
  readonly candidates: readonly IncludeCandidate[];
  readonly at: Point | null;
}

interface IncludePickerState {
  readonly current: IncludePick | null;
  show(pick: IncludePick): void;
  close(): void;
}

export const includePickerStore = createStore<IncludePickerState>()((set) => ({
  current: null,
  show: (pick) => set({ current: pick }),
  close: () => set({ current: null }),
}));
