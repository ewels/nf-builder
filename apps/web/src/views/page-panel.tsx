// The panes of a file, on an editor page or in a tab (F-720, ADR 0132).
import { outermostRegistryFolder, readOnlyReason } from "@nf-builder/engine";
import { Fragment, type JSX, type ReactNode } from "react";
import { useWorkspace } from "../canvas/canvas-store";
import { CodePane } from "../code/code-pane";
import { filesStore } from "../files/files-store";
import { useProblems } from "../problems/problems-store";
import { useReadOnly } from "../read-only/read-only-store";
import {
  choosePageMode,
  offeredMode,
  usePageMode,
  usePageModeKeys,
} from "./page-modes";
import type { ModeOption, ViewMode } from "./view-mode";
import { ViewModeToggle } from "./view-mode-toggle";
import "./views.css";

/**
 * The layout of a mode (UX-27): the visual pane (the canvas, a form or a preview) first, then the code. The visual pane
 * keeps its position in the tree in Graph or Preview and in Split, so switching between them keeps its viewport; Code
 * unmounts it.
 */
export function PanelLayout({
  mode,
  visual,
  code,
}: {
  readonly mode: ViewMode;
  readonly visual: ReactNode;
  readonly code: ReactNode;
}): JSX.Element {
  return (
    <>
      {mode === "code" ? null : visual}
      {mode === "split" ? (
        <div className="view-divider" aria-hidden="true" />
      ) : null}
      {mode === "graph" || mode === "preview" ? null : code}
    </>
  );
}

/** A file's code. A registry file is read-only until its folder is copied (F-506, FI-22); the outermost is the one to copy. */
export function FileCode({
  path,
  mark,
  shared,
  wrap,
}: {
  readonly path: string;
  /** For a page whose own editors write the file (F-726, UX-85). */
  readonly mark?: { readonly start: number; readonly end: number } | null;
  readonly shared?: boolean;
  readonly wrap?: boolean;
}): JSX.Element {
  const session = useWorkspace((s) => s.session);
  const registry = useProblems((s) => s.registry);
  const readOnly = useReadOnly();
  const reason = readOnlyReason(path, registry);
  const folder =
    reason === "registry" ? outermostRegistryFolder(path, registry) : null;
  return (
    <CodePane
      path={path}
      mark={mark}
      shared={shared}
      wrap={wrap}
      readOnly={reason}
      registry={folder}
      onLocalCopy={
        folder === null || readOnly
          ? undefined
          : () =>
              void filesStore.getState().makeLocalCopy(folder.path, {
                folder: "",
                session,
              })
      }
    />
  );
}

/** The view-mode toggle of a page file, for its page bar. */
export function PageModes({
  path,
  modes,
}: {
  readonly path: string;
  readonly modes: readonly ModeOption[];
}): JSX.Element {
  const mode = offeredMode(usePageMode(path), modes);
  return (
    <ViewModeToggle
      modes={modes}
      mode={mode}
      onChange={(m) => choosePageMode(path, m)}
    />
  );
}

/** The panel of a page file: its form or map, the code, or both, by the file's view mode. */
export function PagePanel({
  path,
  modes,
  visual,
}: {
  readonly path: string;
  readonly modes: readonly ModeOption[];
  readonly visual: ReactNode;
}): JSX.Element {
  const session = useWorkspace((s) => s.session);
  const mode = usePageMode(path);
  usePageModeKeys(path, modes);
  return (
    <div
      className="page-panel"
      id="page-panel"
      tabIndex={-1}
      data-view-mode={mode}
    >
      <PanelLayout
        mode={mode}
        visual={<Fragment key={`visual:${session}:${path}`}>{visual}</Fragment>}
        code={<FileCode key={`code:${session}:${path}`} path={path} />}
      />
    </div>
  );
}
