import { useEffect, useSyncExternalStore } from "react";
import { draftCount, subscribeDrafts } from "../code/draft-registry";
import { useLinkPending } from "../github/link-store";
import { usePushing } from "../github/push-store";
import { useGithubSync } from "../github/sync-store";
import { useProjects } from "../project/project-store";
import { confirmLeave, hasUnsavedWork } from "./unsaved";

/** Registers a `beforeunload` prompt only while work isn't in IndexedDB yet, the linked project has unpushed changes, a push is running or a repository is being created or isn't linked yet, so a normal reload never asks (IO-01). */
export function useUnsavedGuard(): void {
  const save = useProjects((s) => s.status.save);
  const drafts = useSyncExternalStore(subscribeDrafts, draftCount, draftCount);
  const projectId = useProjects((s) => s.status.current?.id ?? null);
  const hasProject = projectId !== null;
  const unpushed = useGithubSync((s) =>
    s.current?.kind === "ok" && s.currentId === projectId ? s.current.count : 0,
  );
  const pushing = usePushing();
  const linking = useLinkPending();
  const unsaved = hasUnsavedWork({
    hasProject,
    save,
    drafts,
    unpushed,
    pushing,
    linking,
  });
  useEffect(() => {
    if (!unsaved) return;
    window.addEventListener("beforeunload", confirmLeave);
    return () => window.removeEventListener("beforeunload", confirmLeave);
  }, [unsaved]);
}
