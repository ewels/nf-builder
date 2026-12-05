// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import {
  activeViewport,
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
function Probe(props: {
  useRefit: typeof import("../src/canvas/use-refit-on-resize").useRefitOnResize;
  options: import("@xyflow/react").FitViewOptions;
}): null {
  props.useRefit({ current: hostEl }, props.options, { current: false });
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
    expect((FIT_OPTIONS.padding as { x: string }).x).toBe("10%");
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
    act(() =>
      createRoot(document.createElement("div")).render(
        createElement(Probe, {
          useRefit: useRefitOnResize,
          options: FIT_OPTIONS,
        }),
      ),
    );
    notify(); // the first report is the initial layout
    notify();
    expect(fitView).toHaveBeenCalledWith(FIT_OPTIONS);
    vi.unstubAllGlobals();
  });
});
