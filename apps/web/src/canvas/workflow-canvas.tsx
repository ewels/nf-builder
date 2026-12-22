// The canvas of one workflow, in a lazily loaded chunk (F-205, QA-01, ADR 0003): React Flow stays out of the initial JS.
import {
  type ConnectChoice,
  type ConnectionTarget,
  canvasView,
  type EngineRefusal,
  isEmptyWorkflow,
  isOperatorKey,
  type PortDropResult,
  type PortRef,
  type Positions,
  type Projection,
  unplaced,
} from "@nf-builder/engine";
import {
  Background,
  type Connection,
  ConnectionMode,
  ControlButton,
  Controls,
  getNodesBounds,
  MiniMap,
  type OnConnectStart,
  type OnNodesChange,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  useConnection,
  useNodesInitialized,
  useNodesState,
  useReactFlow,
  useReactFlowStoreApi,
  useViewportStore,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  type DragEvent,
  type FocusEvent,
  type JSX,
  type KeyboardEvent,
  type MouseEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import "./canvas.css";
import { APPEARANCE_GLYPHS } from "../glyphs";
import { isApplePlatform } from "../history/history-keys";
import { runElk } from "../layout/elk-client";
import { autoLayout, placedNodes, placeMissing } from "../layout/layout-flow";
import {
  hasOperatorDrag,
  hasPaletteDrag,
  readPaletteDrag,
} from "../palette/palette-drag";
import { useProblems } from "../problems/problems-store";
import { focusPaletteSearch } from "../shell/palette-focus";
import { useTheme } from "../theme/theme-store";
import { ContextMenu } from "../ui/context-menu";
import { Tooltip } from "../ui/tooltip";
import {
  type ActionTarget,
  actionsFor,
  type CanvasActionState,
  nodeFacts,
} from "./canvas-actions";
import { ChainToggleContext, NODE_TYPES } from "./canvas-nodes";
import {
  type CanvasSize,
  type Placement,
  type TabViewport,
  useWorkspace,
} from "./canvas-store";
import { ConnectDialog } from "./connect-dialog";
import {
  ConnectTargetsContext,
  portRefOfHandle,
  type TargetStatusMap,
  targetStatusMap,
} from "./connect-targets";
import { edgeAtPoint } from "./edge-hit";
import { edgeKeyAction } from "./edge-keys";
import { EmptyWorkflow } from "./empty-workflow";
import { EDGE_TYPES } from "./flow-edge";
import {
  type CanvasFlowEdge,
  type CanvasFlowNode,
  toFlowEdges,
  toFlowNodes,
} from "./flow-elements";
import { nodeAt } from "./node-at";
import { openNode, opensPopup } from "./node-keys";
import { selectionMessage } from "./selection-announcement";
import { useDropDwell } from "./use-drop-dwell";
import { useRefitOnResize } from "./use-refit-on-resize";
import {
  emptyViewport,
  FIT_FLOOR,
  FIT_OPTIONS,
  flooredViewport,
  MIN_ZOOM,
  registerCanvasCommands,
  registerViewport,
  sameStructure,
} from "./viewport";

const NODE_DESCRIPTION =
  "Press Enter or Space to select, Shift+Enter to add to the selection, then the arrow keys to move it.";
/** The first fit React Flow makes at mount: the plain options with the floor as the least zoom. */
const MOUNT_FIT_OPTIONS = { ...FIT_OPTIONS, minZoom: FIT_FLOOR };

/** Read-only (F-703): nodes don't move, so the description doesn't offer it. */
const NODE_DESCRIPTION_READ_ONLY =
  "Press Enter or Space to select, Shift+Enter to add to the selection.";

/** Sentence-case labels; an edge is disconnected with Delete, which its own label says. */
const CANVAS_ARIA_LABELS = {
  "node.a11yDescription.default": NODE_DESCRIPTION,
  "node.a11yDescription.keyboardDisabled": NODE_DESCRIPTION,
  "node.a11yDescription.ariaLiveMessage": ({
    direction,
    x,
    y,
  }: {
    direction: string;
    x: number;
    y: number;
  }) => `Moved selected node ${direction}. New position x ${x}, y ${y}`,
  "edge.a11yDescription.default":
    "A channel between two nodes; its name gives its type.",
  "controls.ariaLabel": "Canvas controls",
  "controls.zoomIn.ariaLabel": "Zoom in",
  "controls.zoomOut.ariaLabel": "Zoom out",
  "controls.fitView.ariaLabel": "Fit view",
  "minimap.ariaLabel": "Minimap",
  "handle.ariaLabel": "Connection point",
} as const;

const READ_ONLY_ARIA_LABELS = {
  ...CANVAS_ARIA_LABELS,
  "node.a11yDescription.default": NODE_DESCRIPTION_READ_ONLY,
  "node.a11yDescription.keyboardDisabled": NODE_DESCRIPTION_READ_ONLY,
} as const;

/** A toggled chain's nodes are measured again; if that never shows as a new initialisation, the skip lapses after this (F-308). */
const SKIP_FIT_FALLBACK_MS = 2000;
function ControlIcon({ d }: { readonly d: string }): JSX.Element {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={d} />
    </svg>
  );
}
/** A minimap rectangle takes its node's kind colours, and the selection colour when the node is selected (ADR 0103). */
const minimapClass = (node: CanvasFlowNode): string =>
  `kind-${APPEARANCE_GLYPHS[node.data.view.appearance].kind}${node.selected === true ? " is-selected" : ""}`;

