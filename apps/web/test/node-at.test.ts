import { describe, expect, it } from "vitest";
import { nodeAt } from "../src/canvas/node-at";

const node = (
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
  zIndex?: number,
) => ({ id, position: { x, y }, measured: { width, height }, zIndex });

describe("F-320 nodeAt", () => {
  it("F-320: the node whose bounds contain the point, topmost first", () => {
    const nodes = [
      node("a", 0, 0, 100, 50),
      node("b", 80, 20, 100, 50),
      node("c", 200, 0, 40, 40),
    ];
    expect(nodeAt({ x: 10, y: 10 }, nodes)?.id).toBe("a");
    expect(nodeAt({ x: 90, y: 30 }, nodes)?.id).toBe("b");
    expect(nodeAt({ x: 220, y: 20 }, nodes)?.id).toBe("c");
    expect(nodeAt({ x: 150, y: 200 }, nodes)).toBeNull();
    // a higher zIndex wins over a later node
    const lifted = [node("a", 0, 0, 100, 50, 1000), node("b", 0, 0, 100, 50)];
    expect(nodeAt({ x: 10, y: 10 }, lifted)?.id).toBe("a");
  });

  it("F-320: a node not measured yet holds no point", () => {
    expect(
      nodeAt({ x: 0, y: 0 }, [{ id: "a", position: { x: 0, y: 0 } }]),
    ).toBeNull();
  });
});
