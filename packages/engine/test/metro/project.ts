// Shared by the metro tests: the projection of a project's entry workflow, and sample projects.

import type { EditState } from "../../src/edit/apply";
import { formatMetroMap } from "../../src/metro/format";
import { type MetroGraph, metroGraph } from "../../src/metro/graph";
import { type MetroFile, readMetroFile } from "../../src/metro/read";
import { createProjector } from "../../src/projection/project";

export const proc = (n: string): string =>
  `process ${n} {\n    input:\n    val x\n\n    output:\n    val y\n\n    script:\n    '${n}'\n}\n`;

export function graphOf(state: EditState, title: string | null = null) {
  const projector = createProjector(state.model, state.catalogue);
  const entry = projector.project("main.nf", null);
  if (!entry) throw new Error("no entry workflow");
  return metroGraph(entry, (r) => projector.project(r.path, r.workflow), title);
}

/** A has two terminals (B and C); D is reached through a chain and a branch from B. */
export const BRANCHING = [
  proc("A"),
  proc("B"),
  proc("C"),
  proc("D"),
  "workflow {",
  "    a = A(channel.of(1))",
  "    b = B(a)",
  "    c = C(a)",
  "    d = D(b.map { it }.collect())",
  "}",
  "",
].join("\n");

/** A graph from station ids in statement order (`id` or `id:Label`) and `a>b` edges. */
export const graphFrom = (stations: string, edges: string): MetroGraph => ({
  title: null,
  stations: stations.split(" ").map((entry, order) => {
    const [id, label] = entry.split(":") as [string, string | undefined];
    const name = label ?? id.toUpperCase();
    return {
      id,
      label: name,
      section: null,
      order,
      process: name,
      whole: false,
    };
  }),
  sections: [],
  edges: edges
    .split(" ")
    .filter(Boolean)
    .map((e) => {
      const [from, to] = e.split(">") as [string, string];
      return { from, to };
    }),
});

/** The settings read from the graph's own map, with some lines renamed or recoloured. */
export function settingsOf(
  graph: MetroGraph,
  lines: Record<string, { name?: string; colour?: string }>,
): MetroFile {
  const file = readMetroFile(formatMetroMap(graph));
  if (file === null) throw new Error("no marker");
  return {
    ...file,
    lines: file.lines.map((l) => {
      const change = lines[l.id];
      if (!change) return l;
      return {
        ...l,
        ...change,
        automatic: change.name === undefined && l.automatic,
      };
    }),
  };
}

/** `id | name | colour` of every line directive. */
export const lineRows = (text: string): string[] =>
  [...text.matchAll(/^%%metro line: (.*)$/gm)].map((m) => m[1] as string);
