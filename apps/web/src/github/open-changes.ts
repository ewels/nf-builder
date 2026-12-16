// Shows a change in the Changes tab (F-411, UX-63, ADR 0117 point 14): selects the path, then opens the tab. The push dialog calls it
// when a changed path is chosen.

import { canvasStore, type WorkspaceActions } from "../canvas/canvas-store";
import { type GithubSyncStore, githubSync } from "./sync-store";

export interface OpenChangesDeps {
  sync(): GithubSyncStore;
  workspace(): Pick<WorkspaceActions, "openChanges">;
}

const defaultDeps: OpenChangesDeps = {
  sync: githubSync,
  workspace: () => canvasStore.getState(),
};

export async function openChanges(
  path: string | null,
  deps: OpenChangesDeps = defaultDeps,
): Promise<void> {
  deps.sync().getState().selectChange(path, { focus: true });
  await deps.workspace().openChanges();
}
