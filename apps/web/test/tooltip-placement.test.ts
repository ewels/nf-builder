import { describe, expect, it } from "vitest";
import { placeTooltip } from "../src/ui/tooltip-placement";

const view = { width: 1440, height: 900 };
const anchor = (top: number, left: number) => ({
  top,
  bottom: top + 32,
  left,
  width: 32,
});
const tip = { width: 238, height: 28 };

describe("F-319 UX-21 QA-10: tooltip placement", () => {
  it("F-319 UX-21 QA-10: the header's Undo has no room above, so it flips below", () => {
    expect(placeTooltip("top", anchor(5.5, 700), tip, view)).toEqual({
      side: "bottom",
      shift: 0,
    });
  });

  it("F-319 UX-21 QA-10: top is kept when there is room", () => {
    expect(placeTooltip("top", anchor(400, 700), tip, view).side).toBe("top");
  });

  it("F-319 UX-21 QA-10: bottom flips to top at the window's foot", () => {
    expect(placeTooltip("bottom", anchor(866, 700), tip, view).side).toBe(
      "top",
    );
  });

  it("F-319 UX-21 QA-10: the asked side is kept when neither side fits", () => {
    const short = { width: 1440, height: 40 };
    expect(placeTooltip("top", anchor(4, 700), tip, short).side).toBe("top");
    expect(placeTooltip("bottom", anchor(4, 700), tip, short).side).toBe(
      "bottom",
    );
  });

  it("F-319 UX-21 QA-10: at the right edge, as for the Theme button, it shifts left to end 4 px in", () => {
    const button = anchor(5.5, 1400);
    const { shift } = placeTooltip(
      "bottom",
      button,
      { width: 52, height: 28 },
      view,
    );
    expect(shift).toBeLessThan(0);
    expect(button.left + button.width / 2 + 52 / 2 + shift).toBe(
      view.width - 4,
    );
  });

  it("F-319 UX-21 QA-10: at the left edge it shifts right to start 4 px in", () => {
    const { shift } = placeTooltip("top", anchor(400, 0), tip, view);
    expect(16 - tip.width / 2 + shift).toBe(4);
  });

  it("F-319 UX-21 QA-10: wider than the window, its left edge goes 4 px in", () => {
    const wide = { width: 500, height: 28 };
    const { shift } = placeTooltip("top", anchor(400, 100), wide, {
      width: 300,
      height: 900,
    });
    expect(116 - wide.width / 2 + shift).toBe(4);
  });

  it("F-319 UX-21 QA-10: a right-hand tooltip is left to its own CSS", () => {
    expect(placeTooltip("right", anchor(0, 1430), tip, view)).toEqual({
      side: "right",
      shift: 0,
    });
  });
});
