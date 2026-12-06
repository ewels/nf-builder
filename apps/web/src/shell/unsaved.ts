// Whether closing the page would lose work (IO-01): the decision, without the browser (AR-31).
import type { SaveState } from "../workspace/types";

/**
 * True while something isn't in IndexedDB yet: a save pending or in flight (the 500 ms autosave debounce), a failed
 * save, or a Code view draft that was refused or is still waiting to be sent (ADR 0048; kept only in the editor).
 */
export function hasUnsavedWork(input: {
  readonly hasProject: boolean;
  readonly save: SaveState;
  readonly drafts: number;
}): boolean {
  if (input.drafts > 0) return true;
  return input.hasProject && input.save.status !== "saved";
}

/** The `beforeunload` handler: asks the browser to confirm leaving. */
export function confirmLeave(event: BeforeUnloadEvent): void {
  event.preventDefault();
  event.returnValue = "";
}
