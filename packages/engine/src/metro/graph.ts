// The metro graph of the entry workflow (F-607, F-727, FI-50): stations are process, workflow, agent and unresolved
// calls; everything else (chains, factories, code, params, take, emit, output nodes) collapses into station-to-station
// edges. A call to a modelled named subworkflow becomes a section of its own calls, and a workflow that only wraps
// others is looked through (ADR 0142). Pure and deterministic; it never throws.
import type { Projection, TakeNode } from "@nf-builder/lang-core";
import {
  type CallTree,
  callTrees,
  type ProjectRef,
  targetOf,
  targetsOf,
} from "./calls";

export interface MetroStation {
  /** Unique, matches `[a-zA-Z_][a-zA-Z0-9_]*`. */
  readonly id: string;
  readonly label: string;
  /** The id of the section the station sits in; null for the implicit section. */
  readonly section: string | null;
  /** Position in statement order, from 0. */
  readonly order: number;
  /** The qualified name of the call, as Nextflow names it at run time. */
  readonly process: string;
  /** The call is a workflow, and the station stands for every process it runs. */
  readonly whole: boolean;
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

/**
 * Whether a workflow only wraps others, as nf-core's `NFCORE_RNASEQ` and `RNASEQ` do, so that its calls are drawn in
 * its place. It calls workflows, and either it is all that runs processes beside it, or it runs more than half of them
 * and its own subworkflows run more than half of its.
 */
export function unwraps(
  tree: CallTree,
  siblings: readonly CallTree[],
): boolean {
  const all = siblings.reduce((n, t) => n + t.processes, 0);
  const inner = tree.calls.reduce(
    (n, c) => n + (c.body === null ? 0 : c.processes),
    0,
  );
  return (
    tree.body !== null &&
    inner > 0 &&
    (tree.processes === all ||
      (tree.processes * 2 > all && inner * 2 > tree.processes))
  );
}

/** The sections on a loop between sections, where the stations outside every section count as one. */
function loopedSections(
  stations: readonly MetroStation[],
  edges: readonly (readonly [number, number])[],
): ReadonlySet<string> {
  const next = new Map<string | null, Set<string | null>>();
  for (const [from, to] of edges) {
    const a = stations[from]?.section ?? null;
    const b = stations[to]?.section ?? null;
    if (a !== b) next.set(a, (next.get(a) ?? new Set()).add(b));
  }
  const looped = new Set<string>();
  for (const start of next.keys()) {
    if (start === null) continue;
    const seen = new Set<string | null>();
    const stack = [...(next.get(start) ?? [])];
    while (stack.length > 0) {
      const at = stack.pop() as string | null;
      if (at === start) {
        looped.add(start);
        break;
      }
      if (seen.has(at)) continue;
      seen.add(at);
      stack.push(...(next.get(at) ?? []));
    }
  }
  return looped;
}

/** The most stations a map has with its workflows opened; a larger one shows each workflow as one station. */
const MOST_STATIONS = 40;

/** How many stations the trees make with every workflow opened one level. */
function opened(trees: readonly CallTree[]): number {
  return trees.reduce((n, tree) => {
    if (tree.body === null) return n + 1;
    if (tree.processes === 0) return n;
    return (
      n +
      (unwraps(tree, trees)
        ? opened(tree.calls)
        : tree.calls.filter((c) => c.processes > 0).length)
    );
  }, 0);
}

/** What `drawCalls` does with each call it keeps. */
interface Drawing {
  /** A workflow drawn in `section` stays one station; not given opens every workflow. */
  readonly keeps?: (section: string | undefined) => boolean;
  /** Makes the section a workflow gets, and gives its id. */
  readonly section: (tree: CallTree) => string;
  /** False when the call gets no station. */
  readonly station: (tree: CallTree, section: string | null) => unknown;
}

/** The vertex graph of the entry workflow's calls: which vertices are stations, by the order `to.station` got them, and each vertex's successors. */
function drawCalls(
  entry: Projection,
  trees: readonly CallTree[],
  to: Drawing,
): {
  readonly stationOf: ReadonlyMap<string, number>;
  readonly successors: ReadonlyMap<string, readonly string[]>;
} {
  /** Vertex key to its station index, for the vertices that are stations. */
  const stationOf = new Map<string, number>();
  const successors = new Map<string, string[]>();
  const link = (from: string, next: string): void => {
    const list = successors.get(from);
    if (list) list.push(next);
    else successors.set(from, [next]);
  };

  /**
   * Draws the calls of one workflow body. `at` prefixes its vertices; `section` is the section it is drawn in, or
   * undefined where its workflows get sections of their own.
   */
  const draw = (
    body: Projection,
    calls: readonly CallTree[],
    at: string,
    section: string | undefined,
  ): void => {
    const key = (node: string): string => `${at}${node}`;
    /** The bodies drawn in place of a call, by the call's node. */
    const inside = new Map<string, Projection>();
    for (const tree of calls) {
      // a workflow that runs no process, such as nf-core's PIPELINE_INITIALISATION, is only passed through
      const through = tree.body !== null && tree.processes === 0;
      const unwrap = section === undefined && unwraps(tree, calls);
      if (
        tree.body === null ||
        (!through && !unwrap && to.keeps?.(section) === true)
      ) {
        if (to.station(tree, section ?? null) !== false)
          stationOf.set(key(tree.node.id), stationOf.size);
        continue;
      }
      inside.set(tree.node.id, tree.body);
      const own = !through && !unwrap ? to.section(tree) : section;
      draw(tree.body, tree.calls, `${key(tree.node.id)}>`, own);
    }
    /** The vertices an edge into `port` of `node` reaches. */
    const into = (node: string, port: string): string[] => {
      const call = inside.get(node);
      if (!call) return [key(node)];
      const takes = call.nodes.filter((n): n is TakeNode => n.kind === "take");
      const named = takes.filter((t) => t.name === port);
      const index = /^\$(\d+)$/.exec(port);
      const take =
        named.length > 0 ? named : index ? [takes[Number(index[1]) - 1]] : [];
      return take.flatMap((t) => (t ? [`${key(node)}>${t.id}`] : []));
    };
    /** The vertices an edge out of `port` of `node` starts from. */
    const out = (node: string, port: string): string[] => {
      const call = inside.get(node);
      if (!call) return [key(node)];
      const emits = call.nodes.filter((n) => n.kind === "emit");
      const named = emits.filter((e) => e.name === port);
      return (named.length > 0 ? named : emits).map(
        (e) => `${key(node)}>${e.id}`,
      );
    };
    for (const e of body.edges)
      for (const from of out(e.from.node, e.from.port))
        for (const next of into(e.to.node, e.to.port)) link(from, next);
  };
  draw(entry, trees, "", undefined);
  return { stationOf, successors };
}

/** For each station, those reached from it through vertices that aren't stations. */
function collapse({
  stationOf,
  successors,
}: ReturnType<typeof drawCalls>): ReadonlyMap<number, ReadonlySet<number>> {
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

  return reach;
}

/** The edges between the processes with every workflow opened, by their targets (`targetOf`), through everything else. */
export function processEdges(
  entry: Projection,
  trees: readonly CallTree[],
): ReadonlyMap<string, ReadonlySet<string>> {
  const targets: string[] = [];
  const drawn = drawCalls(entry, trees, {
    section: () => "",
    station: (tree) => targets.push(targetOf(tree)),
  });
  const edges = new Map<string, Set<string>>();
  for (const [from, found] of collapse(drawn)) {
    const a = targets[from] as string;
    const list = edges.get(a) ?? new Set<string>();
    for (const to of found) list.add(targets[to] as string);
    edges.set(a, list);
  }
  return edges;
}

/** `ignored` says a process the map ignores; a station of nothing but those is left out (ADR 0142). */
export function metroGraph(
  entry: Projection,
  project: ProjectRef,
  title: string | null,
  ignored: (target: string) => boolean = () => false,
): MetroGraph {
  const alloc = allocator();
  const stations: MetroStation[] = [];
  const sections: MetroSection[] = [];
  const all = callTrees(entry, project);
  const overview = opened(all) > MOST_STATIONS;
  const reach = collapse(
    drawCalls(entry, all, {
      keeps: (section) => section !== undefined || overview,
      section: (tree) => {
        const id = alloc(tree.node.callee.name);
        sections.push({ id, label: labelOf(tree.node.callee.name) });
        return id;
      },
      station: (tree, section) => {
        const targets = targetsOf(tree);
        // edges run through it as through anything else that is no station
        if (targets.length > 0 && targets.every(ignored)) return false;
        const { name } = tree.node.callee;
        stations.push({
          id: alloc(name),
          label: labelOf(name),
          section,
          order: stations.length,
          process: tree.name,
          // a workflow's station stands for every process in it
          whole: tree.node.callee.kind === "workflow",
        });
      },
    }),
  );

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

  // an edge that only shortens a longer way round is left out: it adds a line and no order
  const next = stations.map(() => [] as number[]);
  for (const [from, to] of kept) next[from]?.push(to);
  const direct = kept.filter(([from, to]) => {
    const seen = new Set<number>();
    const stack = (next[from] ?? []).filter((n) => n !== to);
    while (stack.length > 0) {
      const at = stack.pop() as number;
      if (at === to) return false;
      if (seen.has(at)) continue;
      seen.add(at);
      stack.push(...(next[at] ?? []));
    }
    return true;
  });

  // nf-metro can't place sections that lead back to each other: their stations stay, without the section
  const looped = loopedSections(stations, direct);

  return {
    title,
    stations: stations.map((s) =>
      s.section !== null && looped.has(s.section) ? { ...s, section: null } : s,
    ),
    sections: sections.filter(
      (s) => !looped.has(s.id) && stations.some((x) => x.section === s.id),
    ),
    edges: direct.map(([from, to]) => ({
      from: (stations[from] as MetroStation).id,
      to: (stations[to] as MetroStation).id,
    })),
  };
}
