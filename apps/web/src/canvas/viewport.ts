// The bridge from the palette to the canvas's viewport (F-301, UX-15): the palette lives outside the React Flow provider,
// so the mounted canvas registers what it can answer, like `registerFlush` in the canvas store.
import type { Point, Projection } from "@nf-builder/engine";
import type { FitViewOptions } from "@xyflow/react";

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

/** The height the floating breadcrumb and plugin strip cover at the top of the canvas, and the toolbar at the bottom. */
export const OVERLAY_TOP_PX = 88;
export const TOOLBAR_BOTTOM_PX = 56;

/** Every fit (first layout, Fit view, refit on resize) keeps the nodes clear of the floating overlays (F-709, UX-26). */
/** React Flow's own lowest zoom is 0.5, which a half-width pane (Split) needs less than for a full-width template graph. */
export const MIN_ZOOM = 0.2;

export const FIT_OPTIONS: FitViewOptions = {
  minZoom: MIN_ZOOM,
  maxZoom: 1,
  padding: {
    top: `${OVERLAY_TOP_PX}px`,
    bottom: `${TOOLBAR_BOTTOM_PX}px`,
    x: "10%",
  },
};
