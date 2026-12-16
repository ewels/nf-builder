import { installedPackVersions } from "@nf-builder/engine";
import { type JSX, lazy, Suspense } from "react";
import { type CanvasContent, useWorkspace } from "./canvas/canvas-store";
import { useClipboardKeys } from "./canvas/use-clipboard-keys";
import { DetailsHeader } from "./details/details-header";
import { DetailsPane } from "./details/details-pane";
import { useFileDropGuard } from "./files/drop";
import { GithubAccountDialogHost } from "./github/github-account-dialog";
import { GithubControlHost } from "./github/github-control";
import { PushDialogHost } from "./github/push-dialog-host";
import { repoPageUrl } from "./github/repo-page-url";
import { HistoryControls } from "./history/history-controls";
import { useHistoryKeys } from "./history/use-history-keys";
import { COLLAPSED_WIDTH, useLayout } from "./layout/layout-store";
import { usePopup } from "./popup/popup-store";
import { ProblemsPanel, problemsTabId } from "./problems/problems-panel";
import { useProblems } from "./problems/problems-store";
import { exportFailedText } from "./project/export-dialog";
import {
  ProjectDialogs,
  ProjectSwitcherHost,
} from "./project/project-controls";
import { saveLabel } from "./project/project-status";
import { useProjects } from "./project/project-store";
import { StorageNotice } from "./project/storage-banner";
import { storageUsedText } from "./project/storage-health";
import { ReadOnlyNote } from "./read-only/read-only-note";
import { useReadOnly } from "./read-only/read-only-store";
import { AppHeader, WelcomeHeader } from "./shell/app-header";
import { ColumnSeparator } from "./shell/column-separator";
import { LeftColumn } from "./shell/left-column";
import { SideColumn } from "./shell/side-column";
import {
  StatusBar,
  type StatusProblems,
  WelcomeStatusBar,
} from "./shell/status-bar";
import { TabStrip } from "./shell/tab-strip";
import { usePageKeys } from "./shell/use-page-keys";
import { useUnsavedGuard } from "./shell/use-unsaved-guard";
import { WelcomePage } from "./shell/welcome-page";
import { showWelcome } from "./shell/welcome-screen";
import { LoadingState } from "./ui/state";
import { ToastRegion } from "./ui/toast";
import { toast } from "./ui/toast-store";
import { TabPanel } from "./views/tab-panel";
import { useViewModeKeys } from "./views/use-view-mode-keys";

// the popup and the form are a lazy chunk, fetched when the first popup opens (QA-01)
const EditPopup = lazy(() => import("./popup/edit-popup"));

const languageVersions = installedPackVersions();

/** The status bar's counts: the nodes and channels of the active canvas (UX-03). */
export function canvasCounts(content: CanvasContent): {
  nodes: number;
  channels: number;
} {
  return content.status === "ready"
    ? {
        nodes: content.projection.nodes.length,
        channels: content.projection.edges.length,
      }
    : { nodes: 0, channels: 0 };
}

/** The status bar's problems: null with no project (plain text), else the store's counts and the panel's tab. */
function useProblemsStatus(hasProject: boolean): StatusProblems | null {
  const status = useProblems((s) => s.status);
  const sections = useProblems((s) => s.sections);
  const message = useProblems((s) => s.message);
  const open = useProblems((s) => s.open);
  const view = useProblems((s) => s.view);
  const toggle = useProblems((s) => s.toggle);
  if (!hasProject) return null;
  return {
    status,
    counts: sections.counts,
    message,
    open: open ? view : null,
    onToggle: (v) => {
      const opening = !(open && view === v);
      toggle(v);
      // opening moves the focus to the tab, once the panel has rendered
      if (opening)
        setTimeout(() => document.getElementById(problemsTabId(v))?.focus(), 0);
    },
  };
}

