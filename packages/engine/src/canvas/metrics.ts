// Sizes of canvas nodes in pixels. The web components set the same numbers through `style`, so layout and CSS can't drift.

import type { CanvasNodeView } from "./types";

/** The strip's 32 px of content and its bottom border, as the design's `.node-head`. */
const STRIP_HEIGHT = 33;
const PORTS_PADDING = 6;

export const CANVAS_METRICS = {
  cardWidth: 220,
  /** The card's own 1 px border, top and bottom: the ports sit inside it, so the height adds both. */
  cardBorder: 2,
  /** The strip with the glyph, kind word, name, note and badge. */
  stripHeight: STRIP_HEIGHT,
  /** Space above the first port row and below the last, when a card has ports. */
  portsPadding: PORTS_PADDING,
  /** The strip plus the padding above the first port row. */
  headerHeight: STRIP_HEIGHT + PORTS_PADDING,
  /** One port row with its label. */
  rowHeight: 22,
  /** One port row without labels (a bare handle). */
  compactRowHeight: 10,
  pillHeight: 32,
  pillMinWidth: 96,
  pillMaxWidth: 240,
  pillCharWidth: 8,
  pillPadding: 48,
  /** A chain pill's disclosure button and its gap (F-308). */
  pillToggleWidth: 24,
  /** The uppercase "TAKE" or "EMIT" prefix and its gap. */
  pillPrefixWidth: 40,
  /** One character of a pill's kind word, and the gap after it; a longer word than "take" widens the prefix. */
  kindCharWidth: 7,
  kindGap: 6,
  columnGap: 64,
  rowGap: 24,
} as const;

/**
 * The y of a node's i-th port, from its top: a card's ports sit in rows under the header, a pill's at its middle. `row`
 * is the port's own row where it isn't `i` (an expanded chain, F-308).
 */
export const portY = (
  node: Pick<CanvasNodeView, "shape" | "height" | "rowHeight">,
  i: number,
  row: number = i,
): number =>
  node.shape === "pill"
    ? node.height / 2
    : CANVAS_METRICS.headerHeight + row * node.rowHeight + node.rowHeight / 2;
