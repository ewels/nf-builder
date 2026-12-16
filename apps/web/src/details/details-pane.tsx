import {
  type Diagnostic,
  nodeView,
  outermostRegistryFolder,
  problemKey,
  problemsView,
  type RegistryFolder,
  type RegistryStatus,
  registryFolderOf,
  workflowSuggestions,
  workflowSummary,
} from "@nf-builder/engine";
import { type JSX, useMemo } from "react";
import {
  type CanvasContent,
  canvasStore,
  type DetailsContent,
  useWorkspace,
} from "../canvas/canvas-store";
import { activeViewport } from "../canvas/viewport";
import { ConfigDetails } from "../config/config-details";
import { filesStore } from "../files/files-store";
import { MetroMapView } from "../metro/metro-map-view";
import { openPopup } from "../popup/popup-store";
import {
  type DiagnosticsStatus,
  problemsStore,
  useProblems,
} from "../problems/problems-store";
import { useProjects } from "../project/project-store";
import { useReadOnly } from "../read-only/read-only-store";
import {
  useRegistryStatus,
  useRegistryStatuses,
} from "../registry/registry-status";
import "./details.css";
import { updateRegistryFolder } from "../registry/registry-update";
import { EmptyState } from "../ui/state";
import { FileDetails } from "./file-details";
import { NodeDetailsView } from "./node-details";
import type { RegistryDetailsView } from "./registry-details";
import { SchemaDetails } from "./schema-details";
import { SelectionSummary } from "./selection-summary";
import { WorkflowSummaryView } from "./workflow-summary";

/** The details of the Changes tab (F-411, UX-63): no node is selectable there, so no node hint. */
export function ChangesDetailsView({
  repo,
}: {
  readonly repo: string | null;
}): JSX.Element {
  return (
    <EmptyState icon="info" title="Changes to push to GitHub">
      {repo === null ? "This project isn't linked to a repository." : repo}
    </EmptyState>
  );
}

/** The details body for the canvas content, the selection and the worker's details (UX-30, UX-31). */
export function DetailsBody({
  content,
  selected,
  details,
  onShowProblems,
  diagnostics,
  registry,
  configPath,
  onOpenConfig,
  onAddPort,
  onEditWorkflow,
  selection = [],
  onSelectNode,
  onCopy,
  onDelete,
  pasteNodes = null,
  onPaste,
  moduleStatus,
  registryDetails,
}: {
  readonly content: CanvasContent;
  /** The summary's registry rows' status by folder (F-506, UX-31). */
  readonly moduleStatus?: ReadonlyMap<string, RegistryStatus> | "loading";
  /** The selected call's registry module: version, link, Make local copy (F-506, UX-32). */
  readonly registryDetails?: Parameters<typeof RegistryDetailsView>[0];
  readonly selected: string | null;
  readonly details: DetailsContent;
  /** The selected nodes' ids; two or more show the selection summary (F-310, UX-30). */
  readonly selection?: readonly string[];
  readonly onSelectNode?: (id: string) => void;
  /** Left out where copy isn't offered. */
  readonly onCopy?: () => void;
  /** Left out where delete isn't offered: read-only (F-310, ADR 0056). */
  readonly onDelete?: () => void;
  /** The nodes on the clipboard, or null when it is empty or paste isn't offered. */
  readonly pasteNodes?: number | null;
  readonly onPaste?: () => void;
  readonly onShowProblems?: (first: Diagnostic) => void;
  /** The project's diagnostics at this revision; null while they are being pulled, left out when they failed (F-405). */
  readonly diagnostics?: readonly Diagnostic[] | null;
  /** The project's registry module folders, for the summary's registry list (F-405). */
  readonly registry?: readonly RegistryFolder[];
  /** The project's root `nextflow.config`, linked from the entry workflow's summary (F-601). */
  readonly configPath?: string;
  readonly onOpenConfig?: (path: string) => void;
  /** Opens the open workflow's Configure popup; left out read-only and for the entry workflow (F-316). */
  readonly onEditWorkflow?: () => void;
  /** Adds a take or an emit to the open workflow; left out read-only (F-307, F-703). */
  readonly onAddPort?: (
    role: "take" | "emit",
    name: string,
    type: string | null,
  ) => Promise<string | null>;
}): JSX.Element {
  if (content.status !== "ready")
    return (
      <EmptyState icon="info" title="Nothing selected">
        Select a node or an edge to see its details. Press Tab to move through
        nodes.
      </EmptyState>
    );
  const { projection } = content;
  if (selection.length >= 2) {
    const nodes = selection.flatMap((id) => {
      const v = nodeView(projection, id);
      return v === null ? [] : [{ id, label: v.name, kind: v.kindLabel }];
    });
    return (
      <div className="details-pane">
        <SelectionSummary
          nodes={nodes}
          onSelect={(id) => onSelectNode?.(id)}
          onCopy={onCopy}
          onDelete={onDelete}
        />
      </div>
    );
  }
  const view = selected === null ? null : nodeView(projection, selected);
  if (view === null)
    return (
      <div className="details-pane" data-details-state="summary">
        <WorkflowSummaryView
          summary={workflowSummary(projection, registry)}
          suggestions={
            diagnostics === undefined || diagnostics === null
              ? diagnostics
              : workflowSuggestions(projection.workflow, diagnostics)
          }
          onShowSuggestions={onShowProblems}
          configPath={configPath}
          onOpenConfig={onOpenConfig}
          onAddPort={onAddPort}
          onEditWorkflow={onEditWorkflow}
          moduleStatus={moduleStatus}
          mapSlot={<MetroMapView />}
          pasteNodes={pasteNodes}
          onPaste={onPaste}
        />
      </div>
    );
  const state =
    details.status === "ready" || details.status === "unavailable"
      ? details.status
      : "loading";
  return (
    <div className="details-pane" data-details-state={state}>
      <NodeDetailsView
        view={view}
        details={details}
        onShowProblems={onShowProblems}
        registry={registryDetails}
      />
    </div>
  );
}

