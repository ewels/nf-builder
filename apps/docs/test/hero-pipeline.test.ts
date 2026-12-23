import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  clampToStage,
  EDGES,
  inputPort,
  NODE_HEIGHT,
  NODES,
  outputPort,
  STAGE,
  wirePath,
} from "../src/hero-pipeline.ts";

const home = readFileSync(
  new URL("../src/content/docs/index.mdx", import.meta.url),
  "utf8",
);
const node = (id: string) => {
  const found = NODES.find((n) => n.id === id);
  if (!found) throw new Error(`no node ${id}`);
  return found;
};
const numbers = (d: string) => d.match(/-?\d+(\.\d+)?/g)?.map(Number) ?? [];

describe("ADR-0129: home page headline pipeline", () => {
  it("spells the page title along its edges", () => {
    const [first] = EDGES;
    const ids = [first.from, ...EDGES.map((edge) => edge.to)];
    EDGES.slice(1).forEach((edge, i) => {
      expect(edge.from).toBe(EDGES[i]?.to);
    });
    expect(ids.map((id) => node(id).word).join(" ")).toBe(
      /^title: (.*)$/m.exec(home)?.[1],
    );
  });

  it("starts every box inside the stage, none overlapping", () => {
    for (const [i, a] of NODES.entries()) {
      expect(clampToStage(a.width, a.x, a.y)).toEqual({ x: a.x, y: a.y });
      for (const b of NODES.slice(i + 1)) {
        const apart =
          a.x + a.width <= b.x ||
          b.x + b.width <= a.x ||
          a.y + NODE_HEIGHT <= b.y ||
          b.y + NODE_HEIGHT <= a.y;
        expect(apart, `${a.id} and ${b.id}`).toBe(true);
      }
    }
  });

  it("keeps a box 12 units inside every edge", () => {
    expect(clampToStage(100, -50, 50)).toEqual({ x: 12, y: 50 });
    expect(clampToStage(100, 50, -50)).toEqual({ x: 50, y: 12 });
    expect(clampToStage(100, 999, 50)).toEqual({
      x: STAGE.width - 112,
      y: 50,
    });
    expect(clampToStage(100, 50, 999)).toEqual({
      x: 50,
      y: STAGE.height - NODE_HEIGHT - 12,
    });
  });

  it("joins the source port to the target port, forwards and backwards", () => {
    expect(outputPort(node("build"))).toEqual({ x: 160, y: 116 });
    expect(inputPort(node("nextflow"))).toEqual({ x: 224, y: 116 });
    for (const [from, to] of [
      [
        { x: 160, y: 116 },
        { x: 224, y: 180 },
      ],
      [
        { x: 436, y: 116 },
        { x: 72, y: 284 },
      ],
    ] as const) {
      const d = wirePath(from, to);
      expect(d.startsWith(`M ${from.x} ${from.y} C `)).toBe(true);
      expect(numbers(d).slice(-2)).toEqual([to.x, to.y]);
    }
  });

  it("loops a backward wire through the gap between the rows", () => {
    const upper = node("nextflow");
    const lower = node("pipelines");
    const d = wirePath(outputPort(upper), inputPort(lower));
    const run = /(-?[\d.]+) (-?[\d.]+) L (-?[\d.]+) (-?[\d.]+)/.exec(d);
    const [, , y1, , y2] = (run ?? []).map(Number);
    expect(y1).toBe(y2);
    expect(y1).toBeGreaterThan(upper.y + NODE_HEIGHT);
    expect(y1).toBeLessThan(lower.y);
  });
});
