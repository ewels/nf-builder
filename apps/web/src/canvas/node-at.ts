// The node under a point, for the drop-to-add offer (F-320, UX-25). Pure, so it is tested without React Flow.
interface Placed {
  readonly id: string;
  readonly position: { readonly x: number; readonly y: number };
  readonly width?: number;
  readonly height?: number;
  readonly measured?: { readonly width?: number; readonly height?: number };
  readonly zIndex?: number;
}

/**
 * The node whose bounds contain `point` (flow coordinates), the topmost first: a higher `zIndex` wins, then the later
 * node, as React Flow draws them. A node that isn't measured yet holds no point.
 */
export function nodeAt<N extends Placed>(
  point: { readonly x: number; readonly y: number },
  nodes: readonly N[],
): N | null {
  let found: N | null = null;
  let foundZ = Number.NEGATIVE_INFINITY;
  for (const node of nodes) {
    const width = node.measured?.width ?? node.width ?? 0;
    const height = node.measured?.height ?? node.height ?? 0;
    if (width <= 0 || height <= 0) continue;
    const inside =
      point.x >= node.position.x &&
      point.x <= node.position.x + width &&
      point.y >= node.position.y &&
      point.y <= node.position.y + height;
    const z = node.zIndex ?? 0;
    if (inside && z >= foundZ) {
      found = node;
      foundZ = z;
    }
  }
  return found;
}
