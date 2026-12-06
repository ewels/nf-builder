import type {
  GraphNode,
  GraphNodeKind,
  Projection,
} from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { isEmptyWorkflow } from "../../src/canvas/empty";

const projection = (kinds: readonly GraphNodeKind[]): Projection =>
  ({
    nodes: kinds.map(
      (kind, i) => ({ id: `n${i}`, kind }) as unknown as GraphNode,
    ),
    edges: [],
    statements: [],
  }) as unknown as Projection;

describe("isEmptyWorkflow", () => {
  it("F-714 step 4 UX-21: isEmptyWorkflow is true for the blank template's entry workflow (params only) and false once a call, chain, factory or code node is present", () => {
    expect(isEmptyWorkflow(projection([]))).toBe(true);
    expect(isEmptyWorkflow(projection(["params"]))).toBe(true);
    expect(
      isEmptyWorkflow(projection(["params", "take", "emit", "output"])),
    ).toBe(true);
    for (const kind of ["call", "chain", "factory", "code"] as const) {
      expect(isEmptyWorkflow(projection(["params", kind]))).toBe(false);
    }
  });
});
