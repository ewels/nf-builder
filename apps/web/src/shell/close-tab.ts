// Closing a tab, and the project with its last tab (F-714, UX-20).
import { canvasStore } from "../canvas/canvas-store";
import { closeOpenProject } from "../project/project-store";
import { isReadOnly } from "../read-only/read-only-store";

interface CloseTabDeps {
  closeTab(id: string): Promise<void>;
  openTabs(): number;
  closeProject(): Promise<void>;
  readOnly(): boolean;
}

const live: CloseTabDeps = {
  closeTab: (id) => canvasStore.getState().closeTab(id),
  openTabs: () => canvasStore.getState().tabs.length,
  closeProject: closeOpenProject,
  readOnly: isReadOnly,
};

/** Closes the tab, then the project when no tab is left and the app isn't read-only; the welcome page follows. */
export async function closeTabOrProject(
  id: string,
  deps: CloseTabDeps = live,
): Promise<"tab" | "project"> {
  await deps.closeTab(id);
  if (deps.openTabs() > 0 || deps.readOnly()) return "tab";
  await deps.closeProject();
  return "project";
}
