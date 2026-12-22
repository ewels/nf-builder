import { edgeMismatches } from "@nf-builder/engine";
import type { JSX } from "react";
import { lazy, Suspense, useMemo } from "react";
import { IncludeDialogHost } from "../palette/include-dialog";
import { paletteAdd, paletteDropOperator } from "../palette/use-palette-add";
import { openPopup } from "../popup/popup-store";
import { useProblems } from "../problems/problems-store";
import { CanvasPlaceholder } from "../project/project-status";
import { useProjects } from "../project/project-store";
import { useReadOnly } from "../read-only/read-only-store";
import { EmptyState } from "../ui/state";
import { toast } from "../ui/toast-store";
import { CanvasErrorBoundary } from "./canvas-error-boundary";
import { canvasStore, useWorkspace } from "./canvas-store";
import { PasteAliasDialog } from "./paste-dialog";

const NO_CHAINS: ReadonlySet<string> = new Set();

// React Flow is in this chunk only (QA-01, ADR 0003).
const WorkflowCanvas = lazy(() => import("./workflow-canvas"));

export function CanvasHost(): JSX.Element {
  const summary = useWorkspace((s) => s.summary);
  const projects = useProjects((s) => s.status);
  const started = useProjects((s) => s.started);
  const activeTab = useWorkspace((s) => s.activeTab);
  const content = useWorkspace((s) => s.content);
  const portLabels = useWorkspace((s) => s.portLabels);
  const setPortLabels = useWorkspace((s) => s.setPortLabels);
  const selected = useWorkspace((s) => s.selected);
  const select = useWorkspace((s) => s.select);
  const selection = useWorkspace((s) => s.selection);
  const selectNodes = useWorkspace((s) => s.selectNodes);
  const pendingPaste = useWorkspace((s) => s.pendingPaste);
  const confirmPaste = useWorkspace((s) => s.confirmPaste);
  const cancelPaste = useWorkspace((s) => s.cancelPaste);
  const focus = useWorkspace((s) => s.focusNode);
  const layoutNotice = useWorkspace((s) => s.layoutNotice);
  const readOnly = useReadOnly();
  const moveNodes = useWorkspace((s) => s.moveNodes);
  const placeNodes = useWorkspace((s) => s.placeNodes);
  const connect = useWorkspace((s) => s.connect);
  const disconnect = useWorkspace((s) => s.disconnect);
  const connectionTargets = useWorkspace((s) => s.connectionTargets);
  const portDropPlan = useWorkspace((s) => s.portDropPlan);
  const addPortAndConnect = useWorkspace((s) => s.addPortAndConnect);
  const connectChoices = useWorkspace((s) => s.connectChoices);
  const openCallee = useWorkspace((s) => s.openCallee);
  const setViewport = useWorkspace((s) => s.setViewport);
  const clipboard = useWorkspace((s) => s.clipboard);
  const selectedEdge = useWorkspace((s) => s.selectedEdge);
  const selectEdge = useWorkspace((s) => s.selectEdge);
  const toggleChain = useWorkspace((s) => s.toggleChain);
  const expandedChains = useWorkspace((s) => s.expandedChains);
  const diagnostics = useProblems((s) => s.diagnostics);
  const diagnosedAt = useProblems((s) => s.revision);
  const shownRevision = content.status === "ready" ? content.revision : null;
  const shownProjection =
    content.status === "ready" ? content.projection : null;
  // red only for diagnostics made at the revision on screen (UX-24, LA-32)
  const mismatches = useMemo(
    () =>
      shownProjection === null || diagnosedAt !== shownRevision
        ? new Map<string, string>()
        : edgeMismatches(shownProjection, diagnostics),
    [shownProjection, shownRevision, diagnosedAt, diagnostics],
  );
  if (summary === null)
    return (
      <div className="canvas-area">
        <CanvasPlaceholder status={projects} started={started} />
      </div>
    );
  let body: JSX.Element;
  if (content.status === "ready")
    body = (
      <CanvasErrorBoundary>
        <Suspense fallback={<p className="muted">Loading canvas…</p>}>
          <WorkflowCanvas
            key={activeTab ?? ""}
            tab={activeTab ?? ""}
            refit={content.refit}
            onPaletteDrop={(key, at) => void paletteAdd({ key }, at)}
            onOperatorDrop={(key, edge, at) =>
              void paletteDropOperator({ key }, edge, at)
            }
            selectedEdge={selectedEdge}
            onSelectEdge={selectEdge}
            expanded={expandedChains.get(activeTab ?? "") ?? NO_CHAINS}
            onToggleChain={toggleChain}
            projection={content.projection}
            readOnly={readOnly}
            portLabels={portLabels}
            onPortLabelsChange={setPortLabels}
            selected={selected}
            focus={focus}
            // read once, at mount: later pans only write, so the host doesn't re-render on each
            viewport={canvasStore.getState().viewports.get(activeTab ?? "")}
            onViewportChange={(v, user, size) =>
              setViewport(activeTab ?? "", v, user, size)
            }
            onSelect={(id) => void select(id)}
            selection={selection}
            onSelectNodes={(ids) => void selectNodes(ids)}
            positions={content.positions}
            mismatches={mismatches}
            onConnectionTargets={connectionTargets}
            onConnect={(from, to) => void connect(from, to)}
            onPortDropPlan={portDropPlan}
            onPortDrop={(answer) => void addPortAndConnect(answer)}
            onConnectChoices={connectChoices}
            onConnectChoose={(from, choice, message) =>
              void (
                choice.kind === "port"
                  ? connect(from, { node: choice.node, port: choice.port })
                  : addPortAndConnect(choice.plan)
              ).then((outcome) => {
                if (outcome.ok) toast({ text: message, tone: "success" });
              })
            }
            onDisconnect={(port) => void disconnect(port)}
            onOpenCallee={(node) => void openCallee(node)}
            onOpenNode={
              readOnly
                ? undefined
                : (node, opener) =>
                    void openPopup({ tab: activeTab ?? "", node, opener })
            }
            onOpenCode={
              readOnly
                ? undefined
                : (node, opener) =>
                    void openPopup({
                      tab: activeTab ?? "",
                      node,
                      opener,
                      section: "code",
                    })
            }
            clipboardNodes={clipboard?.nodes ?? 0}
            onCopy={() => void canvasStore.getState().copySelection()}
            onDelete={() => void canvasStore.getState().deleteSelection()}
            onPaste={(at) => void canvasStore.getState().paste(at)}
            notices={[layoutNotice, content.notice].filter(
              (m): m is string => m !== null,
            )}
            onMove={(moves) => void moveNodes(moves)}
            onPlace={(placement) =>
              void placeNodes(
                { tab: activeTab ?? "", revision: content.revision },
                placement,
              )
            }
          />
        </Suspense>
      </CanvasErrorBoundary>
    );
  else if (content.status === "unavailable")
    body = <p className="muted">{content.message}</p>;
  else if (content.status === "loading")
    body = <p className="muted">Loading workflow…</p>;
  else body = <EmptyState icon="file" title="No workflow open" />;
  return (
    <div className="canvas-area">
      {body}
      <IncludeDialogHost />
      {pendingPaste === null ? null : (
        <PasteAliasDialog
          aliases={pendingPaste.aliases}
          onPaste={() => void confirmPaste()}
          onCancel={cancelPaste}
        />
      )}
    </div>
  );
}
