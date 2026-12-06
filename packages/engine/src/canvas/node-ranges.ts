import type { Projection } from "@nf-builder/lang-core";
import { spansWorkflow } from "../details/node-range";

/** Source ranges of the selected nodes in `path`, for the Split view's line highlight (UX-27). Skips nodes spanning the workflow. */
export function nodeSourceRanges(
  projection: Projection,
  path: string,
  ids: readonly string[],
): readonly { start: number; end: number }[] {
  if (projection.workflow.path !== path) return [];
  const wanted = new Set(ids);
  const out: { start: number; end: number }[] = [];
  for (const node of projection.nodes) {
    if (!wanted.has(node.id) || spansWorkflow(projection, node)) continue;
    out.push({ start: node.range.start, end: node.range.end });
  }
  return out;
}
