// The canvas view of a projection (F-205, AR-31): appearance, title, subtitle, badge, ports and positions per node, and
// a dataflow style and tooltip per edge. Pure and plain data.

import type {
  Callee,
  ChainNode,
  FlowType,
  GraphNode,
  Port,
  Projection,
} from "@nf-builder/lang-core";
import { formatFlowType } from "../projection/types";
import { layeredLayout } from "./layout";
import { CANVAS_METRICS } from "./metrics";
import type {
  CanvasAppearance,
  CanvasEdgeView,
  CanvasNodeView,
  CanvasPortView,
  CanvasStepView,
  CanvasView,
  CanvasViewOptions,
} from "./types";

interface Look {
  readonly appearance: CanvasAppearance;
  readonly shape: "card" | "pill";
  readonly title: string;
  readonly subtitle: string | null;
  readonly kindWord: string;
  readonly note: string | null;
}

const card = (
  appearance: CanvasAppearance,
  title: string,
  subtitle: string,
  kindWord: string,
  note: string | null = null,
): Look => ({ appearance, shape: "card", title, subtitle, kindWord, note });

function callLook(label: string, callee: Callee): Look {
  if (callee.status === "unparsed")
    return card(
      "unparsed",
      label,
      "could not be parsed",
      "call",
      "could not be parsed",
    );
  if (callee.status === "unresolved")
    return card("unparsed", label, "not found", "call", "not found");
  if (callee.kind === "workflow" || callee.kind === "pipeline")
    return card(
      "workflow",
      label,
      callee.module ?? callee.kind,
      callee.kind,
      callee.module,
    );
  if (callee.module !== null)
    return card("module", label, callee.module, "module", callee.module);
  if (callee.kind === "agent") return card("agent", label, "agent", "agent");
  return card(
    "process",
    label,
    callee.kind ?? "process",
    callee.kind ?? "process",
  );
}

function look(node: GraphNode, expanded = false): Look {
  switch (node.kind) {
    case "call":
      return callLook(node.label, node.callee);
    case "chain": {
      const title = node.steps.map((s) => s.operator).join(" → ");
      return expanded
        ? {
            appearance: "chain",
            shape: "card",
            title,
            subtitle: "operator chain",
            kindWord: "operator",
            note: null,
          }
        : {
            appearance: "chain",
            shape: "pill",
            title,
            subtitle: null,
            kindWord: "operator",
            note: null,
          };
    }
    case "factory":
      return card("factory", node.label, "channel factory", "factory");
    case "params":
      return card("params", "params", "pipeline inputs", "params");
    case "output":
      return card("output", "output", "publish", "output");
    case "take":
    case "emit":
      return {
        appearance: node.kind,
        shape: "pill",
        title: node.name,
        subtitle: node.kind,
        kindWord: node.kind,
        note: null,
      };
    case "code":
      return card("code", node.label, "code", "code");
  }
}

/** The title the canvas draws for a node; the details pane uses it to name connections (F-206). */
export const nodeTitle = (node: GraphNode): string => look(node).title;

/** The appearance the canvas gives a node; the details pane uses it for its tile (F-713). */
export const nodeAppearance = (node: GraphNode): CanvasAppearance =>
  look(node).appearance;

/** A type as the canvas and the details pane show it; null when nothing is known. */
export const typeText = (type: FlowType | null): string | null =>
  type === null || (type.dataflow === null && type.element === null)
    ? null
    : formatFlowType(type);

const portView = (p: Port): CanvasPortView => ({
  id: p.id,
  label: p.label,
  type: typeText(p.type),
  dataflow: p.type?.dataflow ?? "unknown",
});

/**
 * The row of each port of a chain, one row per step (F-308, UX-28): `in` and what the closures read on the first, a
 * step's own argument ports (`<step>:<argument>`) on its row, `out` on the last.
 */
function chainRows(node: ChainNode): ReadonlyMap<string, number> {
  const last = Math.max(node.steps.length - 1, 0);
  const rows = new Map<string, number>();
  for (const p of node.inputs) {
    const step = /^(\d+):/.exec(p.id)?.[1];
    rows.set(p.id, step === undefined ? 0 : Math.min(Number(step) - 1, last));
  }
  for (const p of node.outputs) rows.set(p.id, last);
  return rows;
}

