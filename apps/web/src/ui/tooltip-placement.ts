// Where a tooltip goes so that it stays inside the window (F-319, UX-21, QA-10). Pure: the component measures.

export type TooltipSide = "top" | "right" | "bottom";

/** The `--space-1` the CSS leaves between the anchor and the tooltip. */
const GAP = 4;
/** The least distance to the window's edge. */
const EDGE = 4;

/**
 * The side to use, and the px to move a centred top or bottom tooltip right (positive) or left (negative). A right-hand
 * tooltip is placed by its CSS (rail.css).
 */
export function placeTooltip(
  side: TooltipSide,
  anchor: { top: number; bottom: number; left: number; width: number },
  tip: { width: number; height: number },
  view: { width: number; height: number },
): { side: TooltipSide; shift: number } {
  if (side === "right") return { side, shift: 0 };
  const room = {
    top: anchor.top - GAP - EDGE,
    bottom: view.height - anchor.bottom - GAP - EDGE,
  };
  const other = side === "top" ? "bottom" : "top";
  const flip = tip.height > room[side] && tip.height <= room[other];
  const left = anchor.left + anchor.width / 2 - tip.width / 2;
  // the left edge wins, so a tooltip wider than the window can be read from its start
  const placed = Math.max(EDGE, Math.min(left, view.width - EDGE - tip.width));
  return { side: flip ? other : side, shift: placed - left };
}
