import { describe, expect, it } from "vitest";
import { edgeAtPoint } from "../src/canvas/edge-hit";

/** An element that is, or sits inside, the part with `selector`; `id` is its `data-id`. */
const inside = (selector: string, id: string | null = null) => ({
  closest: (s: string) => (s === selector ? { getAttribute: () => id } : null),
});
const pane = { closest: () => null };
const root = (...stack: { closest: (s: string) => unknown }[]) => ({
  elementsFromPoint: () => stack as never,
});

describe("F-308 edgeAtPoint", () => {
  it("F-308: the edge under the point is found from data-id; nodes and the pane give null", () => {
    const edge = inside(".react-flow__edge", "a[out] -> b[in]");
    expect(edgeAtPoint(root(edge, pane), 10, 10)).toBe("a[out] -> b[in]");
    // the pane, or nothing at all
    expect(edgeAtPoint(root(pane), 10, 10)).toBeNull();
    expect(edgeAtPoint(root(), 10, 10)).toBeNull();
    // a node above the edge takes the point
    expect(
      edgeAtPoint(root(inside(".react-flow__node", "n"), edge), 10, 10),
    ).toBeNull();
    // an edge above a node (the node is below it in the stack) is the edge
    expect(
      edgeAtPoint(root(edge, inside(".react-flow__node", "n")), 10, 10),
    ).toBe("a[out] -> b[in]");
  });

  it("F-308: it asks the browser about the point it was given", () => {
    const seen: number[][] = [];
    edgeAtPoint(
      {
        elementsFromPoint: (x, y) => {
          seen.push([x, y]);
          return [];
        },
      },
      3,
      4,
    );
    expect(seen).toEqual([[3, 4]]);
  });
});
