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
/** The settings of a line whose last station has no edge, kept until it is connected again. */
export interface MetroWaitingLine {
  /** Index into `stations`: the line's last station. */
  readonly station: number;
  /** Empty when the name was the builder's own. */
  readonly name: string;
  readonly colour: string | null;
}
export interface MetroFile {
  readonly title: string | null;
  readonly style: MetroStyle;
  readonly legend: MetroLegend;
  readonly stations: readonly MetroFileStation[];
  readonly lines: readonly MetroFileLine[];
  readonly waiting: readonly MetroWaitingLine[];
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
// an edge is read in parts, so that a very long line costs no more than its length
const EDGE_HEAD = new RegExp(`^(${ID})[ \\t]*`);
const ARROW = /-->|---|==>/g;
const EDGE_TAIL = new RegExp(
  `[ \\t]*(?:\\|([^|]*)\\|[ \\t]*)?(${ID})[ \\t]*([[({].*)?$`,
  "y",
);
/** Where `%% line settings: <station id> | <name> | <colour>` starts its value. */
export const WAITING_PREFIX = "%% line settings:";
const COLOUR = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** `from[shape] -->|lines| to[shape]`: the first arrow the rest of the line fits after. */
function readEdge(line: string): {
  readonly from: string;
  readonly fromShape: string | undefined;
  readonly lines: string;
  readonly to: string;
  readonly toShape: string | undefined;
} | null {
  const head = EDGE_HEAD.exec(line);
  if (head === null) return null;
  const at = head[0].length;
  // without a shape the arrow follows the id; a shape ends before the first "|"
  const shaped = "[({".includes(line.charAt(at) || " ");
  const bar = line.indexOf("|", at);
  ARROW.lastIndex = at;
  for (let arrow = ARROW.exec(line); arrow; arrow = ARROW.exec(line)) {
    if (shaped ? bar >= 0 && arrow.index > bar : arrow.index > at) break;
    ARROW.lastIndex = arrow.index + 1;
    EDGE_TAIL.lastIndex = arrow.index + arrow[0].length;
    const tail = EDGE_TAIL.exec(line);
    if (tail)
      return {
        from: head[1] as string,
        fromShape: shaped ? line.slice(at, arrow.index).trimEnd() : undefined,
        lines: tail[1] ?? "",
        to: tail[2] as string,
        toShape: tail[3],
      };
  }
  return null;
}

function labelOfShape(shape: string): string {
  let start = 0;
  let end = shape.length;
  while (start < end && "[({".includes(shape.charAt(start))) start++;
  while (end > start && "])}".includes(shape.charAt(end - 1))) end--;
  return shape
    .slice(start, end)
    .trim()
    .replace(/^"(.*)"$/, "$1");
}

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
  const settings: string[] = [];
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
          colour: COLOUR.test(colour) ? colour : null,
        });
        break;
      }
    }
  };

  for (const raw of text.split(/\r\n|\r|\n/).slice(1)) {
    const line = raw.trim();
    if (line.startsWith("%%")) {
      if (line.startsWith("%%metro")) directive(line.slice(7).trim());
      else if (line.startsWith(WAITING_PREFIX))
        settings.push(line.slice(WAITING_PREFIX.length));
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
    const edge = readEdge(line);
    if (edge) {
      edges.push({
        from: station(edge.from, edge.fromShape),
        to: station(edge.to, edge.toShape),
        lines: edge.lines.split(",").map((l) => l.trim()),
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
    const last = stations[path[0] ?? -1];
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
  const waiting = settings.flatMap((value): MetroWaitingLine[] => {
    const parts = value.split("|").map((part) => part.trim());
    const [id = "", name = "", colour = ""] = parts;
    const at = index.get(id);
    if (parts.length !== 3 || at === undefined) return [];
    if (colour !== "" && !COLOUR.test(colour)) return [];
    return [{ station: at, name, colour: colour || null }];
  });
  return { title, style, legend, stations, lines, waiting };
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
  const path = [last];
  // the loop also visits the stations it adds
  for (const at of path)
    for (const from of own
      .filter((e) => e.to === at)
      .map((e) => e.from)
      .sort((a, b) => a - b))
      if (!path.includes(from)) path.push(from);
  return path;
}