export function AppShell(): JSX.Element {
  useViewModeKeys();
  useFileDropGuard();
  useHistoryKeys();
  useClipboardKeys();
  usePageKeys();
  useUnsavedGuard();
  const readOnly = useReadOnly();
  const left = useLayout((s) => s.left);
  const right = useLayout((s) => s.right);
  const leftWidth = left.collapsed ? COLLAPSED_WIDTH : left.width;
  const content = useWorkspace((s) => s.content);
  const onFile = useWorkspace((s) => {
    const kind = s.tabs.find((t) => t.id === s.activeTab)?.kind;
    return (
      kind === "file" ||
      kind === "config" ||
      kind === "schema" ||
      kind === "moduleSpec" ||
      kind === "changes"
    );
  });
  const counts = onFile ? null : canvasCounts(content);
  const typesHint = useWorkspace((s) => {
    const tab = s.tabs.find((t) => t.id === s.activeTab);
    return (
      tab?.kind === "workflow" &&
      s.content.status === "ready" &&
      s.content.projection.workflow.typed === true
    );
  });
  const hasProject = useWorkspace((s) => s.summary !== null);
  const diagnostics = useProblemsStatus(hasProject);
  const projects = useProjects((s) => s.status);
  const showDialog = useProjects((s) => s.showDialog);
  const exportProject = useProjects((s) => s.exportProject);
  const newRoute = useProjects((s) => s.newRoute);
  const usage = useProjects((s) => s.storageUsage);
  const started = useProjects((s) => s.started);
  // no project open or opening, once the stored projects are loaded: the page is the welcome (F-319, F-714, UX-60)
  const welcome = showWelcome({
    readOnly,
    hasProject,
    started,
    status: projects,
  });
  // linked to GitHub: View on GitHub replaces the header's Export .zip (UX-63, ADR 0123)
  const source = projects.current?.source;
  const githubUrl =
    source?.kind === "github" ? repoPageUrl(source.repo, source.ref) : null;
  const rightWidth = right.collapsed ? COLLAPSED_WIDTH : right.width;
  const onNewProject = () => showDialog({ kind: "new", route: newRoute });
  // before `start` settles nothing is open yet: the welcome chrome with a Starting… centre, not the builder shell (ADR 0112)
  const starting = !started && !hasProject;
  if (welcome || starting)
    return (
      <div className="app-shell">
        <WelcomeHeader
          onNewProject={onNewProject}
          readOnly={readOnly}
          github={<GithubControlHost />}
        />
        <div className="app-notices">
          <StorageNotice readOnly={readOnly} />
          <ReadOnlyNote />
        </div>
        {welcome ? (
          <WelcomePage readOnly={readOnly} />
        ) : (
          <main className="welcome is-alone is-starting">
            <LoadingState>Starting…</LoadingState>
          </main>
        )}
        <ProjectDialogs />
        <GithubAccountDialogHost />
        <ToastRegion />
        <WelcomeStatusBar
          languageVersion={languageVersions[0]}
          storage={usage === null ? null : storageUsedText(usage)}
        />
      </div>
    );
  return (
    <div className={readOnly ? "app-shell is-read-only" : "app-shell"}>
      <AppHeader
        readOnly={readOnly}
        languageVersions={languageVersions}
        projectControls={<ProjectSwitcherHost />}
        saveLabel={saveLabel(projects.current !== null, projects.save)}
        saved={projects.current !== null && projects.save.status === "saved"}
        saveFailed={
          projects.save.status === "failed" ? (projects.save.error ?? "") : null
        }
        history={readOnly ? null : <HistoryControls />}
        onNewProject={onNewProject}
        onExport={() => showDialog({ kind: "export" })}
        onExportNow={() =>
          void exportProject(true).catch((error: unknown) =>
            toast({
              text: exportFailedText(error),
              tone: "error",
              key: "export",
            }),
          )
        }
        canExport={projects.current !== null && projects.opening === null}
        github={<GithubControlHost />}
        githubUrl={githubUrl}
      />
      <div className="app-notices">
        <StorageNotice readOnly={readOnly} />
        <ReadOnlyNote />
      </div>
      <div
        className={readOnly ? "app-columns is-read-only" : "app-columns"}
        style={
          readOnly
            ? undefined
            : {
                gridTemplateColumns: `${leftWidth}px minmax(0, 1fr) ${rightWidth}px`,
              }
        }
      >
        {readOnly ? null : <LeftColumn languageVersion={languageVersions[0]} />}
        {readOnly || left.collapsed ? null : (
          <ColumnSeparator side="left" label="Resize components and files" />
        )}
        <main
          className="column column-centre"
          aria-label="Canvas and editor"
          tabIndex={-1}
        >
          <TabStrip />
          <TabPanel />
          <ProblemsPanel />
        </main>
        {readOnly || right.collapsed ? null : (
          <ColumnSeparator side="right" label="Resize details" />
        )}
        <SideColumn
          side="right"
          label="Details"
          header={<DetailsHeader />}
          collapsible={!readOnly}
        >
          <DetailsPane />
        </SideColumn>
      </div>
      <PopupHost />
      <ProjectDialogs />
      <GithubAccountDialogHost />
      <PushDialogHost />
      <ToastRegion />
      <StatusBar
        diagnostics={diagnostics}
        nodes={counts?.nodes ?? null}
        channels={counts?.channels ?? null}
        languageVersion={languageVersions[0]}
        typesHint={typesHint}
      />
    </div>
  );
}

/** Mounts the edit popup's chunk once a popup has been asked for. */
function PopupHost(): JSX.Element | null {
  const open = usePopup((s) => s.status !== "closed");
  return open ? (
    <Suspense fallback={null}>
      <EditPopup />
    </Suspense>
  ) : null;
}
