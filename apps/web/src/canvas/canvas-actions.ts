// What can be done on the canvas, in one list (F-319, UX-26, UX-70): the context menu shows it, and the keys and the
// details header call the same handlers. Pure: what the canvas knows is passed in.
import {
  copyReason,
  type GraphNode,
  popupTarget,
  type RegistryFolder,
} from "@nf-builder/engine";
import type { MenuAction } from "../ui/context-menu";

const NO_OUTPUTS = "This node has no outputs.";

export type ActionTarget =
  | { readonly kind: "node"; readonly id: string }
  | { readonly kind: "edge"; readonly id: string }
  | { readonly kind: "pane" };

/** What the menu needs to know about one node. */
interface NodeFacts {
  /** A workflow call: it has a canvas tab of its own (F-307). */
  readonly opens: boolean;
  /** Why the edit popup can't open for it; null when it can. */
  readonly editReason: string | null;
  /** Why the node can't be copied; null when it can (F-315). */
  readonly copyReason: string | null;
  /** How many output ports it has: Connect… needs one (F-701). */
  readonly outputs: number;
  /** An operator chain, and whether it is drawn expanded; null for any other node (F-308, UX-28). */
  readonly chain: "expanded" | "collapsed" | null;
}

interface CanvasActionHandlers {
  edit(id: string): void;
  code(id: string): void;
  connect(id: string): void;
  openCallee(id: string): void;
  copy(): void;
  remove(): void;
  layoutSelected(): void;
  disconnect(edge: string): void;
  paste(): void;
  layoutAll(): void;
  fit(): void;
  /** Expands or collapses the chain `id` in place (F-308). */
  toggleChain(id: string): void;
}

export interface CanvasActionState {
  /** Below 1024 px (F-703): only what writes nothing. */
  readonly readOnly: boolean;
  /** An Apple platform: Copy and Paste show ⌘ where the others show Ctrl. */
  readonly apple: boolean;
  readonly selection: readonly string[];
  node(id: string): NodeFacts | undefined;
  /** Nodes on the engine's clipboard. */
  readonly clipboardNodes: number;
  readonly run: CanvasActionHandlers;
}

/** The file a popup target edits. */
function editedPath(
  at: Extract<ReturnType<typeof popupTarget>, { at: unknown }>["at"],
): string {
  return at.kind === "statement" ? at.target.path : at.path;
}

/**
 * Why Edit and Code can't open the popup for this node, or null when they can (UX-32, F-303). `registry` is the
 * project's registry folders: what lies inside one is read-only until it is copied (FI-22, F-506).
 */
export function editReason(
  node: GraphNode,
  registry: readonly RegistryFolder[] = [],
): string | null {
  const target = popupTarget(node);
  if (target.kind === "unavailable") return target.reason;
  const path = editedPath(target.at);
  const folder = registry.find((f) => path.startsWith(`${f.path}/`));
  return folder === undefined
    ? null
    : `${folder.module} is a registry module, so it is read-only. Make a local copy to edit it.`;
}

/** What the menu needs to know about `node`; `opens` is whether it is a workflow call with a tab of its own. */
export function nodeFacts(
  node: GraphNode,
  opens: boolean,
  expanded = false,
  registry: readonly RegistryFolder[] = [],
): NodeFacts {
  return {
    opens,
    editReason: editReason(node, registry),
    copyReason: copyReason(node),
    outputs: node.outputs.length,
    chain: node.kind === "chain" ? (expanded ? "expanded" : "collapsed") : null,
  };
}

export function actionsFor(
  target: ActionTarget,
  state: CanvasActionState,
): readonly MenuAction[] {
  const { run, readOnly } = state;
  const modifier = state.apple ? "⌘" : "Ctrl";
  if (target.kind === "edge")
    return readOnly
      ? []
      : [
          {
            id: "disconnect",
            label: "Disconnect",
            shortcut: "Delete",
            icon: "disconnect",
            removes: true,
            run: () => run.disconnect(target.id),
          },
        ];
  if (target.kind === "pane") {
    const fit: MenuAction = {
      id: "fit",
      label: "Fit view",
      shortcut: "F",
      icon: "fit",
      group: "view",
      run: run.fit,
    };
    if (readOnly) return [fit];
    const n = state.clipboardNodes;
    return [
      {
        id: "paste",
        label: n === 0 ? "Paste" : `Paste ${n} ${n === 1 ? "node" : "nodes"}`,
        shortcut: `${modifier} V`,
        icon: "paste",
        group: "paste",
        disabled: n === 0 ? "Nothing has been copied yet." : null,
        run: run.paste,
      },
      {
        id: "layout-all",
        label: "Auto-layout all",
        shortcut: "L",
        icon: "layout",
        group: "view",
        run: run.layoutAll,
      },
      fit,
    ];
  }
  const facts = state.node(target.id);
  const open: MenuAction[] =
    facts?.opens === true
      ? [
          {
            id: "open-workflow",
            label: "Open workflow",
            icon: "open",
            group: "edit",
            run: () => run.openCallee(target.id),
          },
        ]
      : [];
  // opening a chain out changes nothing in the code, so it is there read-only too (F-308, UX-28)
  const toggle: MenuAction[] =
    facts?.chain == null
      ? []
      : [
          {
            id: "toggle-chain",
            label:
              facts.chain === "expanded" ? "Collapse chain" : "Expand chain",
            icon: "chain",
            group: "edit",
            run: () => run.toggleChain(target.id),
          },
        ];
  const copy: MenuAction = {
    id: "copy",
    label: "Copy",
    shortcut: `${modifier} C`,
    icon: "copy",
    group: "clipboard",
    disabled: facts?.copyReason ?? null,
    run: run.copy,
  };
  if (readOnly) return [...open, ...toggle, copy];
  const reason = facts?.editReason ?? null;
  return [
    {
      id: "edit",
      label: "Edit",
      shortcut: "Enter",
      icon: "edit",
      group: "edit",
      disabled: reason,
      run: () => run.edit(target.id),
    },
    {
      id: "code",
      label: "Code",
      icon: "code",
      group: "edit",
      disabled: reason,
      run: () => run.code(target.id),
    },
    {
      id: "connect",
      label: "Connect…",
      icon: "connect",
      group: "edit",
      disabled: facts !== undefined && facts.outputs === 0 ? NO_OUTPUTS : null,
      run: () => run.connect(target.id),
    },
    ...open,
    ...toggle,
    copy,
    {
      id: "layout-selected",
      label: "Auto-layout selected",
      shortcut: "L",
      icon: "layout",
      group: "clipboard",
      disabled:
        state.selection.length >= 2 ? null : "Select two or more nodes.",
      run: run.layoutSelected,
    },
    {
      id: "delete",
      label: "Delete",
      shortcut: "Delete",
      icon: "trash",
      group: "delete",
      danger: true,
      removes: true,
      run: run.remove,
    },
  ];
}
