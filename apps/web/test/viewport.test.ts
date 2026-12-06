// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import {
  activeViewport,
  emptyViewport,
  FIT_LEFT_PX,
  OVERLAY_TOP_PX,
  registerViewport,
  sameStructure,
} from "../src/canvas/viewport";

const viewport = (tab: string) => ({
  tab,
  centre: () => ({ x: 1, y: 2 }),
});

describe("F-301 viewport bridge", () => {
  it("F-301 UX-15: activeViewport returns the registered viewport for its tab only, and nothing after unregistering", () => {
    const v = viewport("main.nf#");
    const unregister = registerViewport(v);
    expect(activeViewport("main.nf#")).toBe(v);
    expect(activeViewport("other.nf#")).toBeNull();
    unregister();
    expect(activeViewport("main.nf#")).toBeNull();
  });

  it("F-301: a viewport registered later for the same tab replaces the earlier, and the earlier one's unregister leaves it", () => {
    const first = viewport("t");
    const second = viewport("t");
    const undoFirst = registerViewport(first);
    const undoSecond = registerViewport(second);
    undoFirst();
    expect(activeViewport("t")).toBe(second);
    undoSecond();
    expect(activeViewport("t")).toBeNull();
  });
});

describe("F-319 UX-27 viewport refit guard", () => {
  const node = (id: string, extra: object = {}) => ({ id, ...extra });
  const edge = (id: string) => ({ id });
  const projection = (nodes: readonly object[], edges: readonly object[]) =>
    ({ nodes, edges }) as never;

  it("F-319 UX-27: a new projection with the same nodes and edges is the same structure, whatever else changed (a node moved)", () => {
    const before = projection(
      [node("a", { title: "A" }), node("b")],
      [edge("a>b")],
    );
    const after = projection(
      [node("a", { title: "A", range: [1, 2] }), node("b")],
      [edge("a>b")],
    );
    expect(sameStructure(before, after)).toBe(true);
    expect(sameStructure(before, before)).toBe(true);
  });

  it("F-319 UX-27: an added or removed node or edge is a structural change", () => {
    const base = projection([node("a"), node("b")], [edge("a>b")]);
    expect(sameStructure(base, projection([node("a")], [edge("a>b")]))).toBe(
      false,
    );
    expect(
      sameStructure(
        base,
        projection([node("a"), node("b"), node("c")], [edge("a>b")]),
      ),
    ).toBe(false);
    expect(sameStructure(base, projection([node("a"), node("b")], []))).toBe(
      false,
    );
    expect(
      sameStructure(base, projection([node("a"), node("c")], [edge("a>b")])),
    ).toBe(false);
  });
});

const hostEl = document.createElement("div");
// stable, as the canvas's refs are: a new object each render would make the hook watch the host again
const hostRef = { current: hostEl };
const userSetRef = { current: false };
function Probe(props: {
  useRefit: typeof import("../src/canvas/use-refit-on-resize").useRefitOnResize;
  options: import("@xyflow/react").FitViewOptions;
  mode: string;
  fit: () => void;
}): null {
  props.useRefit(hostRef, props.options, userSetRef, props.mode, props.fit);
  return null;
}

