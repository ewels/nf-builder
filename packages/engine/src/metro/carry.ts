// Carrying line names and colours from the old map to the regenerated one (F-723, FI-51). Ids stay positional; a
// line's settings follow its last station, so `main` stays on the longest path while its old name moves with the
// branch it named.
import type { MetroGraph } from "./graph";
import { type assignLines, LINE_COLOURS, type MetroLine } from "./lines";
import type { MetroFile, MetroFileStation } from "./read";

/** One line of single spaces. */
export function cleanLineName(name: string): string {
  return name.replace(/[\s\p{Cc}]+/gu, " ").trim();
}

/** The new id of each old station that survives: by section, label and occurrence, then by id. */
function mapStations(
  old: readonly MetroFileStation[],
  graph: MetroGraph,
): (string | undefined)[] {
  const sections = new Map(graph.sections.map((s) => [s.id, s.label]));
  const keys = <T>(
    stations: readonly T[],
    of: (station: T) => readonly [string | null, string],
  ): string[] => {
    const seen = new Map<string, number>();
    return stations.map((s) => {
      const key = JSON.stringify(of(s));
      const n = seen.get(key) ?? 0;
      seen.set(key, n + 1);
      return `${key}${n}`;
    });
  };
  const fresh = new Map(
    keys(graph.stations, (s) => [
      s.section === null ? null : (sections.get(s.section) ?? s.section),
      s.label,
    ]).map((key, i) => [key, graph.stations[i]?.id as string]),
  );
  const found = keys(old, (s) => [s.section, s.label]).map((key) =>
    fresh.get(key),
  );
  const used = new Set(found);
  const ids = new Set(graph.stations.map((s) => s.id));
  return found.map((id, i) => {
    if (id !== undefined) return id;
    const own = old[i]?.id as string;
    if (!ids.has(own) || used.has(own)) return undefined;
    used.add(own);
    return own;
  });
}

/** The settings of a line that has no place in the new map yet, by its last station's new id. */
export interface WaitingSettings {
  readonly station: string;
  readonly name: string;
  readonly colour: string | null;
}

/**
 * The new lines with the old map's names and colours; unchanged when the old map had none of its own. A customised line
 * whose last station is left with no edge waits for it to be connected again.
 */
export function carryLines(
  graph: MetroGraph,
  assigned: ReturnType<typeof assignLines>,
  old: MetroFile,
): {
  readonly lines: readonly MetroLine[];
  readonly waiting: readonly WaitingSettings[];
} {
  const { lines, edgeLines } = assigned;
  // a waiting line is an old line whose path is its last station alone
  const before = [
    ...old.lines,
    ...old.waiting.map((w) => ({
      id: "",
      name: w.name,
      automatic: w.name === "",
      colour: w.colour,
      path: [w.station],
    })),
  ];
  const custom = before.map(
    (l, i) =>
      i >= old.lines.length ||
      !l.automatic ||
      (l.colour !== null &&
        l.colour.toLowerCase() !== LINE_COLOURS[i % LINE_COLOURS.length]),
  );
  if (!custom.includes(true)) return { lines, waiting: [] };

  const now = mapStations(old.stations, graph);
  /** New line index to the old line it takes over. */
  const taken = new Map<number, number>();
  const matched = new Set<number>();
  const take = (
    from: number,
    wanted: (line: MetroLine) => boolean,
  ): boolean => {
    const to = lines.findIndex((l, j) => !taken.has(j) && wanted(l));
    if (to < 0) return false;
    taken.set(to, from);
    matched.add(from);
    return true;
  };

  const connected = new Set(graph.edges.flatMap((e) => [e.from, e.to]));
  const waiting: WaitingSettings[] = [];
  const parked = new Set<number>();
  before.forEach((line, i) => {
    const station = now[line.path[0] ?? -1];
    if (!custom[i] || station === undefined || connected.has(station)) return;
    parked.add(i);
    const name = line.automatic ? "" : cleanLineName(line.name);
    waiting.push({ station, name, colour: line.colour });
  });

  before.forEach((line, i) => {
    const end = now[line.path[0] ?? -1];
    if (end !== undefined) take(i, (l) => l.last === end);
  });
  const rank = (i: number): number =>
    before[i]?.id === "main" ? 0 : custom[i] ? 1 : 2;
  // a waiting line takes no other branch's place
  const free = [...before.keys()]
    .filter((i) => !matched.has(i) && !parked.has(i))
    .sort((a, b) => rank(a) - rank(b));
  for (const i of free)
    for (const station of before[i]?.path ?? []) {
      const id = now[station];
      if (id === undefined) continue;
      if (take(i, (l) => l.last === id)) break;
      const touching = new Set(
        graph.edges
          .filter((e) => e.from === id || e.to === id)
          .flatMap((e) => edgeLines.get(e) ?? []),
      );
      if (take(i, (l) => touching.has(l.id))) break;
    }
  const main = free.find((i) => before[i]?.id === "main");
  if (main !== undefined && !matched.has(main))
    take(main, (l) => l.id === "main");

  const used = new Set(
    [...taken.values(), ...parked].map((i) => before[i]?.colour?.toLowerCase()),
  );
  const carried = lines.map((line, j) => {
    const from = before[taken.get(j) ?? -1];
    const name = from && !from.automatic ? cleanLineName(from.name) : "";
    let colour = from?.colour ?? null;
    if (colour === null) {
      colour =
        LINE_COLOURS.find((c) => !used.has(c)) ??
        (LINE_COLOURS[j % LINE_COLOURS.length] as string);
      used.add(colour);
    }
    return { ...line, name: name || line.name, colour };
  });
  return { lines: carried, waiting };
}
