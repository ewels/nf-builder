// Metro lines (F-607, FI-51): `main` is the longest source-to-terminal path (ties: statement order); each other
// terminal station gets one more line, the longest path into it. An edge no path covers takes the lines through its
// target, else through its source, else `main`.
import type { MetroEdge, MetroGraph } from "./graph";

export interface MetroLine {
  readonly id: string;
  readonly name: string;
  readonly colour: string;
  /** The id of the terminal station the line runs to. */
  readonly last: string;
}

/** Each at least 3:1 against nf-metro's two backgrounds, #2b2b2b and #f5f5f5. */
export const LINE_COLOURS: readonly string[] = [
  "#4f7cff",
  "#d95f02",
  "#1b9e77",
  "#e7298a",
  "#7570b3",
  "#a6761d",
  "#00838f",
  "#d1495b",
];

/** The name the builder gives a line: `Main`, else after its last station. */
export const automaticName = (id: string, lastLabel: string): string =>
  id === "main" ? "Main" : `To ${lastLabel}`;

export function assignLines(graph: MetroGraph): {
  readonly lines: readonly MetroLine[];
  readonly edgeLines: ReadonlyMap<MetroEdge, readonly string[]>;
} {
  const edgeLines = new Map<MetroEdge, readonly string[]>();
  if (graph.edges.length === 0) return { lines: [], edgeLines };
  const index = new Map(graph.stations.map((s, i) => [s.id, i] as const));
  const n = graph.stations.length;
  const incoming: number[][] = Array.from({ length: n }, () => []);
  const outgoing = new Array<number>(n).fill(0);
  for (const e of graph.edges) {
    incoming[index.get(e.to) as number]?.push(index.get(e.from) as number);
    outgoing[index.get(e.from) as number] =
      (outgoing[index.get(e.from) as number] as number) + 1;
  }
  // stations are in statement order and the graph is acyclic, but not necessarily topological: compute depths lazily
  const depth = new Array<number>(n).fill(0);
  const done = new Array<boolean>(n).fill(false);
  const longest = (v: number): number => {
    if (done[v]) return depth[v] as number;
    done[v] = true;
    let best = 1;
    for (const p of incoming[v] as number[])
      best = Math.max(best, 1 + longest(p));
    depth[v] = best;
    return best;
  };
  for (let v = 0; v < n; v++) longest(v);

  const terminals = [...Array(n).keys()].filter(
    (v) => outgoing[v] === 0 && (incoming[v] as number[]).length > 0,
  );
  const main = terminals.reduce((a, b) =>
    (depth[b] as number) > (depth[a] as number) ? b : a,
  );
  const ordered = [main, ...terminals.filter((t) => t !== main)];

  /** The longest path ending at `end`, as stations from its source; ties go to the earliest station. */
  const pathTo = (end: number): number[] => {
    const path = [end];
    let at = end;
    while ((incoming[at] as number[]).length > 0) {
      let pick = -1;
      for (const p of [...(incoming[at] as number[])].sort((a, b) => a - b))
        if (pick < 0 || (depth[p] as number) > (depth[pick] as number))
          pick = p;
      path.push(pick);
      at = pick;
    }
    return path.reverse();
  };

  const lines: MetroLine[] = [];
  const covered = new Map<string, string[]>();
  const edgeKey = (a: number, b: number): string => `${a}>${b}`;
  ordered.forEach((terminal, i) => {
    const id = i === 0 ? "main" : `l${i + 1}`;
    const label = graph.stations[terminal]?.label ?? id;
    lines.push({
      id,
      name: automaticName(id, label),
      colour: LINE_COLOURS[i % LINE_COLOURS.length] as string,
      last: graph.stations[terminal]?.id as string,
    });
    const path = pathTo(terminal);
    for (let k = 1; k < path.length; k++) {
      const key = edgeKey(path[k - 1] as number, path[k] as number);
      covered.set(key, [...(covered.get(key) ?? []), id]);
    }
  });

  const rank = new Map(lines.map((l, i) => [l.id, i] as const));
  const through = (station: number): string[] => {
    const found = new Set<string>();
    for (const e of graph.edges) {
      const a = index.get(e.from) as number;
      const b = index.get(e.to) as number;
      if (a === station || b === station)
        for (const l of covered.get(edgeKey(a, b)) ?? []) found.add(l);
    }
    return [...found].sort(
      (x, y) => (rank.get(x) as number) - (rank.get(y) as number),
    );
  };
  for (const e of graph.edges) {
    const a = index.get(e.from) as number;
    const b = index.get(e.to) as number;
    let ids = covered.get(edgeKey(a, b)) ?? [];
    if (ids.length === 0) ids = through(b);
    if (ids.length === 0) ids = through(a);
    if (ids.length === 0) ids = ["main"];
    edgeLines.set(e, ids);
  }
  return { lines, edgeLines };
}
