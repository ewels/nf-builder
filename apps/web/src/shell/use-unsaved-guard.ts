import { useEffect, useSyncExternalStore } from "react";
import { draftCount, subscribeDrafts } from "../code/draft-registry";
import { useProjects } from "../project/project-store";
import { confirmLeave, hasUnsavedWork } from "./unsaved";

/** Registers a `beforeunload` prompt only while work isn't in IndexedDB yet, so a normal reload never asks (IO-01). */
export function useUnsavedGuard(): void {
  const save = useProjects((s) => s.status.save);
  const hasProject = useProjects((s) => s.status.current !== null);
  const drafts = useSyncExternalStore(subscribeDrafts, draftCount, draftCount);
  const unsaved = hasUnsavedWork({ hasProject, save, drafts });
  useEffect(() => {
    if (!unsaved) return;
    window.addEventListener("beforeunload", confirmLeave);
    return () => window.removeEventListener("beforeunload", confirmLeave);
  }, [unsaved]);
}
