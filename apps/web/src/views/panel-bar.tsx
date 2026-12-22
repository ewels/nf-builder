import { METRO_MMD_PATH } from "@nf-builder/engine";
import type { JSX } from "react";
import { Breadcrumb } from "../canvas/breadcrumb";
import { useWorkspace, type WorkflowTab } from "../canvas/canvas-store";
import { PluginStripHost } from "../canvas/plugin-strip";
import { useMetroOutOfDate } from "../metro/out-of-date";
import { useReadOnly } from "../read-only/read-only-store";
import { modesFor, type ViewMode } from "./view-mode";
import { ViewModeToggle } from "./view-mode-toggle";

/**
 * The bar above a tab's panes (UX-20, UX-21, ADR 0103): the path and, on the default workflow, its plugins on the left, the
 * view-mode toggle on the right. In Graph
 * it floats over the canvas; in every other mode it is a solid 40 px bar. A tab with one mode and no path has no bar.
 */
export function PanelBar({
  tab,
  mode,
}: {
  readonly tab: WorkflowTab;
  readonly mode: ViewMode;
}): JSX.Element | null {
  const chooseMode = useWorkspace((s) => s.chooseMode);
  const openWorkflow = useWorkspace((s) => s.openWorkflow);
  const readOnly = useReadOnly();
  const outOfDate = useMetroOutOfDate();
  const modes = readOnly ? [] : modesFor(tab.kind, tab.path);
  if (tab.kind !== "workflow" && modes.length === 0) return null;
  const floating = mode === "graph" && tab.kind === "workflow";
  return (
    <div className="panel-bar" data-floating={floating ? "true" : "false"}>
      <Breadcrumb
        tab={tab}
        onOpen={(c) => void openWorkflow(c.path, c.workflow)}
      />
      {tab.kind === "workflow" ? null : (
        <span className="panel-bar-path mono">{tab.path}</span>
      )}
      {tab.kind === "file" && tab.path === METRO_MMD_PATH && outOfDate ? (
        <span className="badge badge-warning panel-bar-badge">Out of date</span>
      ) : null}
      {tab.kind === "workflow" && tab.workflow === null ? (
        <PluginStripHost />
      ) : null}
      {modes.length === 0 ? null : (
        <ViewModeToggle
          modes={modes}
          mode={mode}
          onChange={(m) => chooseMode(tab.id, m)}
        />
      )}
    </div>
  );
}
