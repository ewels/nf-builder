import { useEffect } from "react";
import { canvasStore } from "../canvas/canvas-store";
import { canvasCommands } from "../canvas/viewport";
import { isReadOnly } from "../read-only/read-only-store";
import { shownMode } from "../views/view-mode";
import { pageKeyAction } from "./page-keys";
import { onWorkflowPage } from "./page-store";
import { focusPaletteSearch } from "./palette-focus";

/** `/` focuses the palette search; F and L fit and lay out the active workflow canvas (F-701, UX-70). */
export function usePageKeys(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // the palette and the canvas belong to the Workflow page (F-719)
      if (!onWorkflowPage()) return;
      const readOnly = isReadOnly();
      const action = pageKeyAction(event, { readOnly });
      if (action === null) return;
      if (action === "search") {
        if (focusPaletteSearch()) event.preventDefault();
        return;
      }
      const state = canvasStore.getState();
      const tab = state.tabs.find((t) => t.id === state.activeTab);
      if (state.summary === null || tab?.kind !== "workflow") return;
      // the canvas isn't shown in Code mode
      if (shownMode(tab.mode, readOnly) === "code") return;
      const commands = canvasCommands(tab.id);
      if (commands === null) return;
      event.preventDefault();
      if (action === "fit") commands.fit();
      else commands.layoutAll();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);
}
