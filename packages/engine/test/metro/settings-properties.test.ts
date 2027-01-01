import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { formatMetroMap } from "../../src/metro/format";
import type { MetroGraph } from "../../src/metro/graph";
import { LINE_COLOURS } from "../../src/metro/lines";
import { type MetroFile, readMetroFile } from "../../src/metro/read";
import { graphFrom } from "./project";

/** A random acyclic graph: edges only run from an earlier station to a later one. */
const graphArb: fc.Arbitrary<MetroGraph> = fc
  .integer({ min: 1, max: 9 })
  .chain((n) =>
    fc
      .array(fc.tuple(fc.nat(n - 1), fc.nat(n - 1)), { maxLength: 14 })
      .map((pairs) => {
        const edges = new Set(
          pairs
            .filter(([a, b]) => a !== b)
            .map(([a, b]) => `s${Math.min(a, b)}>s${Math.max(a, b)}`),
        );
        return graphFrom(
          Array.from({ length: n }, (_, i) => `s${i}`).join(" "),
          [...edges].join(" "),
        );
      }),
  );

const settingsArb = fc.record({
  style: fc.constantFrom(
    null,
    { directive: "style" as const, value: "seqera" },
    { directive: "theme" as const, value: "tokyo-metro" },
  ),
  legend: fc.constantFrom("bottom" as const, "right" as const, "none" as const),
  lines: fc.array(
    fc.record({
      name: fc.option(fc.constantFrom("QC", "Reports", "Main", 'A "b" & <c>')),
      colour: fc.option(fc.constantFrom(...LINE_COLOURS)),
    }),
    { maxLength: 9 },
  ),
});

function customise(
  graph: MetroGraph,
  s: typeof settingsArb extends fc.Arbitrary<infer T> ? T : never,
): MetroFile {
  const file = readMetroFile(formatMetroMap(graph)) as MetroFile;
  return {
    ...file,
    style: s.style,
    legend: s.legend,
    lines: file.lines.map((line, i) => {
      const change = s.lines[i];
      return {
        ...line,
        name: change?.name ?? line.name,
        automatic: change?.name ? false : line.automatic,
        colour: change?.colour ?? line.colour,
      };
    }),
  };
}

describe("F-723 settings properties", () => {
  it("F-723 step 4 FI-50: over random graphs, no settings gives the plain bytes", () => {
    fc.assert(
      fc.property(graphArb, graphArb, (a, b) => {
        const plain = formatMetroMap(b);
        expect(formatMetroMap(b, null)).toBe(plain);
        expect(formatMetroMap(b, readMetroFile(formatMetroMap(a)))).toBe(plain);
      }),
    );
  });

  it("F-723 FI-52: generating again from its own output changes nothing", () => {
    fc.assert(
      fc.property(graphArb, graphArb, settingsArb, (a, b, s) => {
        const text = formatMetroMap(b, customise(a, s));
        expect(formatMetroMap(b, readMetroFile(text))).toBe(text);
      }),
    );
  });

  it("F-723 step 2: adding a terminal leaves every other line's name and colour", () => {
    fc.assert(
      fc.property(graphArb, fc.nat(), (graph, pick) => {
        // a new leaf under a station that already leads somewhere, so no line's end moves
        const sources = [...new Set(graph.edges.map((e) => e.from))];
        fc.pre(sources.length > 0);
        const file = readMetroFile(formatMetroMap(graph)) as MetroFile;
        const old: MetroFile = {
          ...file,
          lines: file.lines.map((l, i) => ({
            ...l,
            name: `Line ${i}`,
            automatic: false,
            colour: LINE_COLOURS[(i + 3) % 8] as string,
          })),
        };
        const from = sources[pick % sources.length] as string;
        const grown: MetroGraph = {
          ...graph,
          stations: [
            ...graph.stations,
            {
              id: "leaf",
              label: "LEAF",
              section: null,
              order: graph.stations.length,
              process: "LEAF",
              whole: false,
            },
          ],
          edges: [...graph.edges, { from, to: "leaf" }],
        };
        const next = readMetroFile(formatMetroMap(grown, old)) as MetroFile;
        const byEnd = (f: MetroFile) =>
          new Map(
            f.lines.map((l) => [
              f.stations[l.path[0] as number]?.id,
              [l.name, l.colour],
            ]),
          );
        const after = byEnd(next);
        for (const [end, kept] of byEnd(old))
          expect(after.get(end)).toEqual(kept);
      }),
    );
  });

  it("F-723 FI-51: no customised line is lost while its last station stays", () => {
    fc.assert(
      fc.property(
        graphArb,
        settingsArb,
        fc.array(fc.boolean(), { minLength: 14, maxLength: 14 }),
        (graph, s, cut) => {
          const custom = customise(graph, s);
          const first = formatMetroMap(graph, custom);
          const less: MetroGraph = {
            ...graph,
            edges: graph.edges.filter((_, i) => !cut[i]),
          };
          const between = formatMetroMap(less, readMetroFile(first));
          const back = readMetroFile(
            formatMetroMap(graph, readMetroFile(between)),
          ) as MetroFile;
          const before = readMetroFile(first) as MetroFile;
          const connected = new Set(less.edges.flatMap((e) => [e.from, e.to]));
          before.lines.forEach((line, i) => {
            const end = before.stations[line.path[0] as number]?.id as string;
            const customised =
              !line.automatic || line.colour !== LINE_COLOURS[i % 8];
            if (!customised || connected.has(end)) return;
            const found = back.lines.find(
              (l) => back.stations[l.path[0] as number]?.id === end,
            );
            expect([found?.name, found?.colour]).toEqual([
              line.name,
              line.colour,
            ]);
          });
        },
      ),
      { numRuns: 500 },
    );
  });
});