/** The viewport's zoom as a percentage, between the zoom buttons of the toolbar (UX-21). */
function ZoomLevel(): JSX.Element {
  const percent = useViewportStore((state) =>
    Math.round(state.transform[2] * 100),
  );
  return (
    <span className="canvas-zoom-level">
      <span className="visually-hidden">Zoom level </span>
      {percent}%
    </span>
  );
}
/** Held while clicking, these add a node to the selection; Shift also drags a marquee (F-310, UX-26). */
const MULTI_SELECT_KEYS = ["Shift", "Meta", "Control"];

interface WorkflowCanvasProps {
  /** The workflow tab this canvas shows (the viewport bridge looks it up, F-301). */
  readonly tab: string;
  /** False for the one view that shows a node added from the palette: the viewport stays where it is (F-301). */
  readonly refit: boolean;
  /** A palette item was dropped here, at this flow point (F-301, UX-15). */
  readonly onPaletteDrop: (key: string, at: { x: number; y: number }) => void;
  /** An operator was dropped here: on the edge with this id, or on none (null), at this flow point (F-308, UX-15). */
  readonly onOperatorDrop: (
    key: string,
    edge: string | null,
    at: { x: number; y: number },
  ) => void;
  /** The edge selected on the canvas, which the store holds so the palette can insert into it (F-302, F-308). */
  readonly selectedEdge: string | null;
  readonly onSelectEdge: (id: string | null) => void;
  /** The ids of the chains drawn expanded, and the toggle (F-308, UX-28); both work read-only. */
  readonly expanded: ReadonlySet<string>;
  readonly onToggleChain: (id: string) => void;
  /** Below 1024 px (F-703, UX-04): nodes don't move, and there is no Auto-layout or minimap. */
  readonly readOnly: boolean;
  readonly projection: Projection;
  readonly portLabels: boolean;
  readonly onPortLabelsChange: (value: boolean) => void;
  readonly selected: string | null;
  readonly onSelect: (id: string | null) => void;
  /** The selected nodes, one or several (F-310); `selected` is the single one. */
  readonly selection: readonly string[];
  /** The selection changed to these nodes: Shift-click, Shift-drag marquee or the keyboard (F-310, UX-26). */
  readonly onSelectNodes: (ids: readonly string[]) => void;
  /** A request to centre a node (F-309); each `seq` is acted on once, by whichever canvas is ready first. */
  readonly focus: { readonly id: string; readonly seq: number } | null;
  /** Where this tab's canvas was left earlier in the session: it mounts there, with no first fit (F-319, UX-27). */
  readonly viewport?: TabViewport;
  /** The viewport changed; `user` is true while it is the user's own pan or zoom, not a fit (F-319, UX-27). */
  readonly onViewportChange: (
    viewport: { readonly x: number; readonly y: number; readonly zoom: number },
    user: boolean,
    size: CanvasSize,
  ) => void;
  /** The stored positions, kept up to date by the store (F-207). */
  readonly positions: Positions;
  /** Layout messages to show, oldest problem first. */
  readonly notices: readonly string[];
  /** Nodes the user moved (drag stop or keyboard); the store rounds and saves them. */
  readonly onMove: (moves: Positions) => void;
  /** The result of a layout run on this canvas. */
  readonly onPlace: (placement: Placement) => void;
  /** Edge id to the message of the mismatch diagnostic on its target port (UX-24, LA-32). */
  readonly mismatches: ReadonlyMap<string, string>;
  /** Asks the engine for the status of every input port while an output port is dragged; null when it can't answer (F-302). */
  readonly onConnectionTargets: (
    from: PortRef,
  ) => Promise<readonly ConnectionTarget[] | null>;
  /** An output port was dropped on an input port (F-302, UX-25). */
  readonly onConnect: (from: PortRef, to: PortRef) => void;
  /** What an output held over a call node would add and connect, or why not; null when nothing is offered (F-320, UX-25). */
  readonly onPortDropPlan: (
    from: PortRef,
    node: string,
  ) => Promise<PortDropResult | EngineRefusal | null>;
  /** An output was dropped on a node whose offer was shown: add the input or take and connect, or say why not (F-320). */
  readonly onPortDrop: (answer: PortDropResult | EngineRefusal) => void;
  /** Everything Connect… can offer for an output: ports, then adds; null when the engine can't answer (F-701, QA-11). */
  readonly onConnectChoices: (
    from: PortRef,
  ) => Promise<readonly ConnectChoice[] | null>;
  /** A choice of the Connect… dialog: connect, or add the input or take and connect; `message` is the toast on success (F-701). */
  readonly onConnectChoose: (
    from: PortRef,
    choice: ConnectChoice,
    message: string,
  ) => void;
  /** The selected or focused edge's target port is disconnected (F-302, UX-70). */
  readonly onDisconnect: (port: PortRef) => void;
  /** A workflow call was double-clicked, or Enter was pressed on it once selected: open its canvas tab; also read-only (F-307, UX-50). */
  readonly onOpenCallee: (id: string) => void;
  /** Any other node: open its edit popup. Left out in read-only (F-303, UX-40, F-703). */
  readonly onOpenNode?: (id: string, opener: HTMLElement | null) => void;
  /** The same popup on its Code tab (F-304); left out in read-only. */
  readonly onOpenCode?: (id: string, opener: HTMLElement | null) => void;
  /** Nodes on the engine's clipboard, for the menu's Paste (F-310, F-319). */
  readonly clipboardNodes: number;
  /** The context menu's Copy, Delete and Paste act on the selection, as the keys do (F-310, UX-26). */
  readonly onCopy: () => void;
  readonly onDelete: () => void;
  readonly onPaste: (at: { x: number; y: number }) => void;
}

