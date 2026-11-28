import { describe, expect, it } from "vitest";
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
