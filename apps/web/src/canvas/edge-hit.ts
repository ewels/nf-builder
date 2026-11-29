// The edge under a point, for an operator dropped on it (F-308, UX-15). The edge hit area is React Flow's interaction
// path, so this reads what the browser says is there instead of measuring curves, and it selects nothing.

/** The part of an element this reads. */
interface Hit {
  closest(
    selector: string,
  ): { getAttribute(name: string): string | null } | null;
}

/** The part of `document` this reads. */
interface HitRoot {
  elementsFromPoint(x: number, y: number): readonly Hit[];
}

/**
 * The id of the edge at the client point, from `data-id` of its `.react-flow__edge`; null when a node is on top of it (a
 * node is drawn above the edges) or the point is over the pane, a handle or anything else.
 */
export function edgeAtPoint(
  root: HitRoot,
  clientX: number,
  clientY: number,
): string | null {
  for (const element of root.elementsFromPoint(clientX, clientY)) {
    if (element.closest(".react-flow__node") !== null) return null;
    const edge = element.closest(".react-flow__edge");
    if (edge !== null) return edge.getAttribute("data-id");
  }
  return null;
}
