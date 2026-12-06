import type { Projection } from "@nf-builder/lang-core";

/** A workflow with no call, chain, factory or code node: only params, take, emit and output are left (UX-21). */
export function isEmptyWorkflow(projection: Projection): boolean {
  return !projection.nodes.some(
    (node) =>
      node.kind === "call" ||
      node.kind === "chain" ||
      node.kind === "factory" ||
      node.kind === "code",
  );
}
