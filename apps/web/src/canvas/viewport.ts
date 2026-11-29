// The bridge from the palette to the canvas's viewport (F-301, UX-15): the palette lives outside the React Flow provider,
// so the mounted canvas registers what it can answer, like `registerFlush` in the canvas store.
import type { Point, Projection } from "@nf-builder/engine";

export interface CanvasViewport {
  /** The workflow tab whose canvas this is. */
  readonly tab: string;
  /** The centre of the visible canvas, in flow coordinates. */
  centre(): Point;
  /** Where the pointer last was over this canvas, in flow coordinates; null when it is outside (F-310, paste). */
  pointer?(): Point | null;
}

const mounted = new Map<string, CanvasViewport>();

/** Registers a mounted canvas; returns the function that removes it (and leaves a later one for the tab alone). */
export function registerViewport(viewport: CanvasViewport): () => void {
  mounted.set(viewport.tab, viewport);
  return () => {
    if (mounted.get(viewport.tab) === viewport) mounted.delete(viewport.tab);
  };
}

export function activeViewport(tab: string): CanvasViewport | null {
  return mounted.get(tab) ?? null;
}

/**
 * Whether two projections have the same nodes and edges. A node that was only moved arrives as a new projection with
 * the same structure, which must not refit a viewport the user has set; an added or removed node or edge may (F-319, UX-27).
 */
export function sameStructure(
  a: Pick<Projection, "nodes" | "edges">,
  b: Pick<Projection, "nodes" | "edges">,
): boolean {
  if (a === b) return true;
  const same = (x: readonly { id: string }[], y: readonly { id: string }[]) =>
    x.length === y.length && x.every((item, i) => item.id === y[i]?.id);
  return same(a.nodes, b.nodes) && same(a.edges, b.edges);
}
