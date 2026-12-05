// The page-level keys of the builder (F-701, UX-70): `/` searches the palette, F fits the canvas, L lays it out. Pure:
// whether the app is read-only is passed in.
import { ignoredByShortcuts, type ViewModeKey } from "../views/view-mode";

export type PageKeyAction = "search" | "fit" | "layout";

export interface PageKeyEvent extends ViewModeKey {
  readonly shiftKey: boolean;
}

export interface PageKeyContext {
  /** Below 1024 px (F-703): nodes don't move, so L is inert; F only moves the viewport. */
  readonly readOnly: boolean;
}

/** The action a plain key press asks for, or null: text fields, the code editor, dialogs, modifiers and repeats keep their keys. */
export function pageKeyAction(
  e: PageKeyEvent,
  context: PageKeyContext,
): PageKeyAction | null {
  if (e.ctrlKey || e.metaKey || e.altKey || ignoredByShortcuts(e)) return null;
  // `/` needs Shift on some keyboard layouts
  if (e.key === "/") return "search";
  if (e.shiftKey) return null;
  const key = e.key.toLowerCase();
  if (key === "f") return "fit";
  if (key === "l") return context.readOnly ? null : "layout";
  return null;
}
