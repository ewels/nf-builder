// What the metro map and the workflow disagree about (ADR 0142): processes no station shows, and links that match
// nothing, by the rules of nf-metro's `check-mapping`. Pure and deterministic; it never throws.
import type { Projection } from "@nf-builder/lang-core";
import {
  type CallTree,
  callTrees,
  isUnread,
  type ProjectRef,
  processNames,
  targetOf,
  targetsOf,
} from "./calls";
import { metroPattern } from "./format";
import { processEdges, unwraps } from "./graph";
import { readMetroText } from "./read";

export interface MetroNewProcess {
  /** Qualified name of the process, or of a workflow none of whose processes is shown. */
  readonly process: string;
  /** Its last name, used as the station's label. */
  readonly name: string;
  /** Regex for it: `^A:B$`, or `^A:B:` for a workflow. */
  readonly pattern: string;
  /** What a `process:` line says to link it: `pattern`, or the name under the map's scope. Null when the scope can't express it. */
  readonly link: string | null;
  /** How many processes it stands for. */
  readonly processes: number;
  /** Stations nearest upstream and downstream in the workflow, through anything not on the map. */
  readonly from: readonly string[];
  readonly to: readonly string[];
  /** Section of its first neighbour, null when none. */
  readonly section: string | null;
}
export interface MetroDeadLink {
  readonly station: string;
  readonly label: string;
  /** As the map writes it. */
  readonly pattern: string;
  /** No other link of the station matches. */
  readonly only: boolean;
  /** False for a link `auto_process` implies: the map has no line for it. */
  readonly written: boolean;
}
export interface MetroNameLink {
  readonly station: string;
  /** What the `process:` line says. */
  readonly pattern: string;
}
export interface MetroDifferences {
  readonly added: readonly MetroNewProcess[];
  readonly removed: readonly MetroDeadLink[];
  /** Links for stations without one whose id or label names exactly one process or workflow. */
  readonly byName: readonly MetroNameLink[];
  /** Every process, for a "link to another process" choice. */
  readonly processes: readonly string[];
  /** Every station of the map, for "link to a station". */
  readonly stations: readonly { readonly id: string; readonly label: string }[];
  /** How many processes the map leaves out because a `process_ignore:` says so. */
  readonly ignored: number;
  /** The map's `process_scope`, under which a link names a process instead of matching it (`metroLinkValue`). */
  readonly scope: string | null;
}

/** A longer pattern counts as one that can't be compiled. */
const LONGEST_PATTERN = 1000;
/** `%%metro file:` and its kin draw the station as a file. */
const FILE_DIRECTIVES = new Set(["file", "files", "dir"]);

/** What the `process_ignore:` values ignore; one that can't be compiled ignores nothing. */
export function ignoredBy(
  patterns: readonly string[],
): (target: string) => boolean {
  const regexes = patterns.flatMap((p) => (p === "" ? [] : (compile(p) ?? [])));
  return (target) => regexes.some((r) => r.test(target));
}