// the newest focus request acted on: a canvas mounted later (another tab) doesn't repeat it
let handledFocus = 0;

function CanvasInner({
  tab,
  refit,
  onPaletteDrop,
  onOperatorDrop,
  selectedEdge,
  onSelectEdge: setSelectedEdge,
  expanded,
  onToggleChain,
  readOnly,
  projection,
  portLabels,
  onPortLabelsChange,
  selected,
  onSelect,
  selection,
  onSelectNodes,
  focus,
  viewport,
  onViewportChange,
  positions,
  notices,
  onMove,
  onPlace,
  mismatches,
  onConnectionTargets,
  onConnect,
  onPortDropPlan,
  onPortDrop,
  onConnectChoices,
  onConnectChoose,
  onDisconnect,
  onOpenCallee,
  onOpenNode,
  onOpenCode,
  clipboardNodes,
  onCopy,
  onDelete,
  onPaste,
}: WorkflowCanvasProps): JSX.Element {
  const registry = useProblems((s) => s.registry);
  const view = useMemo(
    () => canvasView(projection, { portLabels, expanded }),
    [projection, portLabels, expanded],
  );
  // nodes without a stored position are laid out by ELK. Until it answers they are held back: the placed nodes keep
  // drawing, and a first open (nothing placed) draws none, so the first fit has the final positions (F-207)
  const waiting = useMemo(
    () => unplaced(view, positions).length > 0,
    [view, positions],
  );
  const latest = useRef({ positions, onPlace });
  latest.current = { positions, onPlace };
  const [placing, setPlacing] = useState(false);
  const [arranging, setArranging] = useState(false);
  useEffect(() => {
    if (!waiting) {
      setPlacing(false);
      return;
    }
    let cancelled = false;
    setPlacing(true);
    void placeMissing(projection, latest.current.positions, runElk).then(
      (r) => {
        if (cancelled) return;
        setPlacing(false);
        latest.current.onPlace({
          positions: r.positions,
          saved: r.added,
          replace: false,
          notice: r.notice,
        });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [projection, waiting]);
  // a new view replaces the nodes at the current positions (the placed ones); a move or a layout run changes positions
  // in place below, and nodes ELK has just placed are added, which keeps the measured sizes and the viewport
  const initialNodes = useMemo(
    () => toFlowNodes(placedNodes(view, latest.current.positions), portLabels),
    [view, portLabels],
  );
  // controlled nodes: React Flow reports each node's measured size through onNodesChange
  const [nodes, setNodes, applyNodeChanges] = useNodesState(initialNodes);
  // a new view replaces the nodes, so they are measured and the view fitted again (F-205)
  useEffect(() => setNodes(initialNodes), [initialNodes, setNodes]);
  // the selection (held in the store) is applied apart from that, so it keeps the sizes and the viewport;
  // it also runs after each new view, which has replaced the nodes unselected
  const chosenIds = useRef<readonly string[]>(selection);
  chosenIds.current = selection;
  // biome-ignore lint/correctness/useExhaustiveDependencies: initialNodes re-applies the selection to the new nodes
  useEffect(
    () =>
      setNodes((current) =>
        current.map((n) =>
          n.selected === selection.includes(n.id)
            ? n
            : { ...n, selected: selection.includes(n.id) },
        ),
      ),
    [initialNodes, selection, setNodes],
  );
  useEffect(
    () =>
      setNodes((current) => {
        const have = new Set(current.map((n) => n.id));
        const added = toFlowNodes(placedNodes(view, positions), portLabels)
          .filter((n) => !have.has(n.id))
          // a node that arrives after the selection was applied (a placement lands after the view) is still selected
          .map((n) =>
            chosenIds.current.includes(n.id) ? { ...n, selected: true } : n,
          );
        let changed = added.length > 0;
        const next = current.map((n) => {
          const at = positions[n.id];
          if (
            at === undefined ||
            (at.x === n.position.x && at.y === n.position.y)
          )
            return n;
          changed = true;
          return { ...n, position: { x: at.x, y: at.y } };
        });
        return changed ? [...next, ...added] : current;
      }),
    [positions, view, portLabels, setNodes],
  );
  // selection is the store's: React Flow's select changes (click, Shift-click, marquee, keyboard) are folded into one list
  // and forwarded once; the changes themselves are dropped, so the store stays the one source (F-310, UX-26)
  const onNodesChange: OnNodesChange<CanvasFlowNode> = (changes) => {
    const picks = changes.getByType("select");
    if (picks.length > 0) {
      const next = new Set(chosenIds.current);
      for (const pick of picks)
        if (pick.selected) next.add(pick.id);
        else next.delete(pick.id);
      const list = [...next];
      if (
        list.length !== chosenIds.current.length ||
        list.some((id, i) => id !== chosenIds.current[i])
      ) {
        chosenIds.current = list;
        if (list.length > 0) setSelectedEdge(null);
        onSelectNodes(list);
      }
    }
    for (const pick of picks) changes.remove(pick);
    applyNodeChanges(changes);
    // a drag stop and a keyboard move (not a drag in progress) are saved (F-207)
    const moves: Record<string, { x: number; y: number }> = {};
    for (const c of changes.getByType("position"))
      if (c.dragging !== true && c.position !== undefined)
        moves[c.id] = c.position;
    if (Object.keys(moves).length > 0) onMove(moves);
  };
  // the edge selected on the canvas, to disconnect or insert an operator into; React Flow's own edge selection stays off
  // (F-206, F-302, F-308). It is the store's, so it stays selected while focus is in the palette
  const edgeIds = useMemo(() => new Set(view.edges.map((e) => e.id)), [view]);
  useEffect(() => {
    if (selectedEdge !== null && !edgeIds.has(selectedEdge))
      setSelectedEdge(null);
  }, [selectedEdge, edgeIds, setSelectedEdge]);
  // the edge an operator is held over (F-308); a cue, not a selection
  const [dropEdge, setDropEdge] = useState<string | null>(null);
  const edges = useMemo(
    () =>
      toFlowEdges(view, selected, mismatches, {
        selectedEdge,
        deletable: !readOnly,
        dropTarget: dropEdge,
      }),
    [view, selected, mismatches, selectedEdge, readOnly, dropEdge],
  );
  // while an output port is dragged: the engine's status for every input port. Until it answers, every target looks normal
  const [targets, setTargets] = useState<TargetStatusMap | null>(null);
  const dragging = useRef(0);
  // the output being dragged, the node under the pointer, and the offer shown after the pointer rests there (F-320)
  const [dragFrom, setDragFrom] = useState<PortRef | null>(null);
  const [overNode, setOverNode] = useState<string | null>(null);
  const nearHandle = useConnection((c) => c.inProgress && c.toHandle !== null);
  const held = useDropDwell(dragFrom !== null && !nearHandle ? overNode : null);
  const [offer, setOffer] = useState<{
    node: string;
    answer: PortDropResult | EngineRefusal;
    x: number;
    y: number;
  } | null>(null);
  const offerNow = useRef(offer);
  offerNow.current = offer;
  const clientPointer = useRef({ x: 0, y: 0 });
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new projection (a new revision) asks for the plan again
  useEffect(() => {
    if (held === null || dragFrom === null) {
      setOffer(null);
      return;
    }
    let cancelled = false;
    void onPortDropPlan(dragFrom, held).then((answer) => {
      if (!cancelled && answer !== null)
        setOffer({ node: held, answer, ...clientPointer.current });
    });
    return () => {
      cancelled = true;
    };
  }, [held, dragFrom, onPortDropPlan, projection]);
  const onConnectStart: OnConnectStart = (_event, params) => {
    const from =
      params.handleType === "source" && params.nodeId !== null
        ? portRefOfHandle(params.nodeId, params.handleId)
        : null;
    const mine = ++dragging.current;
    setDragFrom(from);
    if (from === null) return;
    void onConnectionTargets(from).then((answer) => {
      if (mine === dragging.current && answer !== null)
        setTargets(targetStatusMap(answer));
    });
  };
  const endDrag = (state: { readonly toHandle: unknown }) => {
    // an offer that was showing when the pointer was released away from every handle is taken (F-320)
    const shown = offerNow.current;
    dragging.current++;
    setTargets(null);
    setDragFrom(null);
    setOverNode(null);
    if (shown === null || state.toHandle !== null) return;
    onPortDrop(shown.answer);
  };
  // a target the dry run refused can't take the drop; mismatched ones can (LA-29)
  const isValidConnection = (c: {
    target: string;
    targetHandle?: string | null;
    source: string;
  }) => {
    if (c.source === c.target) return false;
    const to = portRefOfHandle(c.target, c.targetHandle);
    if (to === null) return false;
    return targets?.get(to.node)?.get(to.port) !== "refused";
  };
  const connected = (c: Connection) => {
    const from = portRefOfHandle(c.source, c.sourceHandle);
    const to = portRefOfHandle(c.target, c.targetHandle);
    if (from !== null && to !== null) onConnect(from, to);
  };
  // the context menu: right-click or Shift+F10 on a node, an edge or the pane. Opening it selects what it is about first
  const [menu, setMenu] = useState<{
    target: ActionTarget;
    at: { x: number; y: number };
  } | null>(null);
  const openMenu = (target: ActionTarget, at: { x: number; y: number }) => {
    if (target.kind === "node") {
      setSelectedEdge(null);
      if (!chosenIds.current.includes(target.id)) onSelect(target.id);
    } else if (target.kind === "edge") {
      if (readOnly) return;
      setSelectedEdge(target.id);
      onSelect(null);
    }
    setMenu({ target, at });
  };
  // double-click and Enter share one route: a workflow call opens its tab, any other node its popup (F-307, F-303)
  const open = (id: string, opener: HTMLElement | null) =>
    openNode(view.nodes.find((n) => n.id === id)?.opens === true, id, opener, {
      onOpenCallee,
      onOpenNode,
    });
  const onKeyDown = (event: KeyboardEvent) => {
    const target = event.target as HTMLElement;
    // Escape on a focused node clears the whole selection, not only that node (UX-26, UX-70, F-701)
    if (
      event.key === "Escape" &&
      chosenIds.current.length > 0 &&
      target.closest(".react-flow__node") !== null
    )
      onSelectNodes([]);
    // Shift+F10 and the ContextMenu key open the menu of the focused node, edge or the pane (UX-70)
    if (
      event.key === "ContextMenu" ||
      (event.key === "F10" && event.shiftKey)
    ) {
      const part = target.closest<HTMLElement>(
        ".react-flow__node, .react-flow__edge",
      );
      const id = part?.getAttribute("data-id") ?? null;
      const what: ActionTarget =
        part === null || id === null
          ? { kind: "pane" }
          : {
              kind: part.classList.contains("react-flow__node")
                ? "node"
                : "edge",
              id,
            };
      const box = (part ?? target).getBoundingClientRect();
      event.preventDefault();
      openMenu(what, { x: box.left + 8, y: box.top + 8 });
      return;
    }
    // Enter on the node that is already selected opens its popup; the first Enter only selects it (F-303, UX-40)
    const opens = opensPopup(event, selected);
    if (opens !== null) {
      event.preventDefault();
      open(opens, target.closest<HTMLElement>(".react-flow__node"));
      return;
    }
    const onEdge = target.closest<HTMLElement>(".react-flow__edge");
    const id = onEdge?.getAttribute("data-id") ?? null;
    // a key typed in a field is the field's
    if (
      id === null &&
      target.closest("input, textarea, select, button, [contenteditable]")
    )
      return;
    const action = edgeKeyAction(event.key, readOnly);
    if (action === null) return;
    if (action === "clear") {
      setSelectedEdge(null);
      return;
    }
    const found = view.edges.find((e) => e.id === (id ?? selectedEdge));
    if (found === undefined) return;
    event.preventDefault();
    if (action === "select") {
      setSelectedEdge(found.id);
      onSelect(null);
    } else {
      setSelectedEdge(null);
      onDisconnect({ node: found.target, port: found.targetPort });
    }
  };
  // Delete acts on the edge that has the focus: once focus moves to a node, none is selected. Focus leaving the canvas
  // keeps the edge selected, so Enter on an operator in the palette inserts into it (F-308)
  const onFocus = (event: FocusEvent) => {
    const onEdge = (event.target as HTMLElement).closest<HTMLElement>(
      ".react-flow__edge",
    );
    if (onEdge?.getAttribute("data-id") !== selectedEdge) setSelectedEdge(null);
  };
  // shown at the pointer, outside the zoomed viewport so it stays readable (UX-24)
  const [tooltip, setTooltip] = useState<{
    text: string;
    x: number;
    y: number;
  } | null>(null);
  const showTooltip = (event: MouseEvent, edge: CanvasFlowEdge) => {
    setTooltip({
      text: edge.data?.tooltip ?? "",
      x: event.clientX,
      y: event.clientY,
    });
  };
  // the offer of a drop on a node takes the tooltip's place while it is shown (F-320, UX-25)
  const shownTooltip =
    offer !== null && dragFrom !== null
      ? {
          text:
            "ok" in offer.answer
              ? offer.answer.message
              : `Drop to add ${offer.answer.offer} and connect`,
          x: offer.x,
          y: offer.y,
        }
      : tooltip;
  const initialized = useNodesInitialized();
  const {
    fitView,
    getNode,
    getNodes,
    setViewport,
    getZoom,
    setCenter,
    screenToFlowPosition,
    zoomIn,
    zoomOut,
  } = useReactFlow();
  const colorMode = useTheme((s) => s.resolved);
  const keepViewport = useRef(!refit);
  keepViewport.current = !refit;
  // set by a chain toggle: the next time the nodes are initialised again is not a reason to refit (F-308)
  const skipNextFit = useRef(false);
  // a tab that was left with its own pan or zoom comes back as it was, and its first fit is skipped (F-319, UX-27)
  // (React Flow measures the nodes again at mount, so "first" means: until the projection changes)
  const restored = useRef(viewport !== undefined);
  const mountedProjection = useRef(projection);
  // only a change to the nodes or edges ends it: a node that was moved arrives as a new projection too
  if (!sameStructure(projection, mountedProjection.current))
    restored.current = false;
  // true while the viewport is the user's own: a resize doesn't refit it, and any fit clears it
  const userSet = useRef(viewport?.user === true);
  const { viewportStore } = useReactFlowStoreApi();
  // a restored viewport that was a fit holds for the size it was made at; looked at once, when the canvas is back (F-719)
  const fittedAt = useRef(viewport?.user === false ? viewport.size : undefined);
  const empty = isEmptyWorkflow(projection);
  // every fit keeps the zoom at or above the floor (ADR 0103), except in read-only; the refit on resize below does too, except after a view-mode switch
  const fit = () => {
    userSet.current = false;
    // an empty workflow's graph sits top-left, clear of the empty state in the middle of the pane (F-714)
    if (empty) return setViewport(emptyViewport(getNodesBounds(getNodes())));
    // read-only is for looking: the whole graph is shown, however small (the ReadOnly artboard, F-717)
    if (readOnly) return fitView(FIT_OPTIONS);
    const floored = flooredViewport(
      getNodesBounds(getNodes()),
      viewportStore.getState(),
    );
    if (floored === null) return fitView(FIT_OPTIONS);
    return setViewport(floored);
  };
  const [ready, setReady] = useState(false);
  // React Flow reads this prop on every render and drops its queued fit when it changes, which would leave the
  // fit promise below pending forever: the viewport stored after the first fit must not flip it (F-207)
  // an empty workflow is fitted by `fit` instead, which anchors it top-left (F-714)
  const [fitOnMount] = useState(() => viewport === undefined && !empty);
  // biome-ignore lint/correctness/useExhaustiveDependencies: fit only reads refs and fitView
  useEffect(() => {
    if (!initialized) return;
    // a node dropped or added from the palette keeps the viewport where the user has it (F-301)
    if (skipNextFit.current) {
      skipNextFit.current = false;
      setReady(true);
      return;
    }
    const was = fittedAt.current;
    fittedAt.current = undefined;
    const now = viewportStore.getState();
    const resized =
      was !== undefined &&
      (was.width !== now.width || was.height !== now.height);
    // `resized` wins over both: a fit kept through a palette add is still a fit made at the other size
    if ((keepViewport.current || restored.current) && !resized) {
      setReady(true);
      return;
    }
    let cancelled = false;
    void fit().then(() => {
      if (!cancelled) setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [initialized, fitView]);
  // centre a node the problems panel asked for, at the current zoom (F-309, UX-30)
  useEffect(() => {
    if (!ready || focus === null || focus.seq <= handledFocus) return;
    handledFocus = focus.seq;
    const node = getNode(focus.id);
    if (node === undefined) return;
    const width = node.measured?.width ?? node.width ?? 0;
    const height = node.measured?.height ?? node.height ?? 0;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    // where a problem took the canvas is the user's choice: no resize or return refits over it (F-719)
    userSet.current = true;
    void setCenter(node.position.x + width / 2, node.position.y + height / 2, {
      zoom: getZoom(),
      duration: reduced ? 0 : 200,
    });
  }, [ready, focus, getNode, getZoom, setCenter]);
  const host = useRef<HTMLDivElement>(null);
  const mode = useWorkspace((s) => s.tabs.find((t) => t.id === tab)?.mode);
  useRefitOnResize(host, FIT_OPTIONS, userSet, mode ?? "graph", fit);
  // where the pointer is over the canvas, so a paste key lands the nodes there (F-310)
  const pointer = useRef<{ x: number; y: number } | null>(null);
  // the palette reaches the viewport through this bridge (F-301)
  useEffect(
    () =>
      registerViewport({
        tab,
        centre() {
          const box = host.current?.getBoundingClientRect();
          return screenToFlowPosition({
            x: (box?.left ?? 0) + (box?.width ?? 0) / 2,
            y: (box?.top ?? 0) + (box?.height ?? 0) / 2,
          });
        },
        pointer: () => pointer.current,
      }),
    [tab, screenToFlowPosition],
  );
  // the page keys F and L reach the buttons' actions through this bridge (F-701, UX-70)
  const commands = useRef({ fit: () => {}, layoutAll: () => {} });
  useEffect(
    () =>
      registerCanvasCommands(tab, {
        fit: () => commands.current.fit(),
        layoutAll: () => commands.current.layoutAll(),
      }),
    [tab],
  );
  const edgeUnder = (event: DragEvent): string | null =>
    edgeAtPoint(
      host.current?.ownerDocument ?? document,
      event.clientX,
      event.clientY,
    );
  const onDragOver = (event: DragEvent) => {
    if (!hasPaletteDrag(event.dataTransfer)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    // an operator held over an edge lights it up; it goes into that edge when dropped (F-308, UX-15)
    setDropEdge(
      hasOperatorDrag(event.dataTransfer) && !readOnly
        ? edgeUnder(event)
        : null,
    );
  };
  const onDragLeave = (event: DragEvent) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null))
      setDropEdge(null);
  };
  const onDrop = (event: DragEvent) => {
    const key = readPaletteDrag(event.dataTransfer);
    if (key === null) return;
    event.preventDefault();
    setDropEdge(null);
    const at = screenToFlowPosition({ x: event.clientX, y: event.clientY });
    // read-only has no palette to drop from: an operator that arrives anyway goes nowhere (ADR 0056)
    if (isOperatorKey(key)) {
      if (!readOnly) onOperatorDrop(key, edgeUnder(event), at);
      return;
    }
    onPaletteDrop(key, at);
  };
  // Auto-layout moves nodes in place, so the viewport is fitted again once React Flow has them
  const fitNext = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: nodes is the trigger: it changes when the layout lands; fit reads refs
  useEffect(() => {
    if (!fitNext.current) return;
    fitNext.current = false;
    void fit();
  }, [nodes, fitView]);
  const chosen = nodes.filter((n) => n.selected).map((n) => n.id);
  const several = chosen.length >= 2;
  // the live region: what a selection made with the keys comes to (QA-11, F-701); silent until the first change
  const titleOf = (id: string) =>
    view.nodes.find((n) => n.id === id)?.title ?? id;
  const [announcement, setAnnouncement] = useState("");
  const announced = useRef(false);
  const chosenKey = chosen.join("\u0000");
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a change of the selection is announced
  useEffect(() => {
    if (!announced.current) {
      announced.current = true;
      return;
    }
    const edge = view.edges.find((e) => e.id === selectedEdge);
    setAnnouncement(selectionMessage(chosen, titleOf, edge ?? null));
  }, [chosenKey, selectedEdge]);
  const autoLayoutLabel = several
    ? "Auto-layout selected nodes"
    : "Auto-layout all nodes";
  // `only` is the nodes to arrange; fewer than two means all of them
  const runAutoLayout = async (only: readonly string[] = chosen) => {
    setArranging(true);
    try {
      const result = await autoLayout(
        projection,
        latest.current.positions,
        only,
        runElk,
      );
      const saved: Record<string, { x: number; y: number }> = {};
      for (const id of result.replace ? Object.keys(result.positions) : only)
        saved[id] = result.positions[id] as { x: number; y: number };
      fitNext.current = true;
      setNodes((current) =>
        current.map((n) => {
          const at = result.positions[n.id];
          return at === undefined
            ? n
            : { ...n, position: { x: at.x, y: at.y } };
        }),
      );
      onPlace({
        positions: result.positions,
        saved,
        replace: result.replace,
        notice: null,
      });
    } catch (error) {
      onPlace({
        positions: latest.current.positions,
        saved: {},
        replace: false,
        notice: `Auto-layout isn't available (${error instanceof Error ? error.message : String(error)}).`,
      });
    } finally {
      setArranging(false);
    }
  };
  commands.current = {
    fit: () => void fit(),
    layoutAll: () => void runAutoLayout([]),
  };
  // expanding or collapsing a chain redraws it where it is: the viewport stays (F-308, UX-28)
  const toggleChain = (id: string) => {
    skipNextFit.current = true;
    setTimeout(() => {
      skipNextFit.current = false;
    }, SKIP_FIT_FALLBACK_MS);
    onToggleChain(id);
  };
  const nodeElement = (id: string) =>
    host.current?.querySelector<HTMLElement>(
      `.react-flow__node[data-id="${CSS.escape(id)}"]`,
    ) ?? null;
  // the Connect… dialog: the keyboard route to a connection (F-701, QA-11, ADR 0105)
  const [connecting, setConnecting] = useState<PortRef | null>(null);
  const [choices, setChoices] = useState<readonly ConnectChoice[] | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new projection (a new revision) asks again
  useEffect(() => {
    if (connecting === null) return;
    let cancelled = false;
    void onConnectChoices(connecting).then((answer) => {
      if (!cancelled) setChoices(answer ?? []);
    });
    return () => {
      cancelled = true;
    };
  }, [connecting, onConnectChoices, projection]);
  const closeConnect = () => {
    const id = connecting?.node;
    setConnecting(null);
    setChoices(null);
    if (id !== undefined) nodeElement(id)?.focus();
  };
  const menuActions =
    menu === null
      ? []
      : actionsFor(menu.target, {
          readOnly,
          apple: isApplePlatform(navigator.platform),
          selection: chosen,
          clipboardNodes,
          node: (id) => {
            const node = projection.nodes.find((n) => n.id === id);
            return node === undefined
              ? undefined
              : nodeFacts(
                  node,
                  view.nodes.find((n) => n.id === id)?.opens === true,
                  view.nodes.find((n) => n.id === id)?.expanded === true,
                  registry,
                );
          },
          run: {
            edit: (id) => onOpenNode?.(id, nodeElement(id)),
            code: (id) => onOpenCode?.(id, nodeElement(id)),
            connect: (id) => {
              const first = view.nodes.find((n) => n.id === id)?.outputs[0];
              if (first !== undefined)
                setConnecting({ node: id, port: first.id });
            },
            openCallee: onOpenCallee,
            copy: onCopy,
            remove: onDelete,
            layoutSelected: () => void runAutoLayout(),
            disconnect: (edgeId) => {
              const found = view.edges.find((e) => e.id === edgeId);
              if (found === undefined) return;
              setSelectedEdge(null);
              onDisconnect({ node: found.target, port: found.targetPort });
            },
            paste: () => onPaste(screenToFlowPosition(menu.at)),
            layoutAll: () => void runAutoLayout([]),
            fit: () => void fit(),
            toggleChain,
          },
        } satisfies CanvasActionState);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a drop target for palette drags (the keyboard way is Enter on the palette item, UX-15) and the keys of a focused or selected edge (F-302)
    <div
      ref={host}
      className="workflow-canvas"
      tabIndex={-1}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onKeyDown={onKeyDown}
      onPointerMove={(event) => {
        pointer.current = screenToFlowPosition({
          x: event.clientX,
          y: event.clientY,
        });
        if (dragFrom === null) return;
        clientPointer.current = { x: event.clientX, y: event.clientY };
        // only a call takes an input or take; the others offer nothing
        const over = nodeAt(pointer.current, nodes)?.id ?? null;
        const isCall =
          projection.nodes.find((n) => n.id === over)?.kind === "call";
        setOverNode(over === dragFrom.node || !isCall ? null : over);
      }}
      onPointerLeave={() => {
        pointer.current = null;
      }}
      onFocus={onFocus}
      data-canvas-state={ready ? "ready" : "loading"}
    >
      <div role="status" className="visually-hidden canvas-announcer">
        {announcement}
      </div>
      <div role="status" className="canvas-notices">
        {placing || arranging ? <p>Laying out nodes…</p> : null}
        {notices.map((text) => (
          <p key={text}>{text}</p>
        ))}
      </div>
      <ConnectTargetsContext.Provider value={targets}>
        <ChainToggleContext.Provider value={toggleChain}>
          <ReactFlow
            nodes={nodes}
            onNodesChange={onNodesChange}
            edges={edges}
            elevateEdgesOnSelect={false}
            nodeTypes={NODE_TYPES}
            edgeTypes={EDGE_TYPES}
            forceColorMode={colorMode}
            fitView={fitOnMount}
            fitViewOptions={readOnly ? FIT_OPTIONS : MOUNT_FIT_OPTIONS}
            minZoom={MIN_ZOOM}
            defaultViewport={viewport}
            onMoveStart={(event) => {
              if (event !== null) userSet.current = true;
            }}
            onMoveEnd={(_event, v) => {
              const { width, height } = viewportStore.getState();
              onViewportChange(v, userSet.current, { width, height });
            }}
            nodesDraggable={!readOnly}
            nodesConnectable={!readOnly}
            connectionMode={ConnectionMode.Strict}
            isValidConnection={isValidConnection}
            onConnectStart={onConnectStart}
            onConnect={connected}
            onConnectEnd={(_event, state) => endDrag(state)}
            multiSelectionKeyCode={MULTI_SELECT_KEYS}
            selectionKeyCode="Shift"
            selectionMode={SelectionMode.Partial}
            onNodeClick={(event, n) => {
              setSelectedEdge(null);
              // a Shift, Ctrl or ⌘ click adds to or takes from the selection, which React Flow reported already
              if (event.shiftKey || event.ctrlKey || event.metaKey) return;
              onSelect(n.id);
            }}
            onNodeDoubleClick={(event, n) =>
              open(n.id, event.currentTarget as HTMLElement)
            }
            zoomOnDoubleClick={false}
            onEdgeClick={(_event, edge) => {
              if (readOnly) return;
              setSelectedEdge(edge.id);
              onSelect(null);
            }}
            onNodeContextMenu={(event, n) => {
              event.preventDefault();
              openMenu(
                { kind: "node", id: n.id },
                { x: event.clientX, y: event.clientY },
              );
            }}
            onEdgeContextMenu={(event, edge) => {
              event.preventDefault();
              openMenu(
                { kind: "edge", id: edge.id },
                { x: event.clientX, y: event.clientY },
              );
            }}
            onPaneContextMenu={(event) => {
              event.preventDefault();
              openMenu(
                { kind: "pane" },
                { x: event.clientX, y: event.clientY },
              );
            }}
            onPaneClick={() => {
              setSelectedEdge(null);
              onSelect(null);
            }}
            deleteKeyCode={null}
            ariaLabelConfig={
              readOnly ? READ_ONLY_ARIA_LABELS : CANVAS_ARIA_LABELS
            }
            attributionPosition="bottom-right"
            onEdgeMouseEnter={showTooltip}
            onEdgeMouseMove={showTooltip}
            onEdgeMouseLeave={() => setTooltip(null)}
          >
            <Background gap={16} size={2} />
            <Controls
              showZoom={false}
              showFitView={false}
              showInteractive={false}
              orientation="horizontal"
              position="bottom-left"
            >
              {readOnly ? null : (
                <>
                  <Tooltip text="Zoom out" side="top">
                    <ControlButton
                      onClick={() => {
                        userSet.current = true;
                        void zoomOut();
                      }}
                      aria-label="Zoom out"
                      className="react-flow__controls-zoomout"
                    >
                      <ControlIcon d="M3 8h10" />
                    </ControlButton>
                  </Tooltip>
                  <ZoomLevel />
                  <Tooltip text="Zoom in" side="top">
                    <ControlButton
                      onClick={() => {
                        userSet.current = true;
                        void zoomIn();
                      }}
                      aria-label="Zoom in"
                      className="react-flow__controls-zoomin"
                    >
                      <ControlIcon d="M8 3v10M3 8h10" />
                    </ControlButton>
                  </Tooltip>
                  <span className="canvas-toolbar-sep" aria-hidden="true" />
                </>
              )}
              <Tooltip text="Fit view" side="top">
                <ControlButton
                  onClick={() => void fit()}
                  aria-label="Fit view"
                  className="react-flow__controls-fitview"
                >
                  <ControlIcon d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" />
                </ControlButton>
              </Tooltip>
              {readOnly ? null : (
                <Tooltip text={autoLayoutLabel} side="top">
                  <ControlButton
                    onClick={() => void runAutoLayout()}
                    aria-label={autoLayoutLabel}
                  >
                    <ControlIcon d="M3 2h3a1 1 0 011 1v2a1 1 0 01-1 1H3a1 1 0 01-1-1V3a1 1 0 011-1zM10 10h3a1 1 0 011 1v2a1 1 0 01-1 1h-3a1 1 0 01-1-1v-2a1 1 0 011-1zM4.5 6v3.5a1 1 0 001 1H9" />
                  </ControlButton>
                </Tooltip>
              )}
              {readOnly ? null : (
                <Tooltip text="Port labels" side="top">
                  <ControlButton
                    onClick={() => onPortLabelsChange(!portLabels)}
                    aria-pressed={portLabels}
                    aria-label="Port labels"
                  >
                    <ControlIcon d="M2 8.5V3h5.5L14 9.5 9.5 14z" />
                  </ControlButton>
                </Tooltip>
              )}
            </Controls>
            {mode === "split" ? (
              <Panel position="bottom-left" className="canvas-split-hint">
                Selecting a node highlights its lines
              </Panel>
            ) : null}
            {readOnly ? null : (
              <MiniMap
                pannable
                zoomable
                style={{ width: 150, height: 96 }}
                nodeClassName={minimapClass}
                maskStrokeWidth={1.5}
              />
            )}
          </ReactFlow>
        </ChainToggleContext.Provider>
      </ConnectTargetsContext.Provider>
      {empty ? (
        <EmptyWorkflow readOnly={readOnly} onSearch={focusPaletteSearch} />
      ) : null}
      {menu === null || menuActions.length === 0 ? null : (
        <ContextMenu
          items={menuActions}
          label="Canvas actions"
          at={menu.at}
          fallbackFocus={() => host.current}
          onClose={() => setMenu(null)}
        />
      )}
      {connecting === null ? null : (
        <ConnectDialog
          from={connecting}
          outputs={
            view.nodes.find((n) => n.id === connecting.node)?.outputs ?? []
          }
          choices={choices}
          onFrom={(port) => {
            setChoices(null);
            setConnecting({ node: connecting.node, port });
          }}
          onChoose={(choice) => {
            onConnectChoose(
              connecting,
              choice,
              `Connected ${titleOf(connecting.node)} to ${titleOf(choice.node)}`,
            );
          }}
          onClose={closeConnect}
        />
      )}
      {shownTooltip === null ? null : (
        <div
          role="tooltip"
          className="edge-tooltip"
          style={{ left: shownTooltip.x + 12, top: shownTooltip.y + 12 }}
        >
          {shownTooltip.text}
        </div>
      )}
    </div>
  );
}

export default function WorkflowCanvas(
  props: WorkflowCanvasProps,
): JSX.Element {
  return (
    <ReactFlowProvider>
      <CanvasInner {...props} />
    </ReactFlowProvider>
  );
}
