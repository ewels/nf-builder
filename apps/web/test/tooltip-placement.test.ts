import { describe, expect, it } from "vitest";
import { placeTooltip } from "../src/ui/tooltip-placement";

const TIP = { width: 238, height: 28 };
const WINDOW = { width: 1440, height: 900 };

describe("F-319 UX-21 QA-10: tooltip placement", () => {
  // the anchor is a 32 px button at [left, top]
  it.each([
    [
      "top flips below the header's Undo",
      "top",
      [700, 5.5],
      TIP,
      WINDOW,
      "bottom",
      0,
    ],
    ["top stays where it fits", "top", [700, 400], TIP, WINDOW, "top", 0],
    [
      "bottom stays at the window's foot",
      "bottom",
      [700, 866],
      TIP,
      WINDOW,
      "bottom",
      0,
    ],
    [
      "the asked side stays when neither fits",
      "top",
      [700, 4],
      TIP,
      { width: 1440, height: 40 },
      "top",
      0,
    ],
    [
      "the right edge, as for Theme",
      "bottom",
      [1400, 5.5],
      { width: 52, height: 28 },
      WINDOW,
      "bottom",
      -6,
    ],
    ["the left edge", "top", [0, 400], TIP, WINDOW, "top", 107],
    [
      "wider than the window: its start shows",
      "top",
      [100, 400],
      { width: 500, height: 28 },
      { width: 300, height: 900 },
      "top",
      138,
    ],
    [
      "a right-hand one is left to its CSS",
      "right",
      [1430, 0],
      TIP,
      WINDOW,
      "right",
      0,
    ],
  ] as const)("%s", (_, asked, [left, top], tip, view, side, shift) => {
    const anchor = { top, bottom: top + 32, left, width: 32 };
    expect(placeTooltip(asked, anchor, tip, view)).toEqual({ side, shift });
  });
});
