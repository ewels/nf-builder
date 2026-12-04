// The metro graph of the entry workflow (F-607, FI-50): stations are the entry workflow's process, workflow, agent and
// unresolved calls; everything else (chains, factories, code, params, take, emit, output nodes) collapses into
// station-to-station edges. A call to a modelled named subworkflow expands one level into a section of its own calls.
// Pure and deterministic; it never throws.
import type {
  CallNode,
  GraphNode,
  Projection,
  TakeNode,
} from "@nf-builder/lang-core";

export interface MetroStation {
  /** Unique, matches `[a-zA-Z_][a-zA-Z0-9_]*`. */
  readonly id: string;
  readonly label: string;
  /** The id of the section the station sits in; null for the implicit section. */
  readonly section: string | null;
  /** Position in statement order, from 0. */
  readonly order: number;
}
export interface MetroSection {
  readonly id: string;
  readonly label: string;
}
export interface MetroEdge {
  readonly from: string;
  readonly to: string;
}
export interface MetroGraph {
  readonly title: string | null;
  readonly stations: readonly MetroStation[];
  readonly sections: readonly MetroSection[];
  readonly edges: readonly MetroEdge[];
}

export type ProjectRef = (ref: {
  path: string;
  workflow: string;
}) => Projection | null;

const idBase = (name: string): string => {
  const cleaned = name.replace(/[^A-Za-z0-9_]/g, "_").toLowerCase();
  return /^[a-z_]/.test(cleaned) ? cleaned : `n_${cleaned}`;
};
const labelOf = (name: string): string =>
  name
    .replace(/[\r\n]+/g, " ")
    .replace(/[[\]"]/g, "")
    .trim() || "?";

/** The ids of an `id`, then `id_2`, `id_3`, … */
function allocator(): (name: string) => string {
  const used = new Set<string>();
  return (name) => {
    const base = idBase(name);
    let id = base;
    for (let n = 2; used.has(id); n++) id = `${base}_${n}`;
    used.add(id);
    return id;
  };
}

const isCall = (n: GraphNode): n is CallNode => n.kind === "call";

export function metroGraph(
  entry: Projection,
  project: ProjectRef,
  title: string | null,
): MetroGraph {
  const alloc = allocator();
  const stations: MetroStation[] = [];
  const sections: MetroSection[] = [];
  /** Vertex key to its station index, for the vertices that are stations. */
  const stationOf = new Map<string, number>();
  const successors = new Map<string, string[]>();
  const link = (from: string, to: string): void => {
    const list = successors.get(from);
    if (list) list.push(to);
    else successors.set(from, [to]);
  };
  /** An expanded call's subworkflow nodes, by the call's id. */
  const expanded = new Map<
    string,
    { takes: readonly TakeNode[]; emits: readonly GraphNode[] }
  >();
  const key = (call: string, node: string): string => `${call}>${node}`;

  const addStation = (
    vertex: string,
    node: CallNode,
    section: string | null,
  ): void => {
    stationOf.set(vertex, stations.length);
    stations.push({
      id: alloc(node.callee.name),
      label: labelOf(node.callee.name),
      section,
      order: stations.length,
    });
  };

  for (const node of entry.nodes) {
    if (!isCall(node)) continue;
    const { callee } = node;
    const sub =
      callee.kind === "workflow" &&
      callee.status === "modelled" &&
      callee.path !== null
        ? project({
            path: callee.path,
            workflow: callee.declared ?? callee.name,
          })
        : null;
    const calls = sub?.nodes.filter(isCall) ?? [];
    if (sub === null || calls.length === 0) {
      addStation(node.id, node, null);
      continue;
    }
    const section = alloc(callee.name);
    sections.push({ id: section, label: labelOf(callee.name) });
    for (const inner of calls)
      addStation(key(node.id, inner.id), inner, section);
    expanded.set(node.id, {
      takes: sub.nodes.filter((n): n is TakeNode => n.kind === "take"),
      emits: sub.nodes.filter((n) => n.kind === "emit"),
    });
    for (const e of sub.edges)
      link(key(node.id, e.from.node), key(node.id, e.to.node));
  }

  /** The vertices an edge into `port` of `node` reaches. */
  const into = (node: string, port: string): string[] => {
    const call = expanded.get(node);
    if (!call) return [node];
    const named = call.takes.filter((t) => t.name === port);
    const index = /^\$(\d+)$/.exec(port);
    const take =
      named.length > 0
        ? named
        : index
          ? [call.takes[Number(index[1]) - 1]]
          : [];
    return take.flatMap((t) => (t ? [key(node, t.id)] : []));
  };
  /** The vertices an edge out of `port` of `node` starts from. */
  const out = (node: string, port: string): string[] => {
    const call = expanded.get(node);
    if (!call) return [node];
    const named = call.emits.filter(
      (e) => e.kind === "emit" && e.name === port,
    );
    return (named.length > 0 ? named : call.emits).map((e) => key(node, e.id));
  };
  for (const e of entry.edges)
    for (const from of out(e.from.node, e.from.port))
      for (const to of into(e.to.node, e.to.port)) link(from, to);

  // collapse the vertices that aren't stations
  const reach = new Map<number, Set<number>>();
  for (const [vertex, from] of stationOf) {
    const found = new Set<number>();
    const seen = new Set<string>([vertex]);
    const stack = [...(successors.get(vertex) ?? [])].reverse();
    while (stack.length > 0) {
      const next = stack.pop() as string;
      if (seen.has(next)) continue;
      seen.add(next);
      const station = stationOf.get(next);
      if (station !== undefined) {
        if (station !== from) found.add(station);
        continue;
      }
      stack.push(...[...(successors.get(next) ?? [])].reverse());
    }
    reach.set(from, found);
  }

  // break cycles: an edge back to a station still being visited is dropped
  const kept: [number, number][] = [];
  const state = new Array<0 | 1 | 2>(stations.length).fill(0);
  const visit = (from: number): void => {
    state[from] = 1;
    for (const to of [...(reach.get(from) ?? [])].sort((a, b) => a - b)) {
      if (state[to] === 1) continue;
      kept.push([from, to]);
      if (state[to] === 0) visit(to);
    }
    state[from] = 2;
  };
  for (let i = 0; i < stations.length; i++) if (state[i] === 0) visit(i);
  kept.sort((a, b) => a[0] - b[0] || a[1] - b[1]);

  return {
    title,
    stations,
    sections,
    edges: kept.map(([from, to]) => ({
      from: (stations[from] as MetroStation).id,
      to: (stations[to] as MetroStation).id,
    })),
  };
}
