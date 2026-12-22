import { useEffect } from "react";
import { canvasStore } from "../canvas/canvas-store";
import { isReadOnly } from "../read-only/read-only-store";
import { onWorkflowPage } from "../shell/page-store";
import { focusInside, refocusAfterSwitch } from "./focus-after-switch";
import {
  type ModeOption,
  modesFor,
  type ViewMode,
  type ViewModeKey,
  viewModeForKey,
} from "./view-mode";

/** Switches to the mode a G, S or C press picks among `modes`, keeping the focus in `panelId` (UX-70, QA-11). */
export function switchModeOnKey(
  event: ViewModeKey & { preventDefault(): void },
  modes: readonly ModeOption[],
  panelId: string,
  choose: (mode: ViewMode) => void,
): void {
  const mode = viewModeForKey(event, modes);
  if (mode === null) return;
  event.preventDefault();
  const hadFocus = focusInside(document.getElementById(panelId));
  choose(mode);
  // a switch that removes the focused node (C) must not drop the focus on the body (QA-11)
  if (hadFocus) refocusAfterSwitch(panelId);
}

/** G, S and C switch the active tab's view mode (UX-70); typing into a field never does. */
export function useViewModeKeys(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // read-only (F-703): no shortcut, and the browser keeps its own keys
      if (isReadOnly()) return;
      // the tabs belong to the Workflow page (F-719)
      if (!onWorkflowPage()) return;
      const { activeTab, tabs, chooseMode } = canvasStore.getState();
      const tab = tabs.find((t) => t.id === activeTab);
      // a plain file tab shows code only, so it has no modes (F-309, F-605)
      if (tab === undefined) return;
      switchModeOnKey(
        event,
        modesFor(tab.kind, tab.path),
        "canvas-panel",
        (mode) => chooseMode(tab.id, mode),
      );
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);
}
