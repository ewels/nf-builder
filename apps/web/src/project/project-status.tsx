// Presentational pieces of the project UI (F-202): save-state text, the storage warning and the canvas area's messages.
import type { LoadProgress } from "@nf-builder/engine";
import type { JSX } from "react";
import { LoadingState } from "../ui/state";
import type { SaveState, WorkspaceStatus } from "../workspace/types";

export function saveLabel(hasProject: boolean, save: SaveState): string {
  if (!hasProject) return "Nothing to save";
  if (save.status === "saving") return "Saving…";
  if (save.status === "failed") return "Save failed";
  return "Saved in this browser";
}

export function formatOpening(name: string, p: LoadProgress | null): string {
  if (p === null) return `Opening ${name}`;
  if (p.phase === "modelling") return `Opening ${name}: Modelling…`;
  const verb = p.phase === "parsing" ? "Parsing" : "Loading";
  return p.total === 0
    ? `Opening ${name}: ${verb}…`
    : `Opening ${name}: ${verb} ${p.done} of ${p.total} files`;
}

/** Whether the app runs in a frame. Reading `window.top` can throw across origins, which also means framed. */
export function isFramed(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function CanvasPlaceholder({
  status,
  started,
}: {
  readonly status: WorkspaceStatus;
  /** Whether the app has finished starting; before that there is nothing to report yet. */
  readonly started: boolean;
}): JSX.Element {
  if (status.storage === "unavailable")
    return (
      <p className="muted">
        Projects can't be stored in this browser:{" "}
        {status.storageError ?? "storage is unavailable."}
      </p>
    );
  // the database upgrade is waiting for other tabs to close (F-407)
  if (status.storage === "starting" && status.storageError)
    return (
      <p className="muted" role="status">
        {status.storageError}
      </p>
    );
  if (status.opening) {
    const { project, progress } = status.opening;
    const text = formatOpening(project.name, progress);
    return (
      <LoadingState>
        {text}
        {progress && progress.total > 0 ? (
          <progress
            max={progress.total}
            value={progress.done}
            aria-label={text}
          />
        ) : null}
      </LoadingState>
    );
  }
  if (status.openError)
    return (
      <p className="muted" role="alert">
        Couldn't open {status.openError.project.name}:{" "}
        {status.openError.message}
      </p>
    );
  if (status.current) return <p className="muted">No workflow open</p>;
  if (!started) return <LoadingState>Starting…</LoadingState>;
  return <p className="muted">No project open</p>;
}