function stepViews(
  node: ChainNode,
  rows: ReadonlyMap<string, number>,
): CanvasStepView[] {
  return node.steps.map((s, i) => ({
    operator: s.operator,
    ports: [...node.inputs, ...node.outputs]
      .map((p) => p.id)
      .filter((id) => rows.get(id) === i),
  }));
}

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

function size(
  shape: "card" | "pill",
  title: string,
  prefixWidth: number,
  ports: number,
  rowHeight: number,
  toggle = false,
): { width: number; height: number } {
  const m = CANVAS_METRICS;
  if (shape === "pill")
    return {
      width: Math.min(
        m.pillMaxWidth,
        Math.max(
          m.pillMinWidth,
          title.length * m.pillCharWidth +
            m.pillPadding +
            prefixWidth +
            (toggle ? m.pillToggleWidth : 0),
        ),
      ),
      height: m.pillHeight,
    };
  return {
    width: m.cardWidth,
    height:
      m.headerHeight +
      ports * rowHeight +
      (ports > 0 ? m.portsPadding : 0) +
      m.cardBorder,
  };
}

export function canvasView(
  projection: Projection,
  options: CanvasViewOptions,
): CanvasView {
  const labelled = options.portLabels
    ? CANVAS_METRICS.rowHeight
    : CANVAS_METRICS.compactRowHeight;
  const sized = projection.nodes.map((node) => {
    const open =
      node.kind === "chain" && options.expanded?.has(node.id) === true;
    const l = look(node, open);
    // an expanded chain names its steps on rows, so they keep their height without port labels
    const rowHeight = open ? CANVAS_METRICS.rowHeight : labelled;
    const dims = size(
      l.shape,
      l.title,
      Math.max(
        CANVAS_METRICS.pillPrefixWidth,
        l.kindWord.length * CANVAS_METRICS.kindCharWidth +
          CANVAS_METRICS.kindGap,
      ),
      node.kind === "chain" && open
        ? Math.max(node.steps.length, 1)
        : Math.max(node.inputs.length, node.outputs.length),
      rowHeight,
      node.kind === "chain",
    );
    return {
      id: node.id,
      kind: node.kind,
      node,
      look: l,
      open,
      rowHeight,
      ...dims,
    };
  });
  const positions = layeredLayout(
    sized,
    projection.edges.map((e) => ({ source: e.from.node, target: e.to.node })),
  );
  const nodes: CanvasNodeView[] = sized.map(
    ({ node, look: l, width, height, open, rowHeight }) => {
      const badge =
        node.kind === "call" && node.callee.typed === true ? "typed" : null;
      const parts = [
        l.title,
        l.subtitle ?? l.appearance,
        ...(badge === null ? [] : [badge]),
        count(node.inputs.length, "input"),
        count(node.outputs.length, "output"),
        ...(open ? ["expanded"] : []),
      ];
      const at = positions.get(node.id) ?? { x: 0, y: 0 };
      const rows = node.kind === "chain" ? chainRows(node) : null;
      const inRow = (p: Port): CanvasPortView => ({
        ...portView(p),
        ...(open && rows ? { row: rows.get(p.id) as number } : {}),
      });
      return {
        id: node.id,
        kind: node.kind,
        appearance: l.appearance,
        shape: l.shape,
        title: l.title,
        subtitle: l.subtitle,
        kindWord: l.kindWord,
        note: l.note,
        badge,
        opens:
          node.kind === "call" &&
          node.callee.status === "modelled" &&
          (node.callee.kind === "workflow" || node.callee.kind === "pipeline"),
        inputs: node.inputs.map(inRow),
        outputs: node.outputs.map(inRow),
        ariaLabel: parts.join(", "),
        x: at.x,
        y: at.y,
        width,
        height,
        rowHeight,
        ...(node.kind === "chain" && rows
          ? { steps: stepViews(node, rows), expanded: open }
          : { expanded: false }),
      };
    },
  );
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const edges: CanvasEdgeView[] = projection.edges.map((e) => {
    const source = byId.get(e.from.node);
    const portLabel =
      source?.outputs.find((p) => p.id === e.from.port)?.label ?? e.from.port;
    const where = e.variable ?? `${source?.title ?? e.from.node} ${portLabel}`;
    return {
      id: e.id,
      source: e.from.node,
      sourcePort: e.from.port,
      target: e.to.node,
      targetPort: e.to.port,
      dataflow: e.type.dataflow ?? "unknown",
      tooltip: `${typeText(e.type) ?? "Unknown type"} · ${where}`,
    };
  });
  return { nodes, edges };
}
