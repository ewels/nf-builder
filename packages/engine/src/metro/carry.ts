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

/** The new lines with the old map's names and colours; unchanged when the old map had none of its own. */
export function carryLines(
  graph: MetroGraph,
  assigned: ReturnType<typeof assignLines>,
  old: MetroFile,
): readonly MetroLine[] {
  const { lines, edgeLines } = assigned;
  const custom = old.lines.map(
    (l, i) =>
      !l.automatic ||
      (l.colour !== null &&
        l.colour.toLowerCase() !== LINE_COLOURS[i % LINE_COLOURS.length]),
  );
  if (!custom.includes(true)) return lines;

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

  old.lines.forEach((line, i) => {
    const end = now[line.path[0] ?? -1];
    if (end !== undefined) take(i, (l) => l.last === end);
  });
  const rank = (i: number): number =>
    old.lines[i]?.id === "main" ? 0 : custom[i] ? 1 : 2;
  const free = [...old.lines.keys()]
    .filter((i) => !matched.has(i))
    .sort((a, b) => rank(a) - rank(b));
  for (const i of free)
    for (const station of old.lines[i]?.path ?? []) {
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
  const main = old.lines.findIndex((l) => l.id === "main");
  if (main >= 0 && !matched.has(main)) take(main, (l) => l.id === "main");

  const used = new Set(
    [...taken.values()].map((i) => old.lines[i]?.colour?.toLowerCase()),
  );
  return lines.map((line, j) => {
    const before = old.lines[taken.get(j) ?? -1];
    const name = before && !before.automatic ? cleanLineName(before.name) : "";
    let colour = before?.colour ?? null;
    if (colour === null) {
      colour =
        LINE_COLOURS.find((c) => !used.has(c)) ??
        (LINE_COLOURS[j % LINE_COLOURS.length] as string);
      used.add(colour);
    }
    return { ...line, name: name || line.name, colour };
  });
}