/**
 * What the summary shows of the diagnostics (F-405): undefined (the section is left out) when they failed, null (still
 * being pulled) unless they were made at the projection's revision, else the list.
 */
export function diagnosticsAt(
  content: CanvasContent,
  status: DiagnosticsStatus,
  revision: number | null,
  list: readonly Diagnostic[],
): readonly Diagnostic[] | null | undefined {
  if (status === "failed") return undefined;
  return content.status === "ready" && revision === content.revision
    ? list
    : null;
}

/** Where a button's paste lands: the centre of the visible canvas, or the layout's choice when none is mounted. */
const centreOfCanvas = () => {
  const { activeTab } = canvasStore.getState();
  return activeViewport(activeTab ?? "")?.centre() ?? null;
};

export function DetailsPane(): JSX.Element {
  const content = useWorkspace((s) => s.content);
  const selected = useWorkspace((s) => s.selected);
  const selection = useWorkspace((s) => s.selection);
  const select = useWorkspace((s) => s.select);
  const copySelection = useWorkspace((s) => s.copySelection);
  const deleteSelection = useWorkspace((s) => s.deleteSelection);
  const paste = useWorkspace((s) => s.paste);
  const clipboard = useWorkspace((s) => s.clipboard);
  const readOnly = useReadOnly();
  const details = useWorkspace((s) => s.details);
  const configPath = useWorkspace((s) => {
    const tab = s.tabs.find((t) => t.id === s.activeTab);
    return tab?.kind === "config" ? tab.path : null;
  });
  const rootConfig = useWorkspace((s) =>
    s.summary?.files.some((f) => f.path === "nextflow.config")
      ? "nextflow.config"
      : undefined,
  );
  const workspaceSession = () => canvasStore.getState().session;
  const openFile = useWorkspace((s) => s.openFile);
  const apply = useWorkspace((s) => s.apply);
  const file = useWorkspace((s) => s.tabs.find((t) => t.id === s.activeTab));
  const linkedRepo = useProjects((s) =>
    s.status.current?.source?.kind === "github"
      ? s.status.current.source.repo
      : null,
  );
  const status = useProblems((s) => s.status);
  const revision = useProblems((s) => s.revision);
  const list = useProblems((s) => s.diagnostics);
  const registry = useProblems((s) => s.registry);
  const diagnostics = diagnosticsAt(content, status, revision, list);
  // F-506 (UX-31, UX-32): the registry module a selected call is, and the registry rows of the summary
  const view =
    content.status === "ready" && selected !== null && selection.length < 2
      ? nodeView(content.projection, selected)
      : null;
  const calleeFolder =
    view?.path == null ? null : registryFolderOf(view.path, registry);
  const calleeStatus = useRegistryStatus(calleeFolder?.path ?? null);
  const rowPaths = useMemo(
    () =>
      content.status === "ready" && view === null && selection.length < 2
        ? workflowSummary(content.projection, registry).modules.map(
            (m) => m.path,
          )
        : [],
    [content, view, selection.length, registry],
  );
  const moduleStatus = useRegistryStatuses(rowPaths, false);
  const outermost =
    view?.path == null
      ? null
      : (outermostRegistryFolder(view.path, registry) ?? calleeFolder);
  const registryDetails =
    calleeFolder === null
      ? undefined
      : {
          module: calleeFolder.module,
          status: calleeStatus,
          readOnly,
          copyBlock:
            calleeStatus === null || calleeStatus === "loading"
              ? null
              : calleeStatus.copyBlock,
          onUpdate:
            calleeStatus === null || calleeStatus === "loading"
              ? undefined
              : () => void updateRegistryFolder(calleeStatus),
          onLocalCopy:
            outermost === null ||
            (calleeStatus !== null &&
              calleeStatus !== "loading" &&
              calleeStatus.nestedIn !== null)
              ? undefined
              : () =>
                  void filesStore.getState().makeLocalCopy(outermost.path, {
                    folder: "",
                    session: canvasStore.getState().session,
                  }),
        };
  if (file?.kind === "changes") return <ChangesDetailsView repo={linkedRepo} />;
  if (configPath !== null) return <ConfigDetails path={configPath} />;
  if (file?.kind === "schema") return <SchemaDetails path={file.path} />;
  if (file?.kind === "file" || file?.kind === "moduleSpec")
    return <FileDetails path={file.path} />;
  return (
    <DetailsBody
      content={content}
      selected={selected}
      details={details}
      selection={selection}
      onSelectNode={(id) => void select(id)}
      onCopy={readOnly ? undefined : () => void copySelection()}
      onDelete={readOnly ? undefined : () => void deleteSelection()}
      pasteNodes={clipboard?.nodes ?? null}
      onPaste={readOnly ? undefined : () => void paste(centreOfCanvas())}
      diagnostics={diagnostics}
      registry={registry}
      moduleStatus={moduleStatus}
      registryDetails={registryDetails}
      configPath={rootConfig}
      onOpenConfig={(path) => void openFile(path)}
      onEditWorkflow={
        readOnly || file?.kind !== "workflow" || file.workflow === null
          ? undefined
          : () =>
              void openPopup({
                at: {
                  kind: "declaration",
                  path: file.path,
                  name: file.workflow as string,
                },
                opener: document.querySelector<HTMLElement>(
                  '[data-action="edit-workflow"]',
                ),
              })
      }
      onAddPort={
        readOnly || file?.kind !== "workflow"
          ? undefined
          : async (role, name, type) => {
              const target = { path: file.path, workflow: file.workflow };
              const session = workspaceSession();
              const outcome = await apply(
                role === "take"
                  ? { kind: "addTake", target, name, type }
                  : { kind: "addEmit", target, name, type },
                session,
              );
              return outcome.ok ? null : outcome.message;
            }
      }
      onShowProblems={(first) =>
        problemsStore.getState().show(problemsView(first), problemKey(first))
      }
    />
  );
}
