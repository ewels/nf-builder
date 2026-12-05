import { type GraphNode, popupTarget } from "@nf-builder/engine";
import { type JSX, useMemo } from "react";
import { editReason } from "../canvas/canvas-actions";
import { useWorkspace } from "../canvas/canvas-store";
import { openPopup } from "../popup/popup-store";
import { useProblems } from "../problems/problems-store";
import { useReadOnly } from "../read-only/read-only-store";

/** What the Edit button does: `reason` is null when it opens the popup, else why it can't (UX-32, F-303). */
export interface EditAction {
  readonly reason: string | null;
  readonly onOpen: () => void;
  /** What the selected node is, for the tooltips (F-316); a process when absent. */
  readonly noun?: string;
  /** Opens the popup on its Code tab (F-304). */
  readonly onCode?: () => void;
}

/**
 * The column heading; while a node is selected, Edit and Code beside it (UX-32). Edit opens the popup for a typed
 * process, Code opens it on the Code tab; without an `edit` action they are disabled.
 */
export function DetailsHeaderView({
  selected,
  readOnly = false,
  edit,
}: {
  readonly selected: boolean;
  /** Below 1024 px (F-703, UX-04): the popup buttons aren't offered. */
  readonly readOnly?: boolean;
  readonly edit?: EditAction;
}): JSX.Element {
  const title = <h2 className="column-title">Details</h2>;
  if (!selected || readOnly) return title;
  const canEdit = edit !== undefined && edit.reason === null;
  const canCode = canEdit && edit.onCode !== undefined;
  return (
    <div className="details-header">
      {title}
      <button
        type="button"
        className="btn btn-ghost btn-sm details-action"
        data-action="edit"
        disabled={!canEdit}
        title={
          canEdit
            ? `Edit this ${edit.noun ?? "process"}`
            : (edit?.reason ?? "Opens the edit popup (not available yet)")
        }
        onClick={canEdit ? edit.onOpen : undefined}
      >
        Edit
      </button>
      <button
        type="button"
        className="btn btn-ghost btn-sm details-action"
        data-action="code"
        disabled={!canCode}
        title={
          canCode
            ? `Edit this ${edit.noun ?? "process"}'s code`
            : (edit?.reason ?? "Opens the code popup (not available yet)")
        }
        onClick={canCode ? edit.onCode : undefined}
      >
        Code
      </button>
    </div>
  );
}

/** What the selected node is called in the tooltips: "process", "workflow", "params", "operator chain"... */
function nounOf(node: GraphNode): string {
  if (popupTarget(node).kind === "workflow") return "workflow";
  switch (node.kind) {
    case "params":
      return "params";
    case "output":
      return "output block";
    case "chain":
      return "operator chain";
    case "factory":
      return "channel factory";
    default:
      return "process";
  }
}

export function DetailsHeader(): JSX.Element {
  const selected = useWorkspace((s) => s.selected);
  const content = useWorkspace((s) => s.content);
  const tab = useWorkspace((s) => s.activeTab);
  const readOnly = useReadOnly();
  const registry = useProblems((s) => s.registry);
  const edit = useMemo((): EditAction | undefined => {
    if (selected === null || tab === null || content.status !== "ready")
      return undefined;
    const node = content.projection.nodes.find((n) => n.id === selected);
    if (node === undefined) return undefined;
    return {
      reason: editReason(node, registry),
      noun: nounOf(node),
      onOpen: () =>
        void openPopup({
          tab,
          node: selected,
          opener: document.querySelector<HTMLElement>('[data-action="edit"]'),
        }),
      onCode: () =>
        void openPopup({
          tab,
          node: selected,
          opener: document.querySelector<HTMLElement>('[data-action="code"]'),
          section: "code",
        }),
    };
  }, [selected, content, tab, registry]);
  return (
    <DetailsHeaderView
      selected={selected !== null}
      readOnly={readOnly}
      edit={edit}
    />
  );
}
