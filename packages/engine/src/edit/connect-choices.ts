// What the keyboard route to Connect offers for one output port (UX-25, UX-51, QA-11, F-701): every input port the
// engine says Connect can reach, then the call nodes that can grow a matching input or take. Pure: it only orders and
// labels what `connectionTargets` and `portDropPlan` returned.
import type { PortRef } from "@nf-builder/lang-core";
import type { CanvasView } from "../canvas/types";
import type { EngineRefusal, PortDropResult } from "../service/types";
import type { ConnectionStatus, ConnectionTarget } from "./connection-targets";

export type ConnectChoice =
  | {
      readonly kind: "port";
      readonly node: string;
      readonly port: string;
      readonly label: string;
      readonly status: ConnectionStatus;
      readonly reason: string | null;
    }
  | {
      readonly kind: "add";
      readonly node: string;
      readonly label: string;
      readonly plan: PortDropResult;
    };

const rank: Record<ConnectionStatus, number> = {
  ok: 0,
  mismatch: 1,
  refused: 3,
};

/** The choices in the order ok, mismatch, add, refused; ties keep the engine's (graph) order. */
export function connectChoices(
  view: CanvasView,
  from: PortRef,
  targets: readonly ConnectionTarget[],
  drops: ReadonlyMap<string, PortDropResult | EngineRefusal>,
): ConnectChoice[] {
  const nodeOf = (id: string) => view.nodes.find((n) => n.id === id);
  const ranked: { rank: number; choice: ConnectChoice }[] = [];
  for (const t of targets) {
    const n = nodeOf(t.node);
    const portLabel = n?.inputs.find((p) => p.id === t.port)?.label ?? t.port;
    ranked.push({
      rank: rank[t.status],
      choice: {
        kind: "port",
        node: t.node,
        port: t.port,
        label: `${n?.title ?? t.node} · ${portLabel}`,
        status: t.status,
        reason: t.message,
      },
    });
  }
  for (const [id, drop] of drops) {
    if ("ok" in drop) continue;
    ranked.push({
      rank: 2,
      choice: {
        kind: "add",
        node: id,
        label: `New ${drop.offer} on ${nodeOf(id)?.title ?? id}`,
        plan: drop,
      },
    });
  }
  return ranked
    .map((r, i) => ({ ...r, i }))
    .sort((a, b) => a.rank - b.rank || a.i - b.i)
    .map((r) => r.choice);
}