describe("F-709 fit options", () => {
  it("F-709 UX-26: Fit view pads for the floating breadcrumb and toolbar, and the refit on resize uses the same options", async () => {
    const { FIT_OPTIONS, OVERLAY_TOP_PX, TOOLBAR_BOTTOM_PX } = await import(
      "../src/canvas/viewport"
    );
    const px = (v: unknown): number => Number.parseFloat(String(v));
    expect(FIT_OPTIONS.maxZoom).toBe(1);
    const padding = FIT_OPTIONS.padding as { top: string; bottom: string };
    expect((FIT_OPTIONS.padding as { x: string }).x).toBe("4%");
    expect(px(padding.top)).toBeGreaterThanOrEqual(OVERLAY_TOP_PX);
    expect(px(padding.bottom)).toBeGreaterThanOrEqual(TOOLBAR_BOTTOM_PX);

    const fitView = vi.fn();
    vi.doMock("@xyflow/react", () => ({ useReactFlow: () => ({ fitView }) }));
    vi.resetModules();
    const { useRefitOnResize } = await import(
      "../src/canvas/use-refit-on-resize"
    );
    let notify: () => void = () => undefined;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(cb: () => void) {
          notify = cb;
        }
        observe(): void {}
        disconnect(): void {}
      },
    );
    vi.stubGlobal("requestAnimationFrame", (cb: () => void) => {
      cb();
      return 1;
    });
    vi.stubGlobal("cancelAnimationFrame", () => undefined);
    const { createElement, act } = await import("react");
    const { createRoot } = await import("react-dom/client");
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    const fit = vi.fn();
    const root = createRoot(document.createElement("div"));
    const show = (mode: string) =>
      act(() =>
        root.render(
          createElement(Probe, {
            useRefit: useRefitOnResize,
            options: FIT_OPTIONS,
            mode,
            fit,
          }),
        ),
      );
    show("graph");
    notify(); // the first report is the initial layout
    expect(fit).not.toHaveBeenCalled();
    // F-713 ADR-0103: a resize that is not a view-mode switch (a banner, the problems panel) fits with the floor
    notify();
    expect(fit).toHaveBeenCalledTimes(1);
    expect(fitView).not.toHaveBeenCalled();
    // a resize after a switch to Split fits plainly, once
    show("split");
    notify();
    expect(fitView).toHaveBeenCalledWith(FIT_OPTIONS);
    expect(fit).toHaveBeenCalledTimes(1);
    notify();
    expect(fit).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });
});

describe("F-713 fit floor", () => {
  it("F-713 ADR-0103: flooredViewport returns null at ≥ the floor; left-anchors 1328×136 in 888×700 at the floor; centres a narrow graph; top-anchors a tall one", async () => {
    const {
      flooredViewport,
      FIT_FLOOR,
      FIT_LEFT_PX,
      OVERLAY_TOP_PX,
      TOOLBAR_BOTTOM_PX,
    } = await import("../src/canvas/viewport");
    expect(FIT_FLOOR).toBe(0.65);
    const pane = { width: 888, height: 700 };
    const band = pane.height - OVERLAY_TOP_PX - TOOLBAR_BOTTOM_PX;
    // fits at 1 and at the floor or more: React Flow's own fit is right
    expect(
      flooredViewport({ x: 0, y: 0, width: 400, height: 200 }, pane),
    ).toBeNull();
    expect(
      flooredViewport({ x: 0, y: 0, width: 800, height: 300 }, pane),
    ).toBeNull();
    // too wide: zoom at the floor, anchored at the left gutter, centred in the band
    const wide = flooredViewport(
      { x: 10, y: 20, width: 1328, height: 136 },
      pane,
    );
    expect(wide?.zoom).toBe(FIT_FLOOR);
    expect(wide?.x).toBeCloseTo(FIT_LEFT_PX - 10 * FIT_FLOOR);
    expect(wide?.y).toBeCloseTo(
      OVERLAY_TOP_PX + (band - 136 * FIT_FLOOR) / 2 - 20 * FIT_FLOOR,
    );
    // narrow but tall enough to need the floor: centred across
    const narrow = flooredViewport(
      { x: 0, y: 0, width: 200, height: 1000 },
      pane,
    );
    expect(narrow?.zoom).toBe(FIT_FLOOR);
    expect(narrow?.x).toBeCloseTo((888 - 200 * FIT_FLOOR) / 2);
    // taller than the band after the floor: top-anchored under the overlay
    expect(narrow?.y).toBeCloseTo(OVERLAY_TOP_PX);
  });
});

describe("F-714 empty workflow viewport", () => {
  it("F-714 step 4: emptyViewport puts the graph's top-left at the left gutter and under the overlay at zoom 1", () => {
    const bounds = { x: 120, y: -40, width: 200, height: 80 };
    expect(emptyViewport(bounds)).toEqual({
      x: FIT_LEFT_PX - 120,
      y: OVERLAY_TOP_PX + 40,
      zoom: 1,
    });
    expect(emptyViewport({ x: 0, y: 0, width: 1, height: 1 })).toEqual({
      x: FIT_LEFT_PX,
      y: OVERLAY_TOP_PX,
      zoom: 1,
    });
  });
});
