// Reading the builder's own metro map back (F-723, FI-52): the settings the next generation carries over, and enough of
// the graph to match the old lines to the new ones. It follows nf-metro 2.1.0's parsing; anything it can't use counts
// as absent. It never throws.
import type { MetroLegend, MetroStyle } from "@nf-builder/lang-core";
import { readMetroHeader } from "./format";
import { automaticName } from "./lines";

export interface MetroFileStation {
  readonly id: string;
  readonly label: string;
  /** The label of the section the station sits in; null for the implicit section. */
  readonly section: string | null;
}
export interface MetroFileLine {
  readonly id: string;
  readonly name: string;
  /** True when the name is the one the builder gives. */
  readonly automatic: boolean;
  /** A `#rgb` or `#rrggbb` colour; null for anything else. */
  readonly colour: string | null;
  /** Indices into `stations`: the line's last station, then those leading to it, nearest first. */
  readonly path: readonly number[];
}
export interface MetroFile {
  readonly title: string | null;
  readonly style: MetroStyle;
  readonly legend: MetroLegend;
  readonly stations: readonly MetroFileStation[];
  readonly lines: readonly MetroFileLine[];
}

const STYLES: ReadonlyMap<string, MetroStyle> = new Map([
  ["nfcore", "nfcore"],
  ["nfcore-light", "nfcore"],
  ["nfcore-dark", "nfcore"],
  ["dark", "nfcore"],
  ["light", "nfcore"],
  ["seqera", "seqera"],
  ["seqera-light", "seqera"],
  ["seqera-dark", "seqera"],
]);
export const METRO_LEGENDS: readonly MetroLegend[] = [
  "bottom",
  "bl",
  "br",
  "tl",
  "tr",
  "right",
  "none",
];

const ID = "[A-Za-z_]\\w*";
const LINE_ID = new RegExp(`^${ID}$`);
const SUBGRAPH = new RegExp(
  `^subgraph\\b[ \\t]*(${ID})?[ \\t]*(?:\\[(.*)\\])?`,
);
const NODE = new RegExp(`^(${ID})[ \\t]*([[({].*)?$`);
const EDGE = new RegExp(
  `^(${ID})[ \\t]*([[({][^|]*?)?[ \\t]*(?:-->|---|==>)[ \\t]*(?:\\|([^|]*)\\|)?[ \\t]*(${ID})[ \\t]*([[({].*)?$`,
);

const labelOfShape = (shape: string): string =>
  shape
    .replace(/^[[({]+|[\])}]+$/g, "")
    .trim()
    .replace(/^"(.*)"$/, "$1");

interface Edge {
  readonly from: number;
  readonly to: number;
  readonly lines: readonly string[];
}

/** The settings and graph of a map the builder made; null without the marker. */
export function readMetroFile(text: string): MetroFile | null {
  if (readMetroHeader(text) === null) return null;
  let title: string | null = null;
  let style: MetroStyle = "nfcore";
  let legend: MetroLegend = "bottom";
  const declared = new Map<string, { name: string; colour: string | null }>();
  const stations: { id: string; label: string; section: string | null }[] = [];
  const index = new Map<string, number>();
  const edges: Edge[] = [];
  let section: string | null = null;

  const station = (id: string, shape: string | undefined): number => {
    let at = index.get(id);
    if (at === undefined) {
      at = stations.length;
      index.set(id, at);
      stations.push({ id, label: id, section });
    }
    const found = stations[at] as (typeof stations)[number];
    if (shape !== undefined) found.label = labelOfShape(shape);
    return at;
  };

  const directive = (content: string): void => {
    const colon = content.indexOf(":");
    if (colon < 0) return;
    const value = content.slice(colon + 1).trim();
    switch (content.slice(0, colon)) {
      case "title":
        title = value === "" ? null : value;
        break;
      case "style":
        style = STYLES.get(value.toLowerCase()) ?? style;
        break;
      case "legend": {
        const keyword = (value.split("|")[0] as string).trim().toLowerCase();
        legend = METRO_LEGENDS.find((l) => l === keyword) ?? legend;
        break;
      }
      case "line": {
        const [id = "", name = "", colour = ""] = value
          .split("|")
          .map((part) => part.trim());
        if (!LINE_ID.test(id) || name === "" || colour === "") return;
        if (declared.has(id)) return;
        declared.set(id, {
          name,
          colour: /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(colour) ? colour : null,
        });
        break;
      }
    }
  };

  for (const raw of text.split(/\r\n|\r|\n/).slice(1)) {
    const line = raw.trim();
    if (line.startsWith("%%")) {
      if (line.startsWith("%%metro")) directive(line.slice(7).trim());
      continue;
    }
    const sub = SUBGRAPH.exec(line);
    if (sub) {
      section = labelOfShape(sub[2] ?? sub[1] ?? "");
      continue;
    }
    if (line === "end") {
      section = null;
      continue;
    }
    const edge = EDGE.exec(line);
    if (edge) {
      edges.push({
        from: station(edge[1] as string, edge[2]),
        to: station(edge[4] as string, edge[5]),
        lines: (edge[3] ?? "").split(",").map((l) => l.trim()),
      });
      continue;
    }
    const node = NODE.exec(line);
    if (node) station(node[1] as string, node[2]);
  }

  const sources = new Set(edges.map((e) => e.from));
  const lines = [...declared].map(([id, { name, colour }]): MetroFileLine => {
    const own = edges.filter((e) => e.lines.includes(id));
    const path = pathOf(own, sources);
    const last = path[0] === undefined ? undefined : stations[path[0]];
    return {
      id,
      name,
      automatic:
        (id === "main" || last !== undefined) &&
        name === automaticName(id, last?.label ?? ""),
      colour,
      path,
    };
  });
  return { title, style, legend, stations, lines };
}

/**
 * The line's last station (the first in file order that nothing leaves and the line reaches, else the first target of
 * the line that it doesn't also leave), then its stations walked back over its own edges.
 */
function pathOf(own: readonly Edge[], sources: ReadonlySet<number>): number[] {
  const ends = own.map((e) => e.to).filter((to) => !sources.has(to));
  const left = new Set(own.map((e) => e.from));
  const last = ends.length
    ? ends.reduce((a, b) => Math.min(a, b))
    : own.find((e) => !left.has(e.to))?.to;
  if (last === undefined) return [];
  const incoming = new Map<number, number[]>();
  for (const e of own) {
    const list = incoming.get(e.to);
    if (list) list.push(e.from);
    else incoming.set(e.to, [e.from]);
  }
  const path = [last];
  const seen = new Set(path);
  for (let i = 0; i < path.length; i++)
    for (const from of (incoming.get(path[i] as number) ?? []).sort(
      (a, b) => a - b,
    ))
      if (!seen.has(from)) {
        seen.add(from);
        path.push(from);
      }
  return path;
}
