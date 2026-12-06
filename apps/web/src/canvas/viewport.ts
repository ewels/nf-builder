// The bridge from the palette to the canvas's viewport (F-301, UX-15): the palette lives outside the React Flow provider,
// so the mounted canvas registers what it can answer, like `registerFlush` in the canvas store.
import type { Point, Projection } from "@nf-builder/engine";
import type { FitViewOptions, Rect, Viewport } from "@xyflow/react";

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

/** The height the floating panel bar and plugin strip cover at the top of the canvas, and the toolbar at the bottom. */
export const OVERLAY_TOP_PX = 52;
export const TOOLBAR_BOTTOM_PX = 56;

/** React Flow's default lowest zoom (0.5) is too high to fit a template graph in a Split pane. */
export const MIN_ZOOM = 0.2;

/** Every fit (first layout, Fit view, refit on resize) keeps the nodes clear of the floating overlays (F-709, UX-26). */
export const FIT_OPTIONS: FitViewOptions = {
  maxZoom: 1,
  padding: {
    top: `${OVERLAY_TOP_PX}px`,
    bottom: `${TOOLBAR_BOTTOM_PX}px`,
    x: "10%",
  },
};

/** The lowest zoom a fit uses (ADR 0103): a larger graph is cropped, and the user pans to the rest. */
export const FIT_FLOOR = 0.85;
/** The gap at the left edge of a graph that is wider than the pane after the floor. */
export const FIT_LEFT_PX = 24;

/**
 * The viewport of a fit that honours the floor (ADR 0103): null when the plain fit zoom, min(1, width fit, height
 * fit), is at least `FIT_FLOOR` (React Flow's own fit is then right); else zoom `FIT_FLOOR`, with a graph that is
 * too wide anchored at the left gutter and one that is too tall anchored under the overlay, otherwise centred.
 */
export function flooredViewport(
  bounds: Rect,
  pane: { width: number; height: number },
): Viewport | null {
  const bandHeight = pane.height - OVERLAY_TOP_PX - TOOLBAR_BOTTOM_PX;
  const fitWidth = (pane.width * 0.8) / Math.max(bounds.width, 1);
  const fitHeight = bandHeight / Math.max(bounds.height, 1);
  if (Math.min(1, fitWidth, fitHeight) >= FIT_FLOOR) return null;
  const width = bounds.width * FIT_FLOOR;
  const height = bounds.height * FIT_FLOOR;
  const x =
    width > pane.width - 2 * FIT_LEFT_PX
      ? FIT_LEFT_PX - bounds.x * FIT_FLOOR
      : (pane.width - width) / 2 - bounds.x * FIT_FLOOR;
  const y =
    height > bandHeight
      ? OVERLAY_TOP_PX - bounds.y * FIT_FLOOR
      : OVERLAY_TOP_PX + (bandHeight - height) / 2 - bounds.y * FIT_FLOOR;
  return { x, y, zoom: FIT_FLOOR };
}

/**
 * The viewport of a fit while the workflow is empty (F-714, UX-21): zoom 1 with the graph's top-left at the left gutter
 * and under the overlay, so its params node stays clear of the empty state centred in the pane.
 */
export function emptyViewport(bounds: Rect): Viewport {
  return {
    x: FIT_LEFT_PX - bounds.x,
    y: OVERLAY_TOP_PX - bounds.y,
    zoom: 1,
  };
}

/** What the page keys ask of a mounted canvas (F-701, UX-70): the Fit view and Auto-layout buttons, by key. */
interface CanvasCommands {
  fit(): void;
  layoutAll(): void;
}

const commands = new Map<string, CanvasCommands>();

/** Registers the commands of a mounted canvas; returns the function that removes them (and leaves a later set for the tab alone). */
export function registerCanvasCommands(
  tab: string,
  registered: CanvasCommands,
): () => void {
  commands.set(tab, registered);
  return () => {
    if (commands.get(tab) === registered) commands.delete(tab);
  };
}

export function canvasCommands(tab: string): CanvasCommands | null {
  return commands.get(tab) ?? null;
}
