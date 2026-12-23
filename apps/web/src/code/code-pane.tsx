import type { ReadOnlyReason, RegistryFolder } from "@nf-builder/engine";
import type { JSX } from "react";
import { lazy, Suspense, useState } from "react";
import { CanvasErrorBoundary } from "../canvas/canvas-error-boundary";
import { editorLanguageOf, LANGUAGE_NAMES } from "../files/file-kinds";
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
          className="btn btn-link btn-sm code-pane-action"
          data-action="make-local-copy"
          onClick={onLocalCopy}
        >
          Make local copy
        </button>
      ) : null}
    </>
  );
}

/** The code of a workflow's file (UX-27): the editor and, under it, a status line: cursor, language, the file's state. */
export function CodePane({
  path,
  readOnly = null,
  registry = null,
  onLocalCopy,
  mark,
  shared,
  wrap,
}: {
  readonly path: string;
  /** The offsets to highlight and keep in view (UX-85). */
  readonly mark?: { readonly start: number; readonly end: number } | null;
  /** Another editor on the page writes this file too. */
  readonly shared?: boolean;
  /** Wrap long lines. */
  readonly wrap?: boolean;
  /** Why the file can't be edited (F-210, IO-02, FI-22), or null. */
  readonly readOnly?: ReadOnlyReason | null;
  /** The registry folder the file lies in, for the reason (F-506). */
  readonly registry?: RegistryFolder | null;
  /** Make local copy for a registry file; left out where editing isn't offered (F-703). */
  readonly onLocalCopy?: () => void;
}): JSX.Element {
  const [state, setState] = useState<PaneSyncState>({ status: "idle" });
  const [cursor, setCursor] = useState({ line: 1, column: 1 });
  return (
    <section className="code-pane" aria-label={`Code of ${path}`}>
      <div className="code-pane-body">
        <CanvasErrorBoundary message="The code editor couldn't load. Reload the page.">
          <Suspense fallback={<p className="muted">Loading editor…</p>}>
            <CodeEditor
              path={path}
              readOnly={readOnly !== null}
              onSync={setState}
              onCursor={setCursor}
              mark={mark}
              shared={shared}
              wrap={wrap}
            />
          </Suspense>
        </CanvasErrorBoundary>
      </div>
      <footer className="code-status">
        <span className="code-status-position">
          {`Ln ${cursor.line}, Col ${cursor.column}`}
        </span>
        <span className="code-status-language">
          {LANGUAGE_NAMES[editorLanguageOf(path)]}
        </span>
        {readOnly === null ? null : (
          <ReadOnlyCodeNote
            reason={readOnly}
            folder={registry}
            onLocalCopy={onLocalCopy}
          />
        )}
        <span className="code-status-end">
          <span
            className="code-pane-status"
            role="status"
            data-sync={state.status}
          >
            {syncText(state)}
          </span>
          {readOnly === null && state.status === "idle" ? (
            <span className="code-status-note">Applied as written</span>
          ) : null}
        </span>
      </footer>
    </section>
  );
}
