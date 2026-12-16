import { useEffect, useSyncExternalStore } from "react";
import { draftCount, subscribeDrafts } from "../code/draft-registry";
import { useGithubSync } from "../github/sync-store";
import { useProjects } from "../project/project-store";
import { confirmLeave, hasUnsavedWork } from "./unsaved";

/** Registers a `beforeunload` prompt only while work isn't in IndexedDB yet or the linked project has unpushed changes, so a normal reload never asks (IO-01). */
export function useUnsavedGuard(): void {
  const save = useProjects((s) => s.status.save);
  const hasProject = useProjects((s) => s.status.current !== null);
  const drafts = useSyncExternalStore(subscribeDrafts, draftCount, draftCount);
  const projectId = useProjects((s) => s.status.current?.id ?? null);
  const unpushed = useGithubSync((s) =>
    s.current?.kind === "ok" && s.currentId === projectId ? s.current.count : 0,
  );
  const unsaved = hasUnsavedWork({ hasProject, save, drafts, unpushed });
  useEffect(() => {
    if (!unsaved) return;
    window.addEventListener("beforeunload", confirmLeave);
    return () => window.removeEventListener("beforeunload", confirmLeave);
  }, [unsaved]);
}
