// The view mode of a page file (F-720, ADR 0132): kept per file for the session, as a tab keeps its own.
import { useEffect } from "react";
import { useStore } from "zustand";
import { canvasStore } from "../canvas/canvas-store";
import { isReadOnly } from "../read-only/read-only-store";
import { pageStore } from "../shell/page-store";
import { switchModeOnKey } from "./use-view-mode-keys";
import type { ModeOption, ViewMode } from "./view-mode";

/** The file's mode: its own, else the one last chosen (ADR 0127), else the form or map; pinned once shown. */
export function usePageMode(path: string): ViewMode {
  const own = useStore(pageStore, (s) => s.modes[path]);
  const mode = own ?? canvasStore.getState().preferredMode ?? "graph";
  useEffect(() => {
    if (own === undefined) pageStore.getState().setMode(path, mode);
  }, [path, own, mode]);
  return mode;
}

/** The mode shown where a page offers only some: the one remembered, else Split for Code, else the first. */
export function offeredMode(
  mode: ViewMode,
  modes: readonly ModeOption[],
): ViewMode {
  if (modes.some((m) => m.mode === mode)) return mode;
  if (mode === "code" && modes.some((m) => m.mode === "split")) return "split";
  return modes[0]?.mode ?? mode;
}

/** The user's own pick: the file takes it, and so do files opened later (UX-27, ADR 0127). */
export function choosePageMode(path: string, mode: ViewMode): void {
  pageStore.getState().setMode(path, mode);
  canvasStore.getState().rememberMode(mode);
}

/** G, S and C switch a page file's view mode (UX-70); typing into a field never does. */
export function usePageModeKeys(
  path: string,
  modes: readonly ModeOption[],
): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isReadOnly()) return;
      switchModeOnKey(event, modes, "page-panel", (mode) =>
        choosePageMode(path, mode),
      );
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [path, modes]);
}
