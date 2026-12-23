// Whether closing the page would lose work (IO-01): the decision, without the browser (AR-31).
import type { SaveState } from "../workspace/types";

/**
 * True while something isn't in IndexedDB yet: a save pending or in flight (the 500 ms autosave debounce), a failed
 * save, or a Code view draft that was refused or is still waiting to be sent (ADR 0048; kept only in the editor). Changes the
 * open GitHub-linked project hasn't pushed count too (F-410, ADR 0114 point 7); the layout sidecar doesn't (ADR 0118 point 1). A
 * running push counts until it ends (F-722).
 */
export function hasUnsavedWork(input: {
  readonly hasProject: boolean;
  readonly save: SaveState;
  readonly drafts: number;
  readonly unpushed?: number;
  /** A push is running, for any project (F-722). */
  readonly pushing?: boolean;
  /** A repository is being created, or one isn't linked yet: a reload would lose the only record of it (F-725). */
  readonly linking?: boolean;
}): boolean {
  if (input.drafts > 0 || input.pushing === true || input.linking === true)
    return true;
  if (input.hasProject && (input.unpushed ?? 0) > 0) return true;
  return input.hasProject && input.save.status !== "saved";
}

/** The `beforeunload` handler: asks the browser to confirm leaving. */
export function confirmLeave(event: BeforeUnloadEvent): void {
  event.preventDefault();
  event.returnValue = "";
}