/** The Python-only forms a map's pattern may use, as JavaScript writes them. */
function translate(pattern: string): { source: string; flags: string } {
  // leading flags; verbose (`x`) has no counterpart, so such a pattern stays one that can't be compiled
  const leading = /^\(\?([aiLmsu]+)\)/.exec(pattern);
  const flags = `i${leading?.[1]?.includes("m") ? "m" : ""}${leading?.[1]?.includes("s") ? "s" : ""}`;
  const multiline = flags.includes("m");
  // an escaped character is taken whole, so that `\\A` stays a backslash and an A
  const source = pattern
    .slice(leading?.[0].length ?? 0)
    .replace(
      /\\(.)|\(\?P<|\(\?P=(\w+)\)/gs,
      (found: string, escaped?: string, name?: string) => {
        if (name !== undefined) return `\\k<${name}>`;
        if (escaped === "A") return multiline ? "(?<![\\s\\S])" : "^";
        if (escaped === "Z") return multiline ? "(?![\\s\\S])" : "$";
        return escaped === undefined ? "(?<" : found;
      },
    );
  return { source, flags };
}

function compile(pattern: string): RegExp | null {
  if (pattern.length > LONGEST_PATTERN) return null;
  try {
    const { source, flags } = translate(pattern);
    return new RegExp(source, flags);
  } catch {
    return null;
  }
}

const escapeRegex = (text: string): string =>
  metroPattern(text, false).slice(1, -1);

/** What a `process:` line says to link the process `name`; null when the scope can't express it. */
export function metroLinkValue(
  name: string,
  scope: string | null,
): string | null {
  if (scope === null) return metroPattern(name, false);
  return name.toLowerCase().startsWith(`${scope.toLowerCase()}:`)
    ? name.slice(scope.length + 1)
    : null;
}

interface Link {
  /** As written; for `auto_process`, the regex it stands for. */
  readonly pattern: string;
  readonly regex: RegExp | null;
  readonly written: boolean;
}

const normalised = (name: string): string =>
  name
    .replace(/\\n/g, "")
    .replace(/[\s_-]+/g, "")
    .toLowerCase();

const lastName = (qualified: string): string =>
  qualified.slice(qualified.lastIndexOf(":") + 1);

function readMap(text: string) {
  const { directives, stations } = readMetroText(text);
  const known = new Set(stations.map((s) => s.id));
  let scope: string | null = null;
  let auto = false;
  const ignore: RegExp[] = [];
  const files = new Set<string>();
  const written: [string, string][] = [];
  for (const [key, value] of directives) {
    if (key === "process_scope") scope = value || null;
    else if (key === "auto_process") {
      const token = value.toLowerCase();
      if (["true", "yes", "1"].includes(token)) auto = true;
      else if (["false", "no", "0", ""].includes(token)) auto = false;
    } else if (key === "process_ignore") {
      const regex = value === "" ? null : compile(value);
      if (regex) ignore.push(regex);
    } else if (key === "process") {
      const bar = value.indexOf("|");
      const station = value.slice(0, Math.max(bar, 0)).trim();
      const pattern = value.slice(bar + 1).trim();
      if (bar >= 0 && station && pattern) written.push([station, pattern]);
    } else if (FILE_DIRECTIVES.has(key))
      files.add((value.split("|")[0] as string).trim());
  }
  const links = new Map<string, Link[]>();
  for (const [station, pattern] of written) {
    if (!known.has(station)) continue;
    const list = links.get(station) ?? [];
    links.set(station, list);
    if (list.some((l) => l.pattern === pattern)) continue;
    const effective =
      scope === null
        ? pattern
        : `(?:^|:)${escapeRegex(scope)}:(?:.+:)?${escapeRegex(pattern)}$`;
    list.push({
      pattern,
      regex: pattern.length > LONGEST_PATTERN ? null : compile(effective),
      written: true,
    });
  }
  // ids starting with "_" are hidden
  const shown = stations.filter((s) => !s.id.startsWith("_"));
  if (auto)
    for (const { id } of shown) {
      if (links.has(id)) continue;
      const pattern = `(?:^|:)${escapeRegex(id)}[^:]*$`;
      links.set(id, [{ pattern, regex: compile(pattern), written: false }]);
    }
  return { stations: shown, links, ignore, files, scope };
}

export function metroDifferences(
  text: string,
  entry: Projection,
  project: ProjectRef,
): MetroDifferences {
  const map = readMap(text);
  const { scope } = map;
  const trees = callTrees(entry, project);
  const targets = [...new Set(trees.flatMap(targetsOf))];
  const labelOf = new Map(map.stations.map((s) => [s.id, s.label || s.id]));

  /** The stations showing each target. */
  const stationsOf = new Map<string, string[]>(targets.map((t) => [t, []]));
  const removed: MetroDeadLink[] = [];
  for (const [station, links] of map.links) {
    const dead: Link[] = [];
    let alive = false;
    for (const link of links) {
      const { regex } = link;
      // one that can't be compiled matches nothing and isn't reported
      if (regex === null) continue;
      const matched = targets.filter((t) => regex.test(t));
      if (matched.length === 0) dead.push(link);
      else alive = true;
      for (const target of matched) {
        const list = stationsOf.get(target) as string[];
        if (!list.includes(station)) list.push(station);
      }
    }
    for (const { pattern, written } of dead)
      removed.push({
        station,
        label: labelOf.get(station) ?? station,
        pattern,
        only: !alive,
        written,
      });
  }

  const onMap = (target: string): boolean =>
    (stationsOf.get(target) as string[]).length > 0;
  const covered = (target: string): boolean =>
    onMap(target) || map.ignore.some((r) => r.test(target));

  const next = processEdges(entry, trees);
  const previous = new Map<string, Set<string>>();
  for (const [from, found] of next)
    for (const to of found)
      previous.set(to, (previous.get(to) ?? new Set()).add(from));

  /** The stations of the nearest shown processes along `edges` from those in `own`. */
  const nearest = (
    own: readonly string[],
    edges: ReadonlyMap<string, ReadonlySet<string>>,
  ): string[] => {
    const seen = new Set(own);
    const queue = [...own];
    const found = new Set<string>();
    for (let i = 0; i < queue.length; i++)
      for (const target of edges.get(queue[i] as string) ?? []) {
        if (seen.has(target)) continue;
        seen.add(target);
        if (onMap(target))
          for (const station of stationsOf.get(target) as string[])
            found.add(station);
        else queue.push(target);
      }
    return [...found];
  };

  const inScope = (name: string): boolean =>
    scope !== null &&
    `${name}:`.toLowerCase().startsWith(`${scope.toLowerCase()}:`);

  const added: MetroNewProcess[] = [];
  const listed = new Set<string>();
  const add = (tree: CallTree, own: readonly string[]): void => {
    if (listed.has(tree.name)) return;
    listed.add(tree.name);
    const whole = tree.node.callee.kind === "workflow";
    const pattern = metroPattern(tree.name, whole);
    const from = nearest(own, previous);
    const to = nearest(own, next);
    const neighbour = from[0] ?? to[0];
    added.push({
      process: tree.name,
      name: lastName(tree.name),
      pattern,
      link:
        scope === null
          ? pattern
          : whole
            ? null
            : metroLinkValue(tree.name, scope),
      processes: own.length,
      from,
      to,
      section: map.stations.find((s) => s.id === neighbour)?.sectionId ?? null,
    });
  };
  const findAdded = (siblings: readonly CallTree[], top: boolean): void => {
    for (const tree of siblings) {
      if (tree.processes === 0) continue;
      const own = targetsOf(tree);
      if (own.every(covered)) continue;
      const wrapper = top && unwraps(tree, siblings);
      // under a scope a workflow there can't be linked, so its processes are listed, each with a link
      const whole =
        tree.body === null ||
        (!wrapper && !own.some(covered) && !inScope(tree.name));
      if (whole) add(tree, own);
      else findAdded(tree.calls, wrapper);
    }
  };
  findAdded(trees, true);

  /** Every process and workflow a station could be named after, by its last name. */
  const named = new Map<string, Map<string, CallTree>>();
  const index = (tree: CallTree): void => {
    if (tree.processes === 0) return;
    const key = normalised(lastName(tree.name));
    named.set(key, (named.get(key) ?? new Map()).set(tree.name, tree));
    tree.calls.forEach(index);
  };
  trees.forEach(index);
  const candidates: { station: string; pattern: string; own: string[] }[] = [];
  for (const s of map.stations) {
    if (map.links.has(s.id) || map.files.has(s.id) || s.label.trim() === "")
      continue;
    const found = new Map([
      ...(named.get(normalised(s.id)) ?? []),
      ...(named.get(normalised(s.label)) ?? []),
    ]);
    const [tree] = found.values();
    if (found.size !== 1 || tree === undefined) continue;
    const whole = tree.body !== null || isUnread(tree);
    const pattern = whole
      ? scope === null
        ? metroPattern(tree.name, true)
        : null
      : metroLinkValue(targetOf(tree), scope);
    const own = targetsOf(tree);
    if (pattern === null || own.some(covered)) continue;
    candidates.push({ station: s.id, pattern, own });
  }
  // two stations for one process would show its progress twice
  const claims = new Map<string, number>();
  for (const target of candidates.flatMap((c) => c.own))
    claims.set(target, (claims.get(target) ?? 0) + 1);

  return {
    added,
    removed,
    byName: candidates
      .filter((c) => c.own.every((t) => claims.get(t) === 1))
      .map(({ station, pattern }) => ({ station, pattern })),
    processes: processNames(trees),
    stations: map.stations.map((s) => ({ id: s.id, label: s.label || s.id })),
    ignored: targets.filter((t) => !onMap(t) && covered(t)).length,
    scope,
  };
}
