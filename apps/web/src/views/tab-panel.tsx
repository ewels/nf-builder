import { outermostRegistryFolder, readOnlyReason } from "@nf-builder/engine";
import { type JSX, lazy, type ReactNode, Suspense } from "react";
import { CanvasHost } from "../canvas/canvas-host";
import { useWorkspace, type WorkflowTab } from "../canvas/canvas-store";
import { CodePane } from "../code/code-pane";
import { LoadBoundary } from "../code/load-boundary";
import { ConfigPane } from "../config/config-pane";
import { fileEditorOf } from "../files/file-kinds";
import { filesStore } from "../files/files-store";
import { MarkdownPane } from "../markdown/markdown-pane";
import { MetroPane } from "../metro/metro-pane";
import { ModuleSpecPane } from "../module-spec/module-spec-pane";
import { useProblems } from "../problems/problems-store";
import { useReadOnly } from "../read-only/read-only-store";
import { SchemaPane } from "../schema/schema-pane";
import { workflowTabId } from "../shell/tab-strip";
import { PanelBar } from "./panel-bar";
import { shownMode, type ViewMode } from "./view-mode";
import "./views.css";

/**
 * The layout of a mode (UX-27): the visual pane (the canvas, or a Markdown preview) first, then the code. The visual pane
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

const ChangesPane = lazy(() => import("../github/changes-pane"));

export const READ_ONLY_CHANGES_NOTE =
  "The changes show on screens 1024 px or wider.";

export const READ_ONLY_FILE_NOTE =
  "This file opens in the code view on screens 1024 px or wider.";

/** What a code-only file tab shows while read-only: the code view stays unmounted below 1024 px (F-703, UX-04). */
export function ReadOnlyFileNote(): JSX.Element {
  return <p className="read-only-file-note">{READ_ONLY_FILE_NOTE}</p>;
}

/**
 * The mode a file tab shows, or null for the note. Read-only, the code view stays unmounted (F-703, UX-04), so a Markdown
 * tab shows its sanitised preview alone and any other file shows the note (F-605). A plain file is code-only otherwise.
 */
export function shownFileMode(
  tab: WorkflowTab,
  readOnly: boolean,
): ViewMode | null {
  if (fileEditorOf(tab.path) !== "code") return readOnly ? "preview" : tab.mode;
  return readOnly ? null : "code";
}

/** The tab panel: the active tab's graph, code or both, by its view mode. */
export function TabPanel(): JSX.Element {
  const summary = useWorkspace((s) => s.summary);
  const session = useWorkspace((s) => s.session);
  const tab = useWorkspace((s) => s.tabs.find((t) => t.id === s.activeTab));
  const readOnly = useReadOnly();
  const registry = useProblems((s) => s.registry);
  if (summary === null || tab === undefined) return <CanvasHost />;
  const fileMode = tab.kind === "file" ? shownFileMode(tab, readOnly) : null;
  const mode =
    tab.kind === "file" ? (fileMode ?? "code") : shownMode(tab.mode, readOnly);
  // a registry file is read-only until its folder is copied (F-506, FI-22); the outermost folder is the one to copy
  const reason = readOnlyReason(tab.path, registry);
  const folder =
    reason === "registry" ? outermostRegistryFolder(tab.path, registry) : null;
  const code =
    tab.kind === "changes" ? null : (
      <CodePane
        key={`code:${session}:${tab.path}`}
        path={tab.path}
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
  return (
    <div
      className="tab-panel"
      id="canvas-panel"
      role="tabpanel"
      tabIndex={-1}
      aria-labelledby={workflowTabId(tab.id)}
      data-view-mode={mode}
    >
      <PanelBar tab={tab} mode={mode} />
      <div className="panel-body">
        {tab.kind === "changes" ? (
          readOnly ? (
            <p className="read-only-file-note">{READ_ONLY_CHANGES_NOTE}</p>
          ) : (
            <LoadBoundary message="The changes couldn't load.">
              <Suspense fallback={null}>
                <ChangesPane key={`changes:${session}`} />
              </Suspense>
            </LoadBoundary>
          )
        ) : (tab.kind === "file" && fileMode === null) ||
          ((tab.kind === "config" ||
            tab.kind === "schema" ||
            tab.kind === "moduleSpec") &&
            readOnly) ? (
          <ReadOnlyFileNote />
        ) : (
          <PanelLayout
            mode={mode}
            visual={
              tab.kind === "config" ? (
                <ConfigPane
                  key={`form:${session}:${tab.path}`}
                  path={tab.path}
                />
              ) : tab.kind === "schema" ? (
                <SchemaPane
                  key={`form:${session}:${tab.path}`}
                  path={tab.path}
                />
              ) : tab.kind === "moduleSpec" ? (
                <ModuleSpecPane
                  key={`spec:${session}:${tab.path}`}
                  path={tab.path}
                />
              ) : tab.kind === "file" && fileEditorOf(tab.path) === "metro" ? (
                <MetroPane
                  key={`metro:${session}:${tab.path}`}
                  path={tab.path}
                />
              ) : tab.kind === "file" ? (
                <MarkdownPane
                  key={`preview:${session}:${tab.path}`}
                  path={tab.path}
                />
              ) : (
                <div className="canvas-with-path" key="canvas">
                  <CanvasHost />
                </div>
              )
            }
            code={code}
          />
        )}
      </div>
    </div>
  );
}
