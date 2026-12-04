import type { ReadOnlyReason, RegistryFolder } from "@nf-builder/engine";
import type { JSX } from "react";
import { lazy, Suspense, useState } from "react";
import { CanvasErrorBoundary } from "../canvas/canvas-error-boundary";
import "./code.css";
import type { PaneSyncState } from "./text-sync";

// The editor is in this chunk only, so nothing of it loads before the first Split or Code view (AR-32, QA-01).
const CodeEditor = lazy(() => import("./code-editor"));

/** The status line text of a sync state (empty when there is nothing to say). */
function syncText(state: PaneSyncState): string {
  switch (state.status) {
    case "idle":
      return "";
    case "pending":
      return "Applying…";
    case "refused":
      return `Not applied: ${state.message} The graph shows the last version that parsed.`;
    case "failed":
      return state.message;
  }
}

/** The line a read-only file shows beside its path (IO-02, FI-22). `folder` is the registry folder of a `registry` file. */
export function readOnlyText(
  reason: ReadOnlyReason,
  folder: RegistryFolder | null,
): string {
  if (reason === "managed")
    return "Read-only: nf-builder keeps .nf-builder/ up to date itself.";
  const what =
    folder === null ? "registry module" : `registry module ${folder.module}`;
  return `Read-only: ${what}. Make a local copy to edit it.`;
}

/**
 * Why a file can't be edited, with Make local copy for a registry file where `onLocalCopy` is given (F-506, FI-22).
 * Presentational.
 */
export function ReadOnlyCodeNote({
  reason,
  folder,
  onLocalCopy,
}: {
  readonly reason: ReadOnlyReason;
  readonly folder: RegistryFolder | null;
  readonly onLocalCopy?: () => void;
}): JSX.Element {
  return (
    <>
      <span className="code-pane-readonly">{readOnlyText(reason, folder)}</span>
      {reason === "registry" && onLocalCopy !== undefined ? (
        <button
          type="button"
          className="code-pane-action"
          data-action="make-local-copy"
          onClick={onLocalCopy}
        >
          Make local copy
        </button>
      ) : null}
    </>
  );
}

/** The code of a workflow's file (UX-27): its path, the editor and a status line. */
export function CodePane({
  path,
  readOnly = null,
  registry = null,
  onLocalCopy,
}: {
  readonly path: string;
  /** Why the file can't be edited (F-210, IO-02, FI-22), or null. */
  readonly readOnly?: ReadOnlyReason | null;
  /** The registry folder the file lies in, for the reason (F-506). */
  readonly registry?: RegistryFolder | null;
  /** Make local copy for a registry file; left out where editing isn't offered (F-703). */
  readonly onLocalCopy?: () => void;
}): JSX.Element {
  const [state, setState] = useState<PaneSyncState>({ status: "idle" });
  return (
    <section className="code-pane" aria-label={`Code of ${path}`}>
      <header className="code-pane-header">
        <span className="code-pane-path">{path}</span>
        {readOnly === null ? null : (
          <ReadOnlyCodeNote
            reason={readOnly}
            folder={registry}
            onLocalCopy={onLocalCopy}
          />
        )}
        <span
          className="code-pane-status"
          role="status"
          data-sync={state.status}
        >
          {syncText(state)}
        </span>
      </header>
      <div className="code-pane-body">
        <CanvasErrorBoundary message="The code editor couldn't load. Reload the page.">
          <Suspense fallback={<p className="muted">Loading editor…</p>}>
            <CodeEditor
              path={path}
              readOnly={readOnly !== null}
              onSync={setState}
            />
          </Suspense>
        </CanvasErrorBoundary>
      </div>
    </section>
  );
}
