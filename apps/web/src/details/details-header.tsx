import { type GraphNode, popupTarget } from "@nf-builder/engine";
import { type JSX, useMemo, useState } from "react";
import { editReason } from "../canvas/canvas-actions";
import { useWorkspace } from "../canvas/canvas-store";
import { openPopup } from "../popup/popup-store";
import { useProblems } from "../problems/problems-store";
import { useReadOnly } from "../read-only/read-only-store";
import { ActionIcon } from "../ui/action-icons";
import { ContextMenu, type MenuAction } from "../ui/context-menu";
import { IconButton } from "../ui/icon-button";

/** What the Edit button does: `reason` is null when it opens the popup, else why it can't (UX-32, F-303). */
export interface EditAction {
  readonly reason: string | null;
  readonly onOpen: () => void;
  /** What the selected node is, for the tooltips (F-316); a process when absent. */
  readonly noun?: string;
  /** Opens the popup on its Code tab (F-304). */
  readonly onCode?: () => void;
}

/** What the header's More menu offers for the selected node; each is left out where it isn't offered (F-310, ADR 0056). */
export interface MoreActions {
  readonly onCopy?: () => void;
  readonly onDelete?: () => void;
}

/**
 * The column heading; while a node is selected, the icon buttons Edit (pencil), Code and More beside it (UX-32, ADR
 * 0106). Edit opens the popup for a typed process, Code opens it on the Code tab; without an `edit` action they are
 * disabled, with the reason as their tooltip. More opens a menu with Copy and, apart and in the danger colour,
 * Delete. Read-only there is none of them, so no buttons (UX-04, ADR 0056).
 */
export function DetailsHeaderView({
  selected,
  readOnly = false,
  edit,
  more = {},
}: {
  readonly selected: boolean;
  /** Below 1024 px (F-703, UX-04): the popup buttons and Delete aren't offered. */
  readonly readOnly?: boolean;
  readonly edit?: EditAction;
  readonly more?: MoreActions;
}): JSX.Element {
  const title = <h2 className="column-title">Details</h2>;
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  if (!selected) return title;
  const canEdit = edit !== undefined && edit.reason === null;
  const canCode = canEdit && edit.onCode !== undefined;
  const items: MenuAction[] = [
    ...(more.onCopy === undefined
      ? []
      : [
          {
            id: "copy",
            label: "Copy",
            icon: "copy" as const,
            group: "clipboard",
            run: more.onCopy,
          },
        ]),
    ...(more.onDelete === undefined
      ? []
      : [
          {
            id: "delete",
            label: "Delete",
            icon: "trash" as const,
            group: "danger",
            danger: true,
            removes: true,
            run: more.onDelete,
          },
        ]),
  ];
  const openMenu = (button: HTMLElement) => {
    const box = button.getBoundingClientRect();
    setMenuAt({ x: box.right - 160, y: box.bottom + 4 });
  };
  return (
    <div className="details-header">
      {title}
      <div className="details-header-actions">
        {readOnly ? null : (
          <>
            <IconButton
              size="sm"
              tooltipSide="bottom"
              data-action="edit"
              label="Edit"
              aria-describedby={canEdit ? undefined : "details-edit-reason"}
              tooltip={
                canEdit
                  ? `Edit this ${edit.noun ?? "process"}`
                  : (edit?.reason ?? "Opens the edit popup (not available yet)")
              }
              disabled={!canEdit}
              icon={<ActionIcon name="edit" />}
              onClick={canEdit ? edit.onOpen : undefined}
            />
            <IconButton
              size="sm"
              tooltipSide="bottom"
              data-action="code"
              label="Code"
              aria-describedby={canCode ? undefined : "details-code-reason"}
              tooltip={
                canCode
                  ? `Edit this ${edit.noun ?? "process"}'s code`
                  : (edit?.reason ?? "Opens the code popup (not available yet)")
              }
              disabled={!canCode}
              icon={<ActionIcon name="code" />}
              onClick={canCode ? edit.onCode : undefined}
            />
          </>
        )}
        {readOnly || canEdit ? null : (
          <span id="details-edit-reason" className="visually-hidden">
            {edit?.reason ?? "Opens the edit popup (not available yet)"}
          </span>
        )}
        {readOnly || canCode ? null : (
          <span id="details-code-reason" className="visually-hidden">
            {edit?.reason ?? "Opens the code popup (not available yet)"}
          </span>
        )}
        {items.length === 0 ? null : (
          <IconButton
            size="sm"
            tooltipSide="bottom"
            data-action="more"
            label="More"
            aria-haspopup="menu"
            aria-expanded={menuAt !== null}
            icon={<ActionIcon name="more" />}
            onClick={(event) => openMenu(event.currentTarget)}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                openMenu(event.currentTarget);
              }
            }}
          />
        )}
      </div>
      {menuAt === null ? null : (
        <ContextMenu
          items={items}
          at={menuAt}
          label="More actions"
          // Delete removes the node, so focus goes to the canvas
          fallbackFocus={() =>
            document.querySelector<HTMLElement>(".workflow-canvas")
          }
          onClose={() => setMenuAt(null)}
        />
      )}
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
  const copySelection = useWorkspace((s) => s.copySelection);
  const deleteSelection = useWorkspace((s) => s.deleteSelection);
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
      more={{
        onCopy: readOnly ? undefined : () => void copySelection(),
        onDelete: readOnly ? undefined : () => void deleteSelection(),
      }}
    />
  );
}
