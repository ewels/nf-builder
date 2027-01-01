import { describe, expect, it } from "vitest";
import type { MetroGraph } from "../../src/metro/graph";
import { assignLines, LINE_COLOURS } from "../../src/metro/lines";

/** A graph from station ids in statement order and `a>b` edges. */
const graph = (stations: string, edges: string): MetroGraph => ({
  title: null,
  stations: stations.split(" ").map((id, order) => ({
    id,
    label: id.toUpperCase(),
    section: null,
    order,
    process: id,
    whole: false,
  })),
  sections: [],
  edges: edges
    .split(" ")
    .filter(Boolean)
    .map((e) => {
      const [from, to] = e.split(">") as [string, string];
      return { from, to };
    }),
});

const linesOf = (g: MetroGraph) => {
  const { lines, edgeLines } = assignLines(g);
  return {
    lines: lines.map((l) => `${l.id}:${l.name}`),
    edges: g.edges.map(
      (e) => `${e.from}>${e.to}=${edgeLines.get(e)?.join(",")}`,
    ),
  };
};

const luminance = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [
    number,
    number,
  ];
  return (hi + 0.05) / (lo + 0.05);
};

describe("F-607 metro lines", () => {
  it("F-607 FI-51: main follows the longest source-to-terminal path (ties: statement order)", () => {
    // a>b>d is longest; a>c is shorter
    const result = linesOf(graph("a b c d", "a>b a>c b>d"));
    expect(result.lines[0]).toBe("main:Main");
    expect(result.edges).toEqual(["a>b=main", "a>c=l2", "b>d=main"]);
    // equal paths: the earlier terminal is main
    expect(linesOf(graph("a b c", "a>b a>c")).edges).toEqual([
      "a>b=main",
      "a>c=l2",
    ]);
  });

  it("F-607 FI-51: one more line per other terminal station (QC into MultiQC)", () => {
    const result = linesOf(
      graph("fastqc qc multiqc", "fastqc>multiqc qc>multiqc"),
    );
    // one terminal: one line; the QC edge joins the line through its target
    expect(result.lines).toEqual(["main:Main"]);
    expect(result.edges).toEqual(["fastqc>multiqc=main", "qc>multiqc=main"]);
    const two = linesOf(graph("a b c", "a>b a>c"));
    expect(two.lines).toEqual(["main:Main", "l2:To C"]);
  });

  it("F-607 FI-51: every edge carries at least one declared line; no edges means no lines", () => {
    const g = graph("a b c d e", "a>b c>d d>e");
    const { lines, edgeLines } = assignLines(g);
    const declared = new Set(lines.map((l) => l.id));
    for (const e of g.edges) {
      const ids = edgeLines.get(e) ?? [];
      expect(ids.length).toBeGreaterThan(0);
      for (const id of ids) expect(declared.has(id)).toBe(true);
    }
    const none = assignLines(graph("a b", ""));
    expect(none.lines).toEqual([]);
    expect(none.edgeLines.size).toBe(0);
  });

  it("F-607 FI-51: palette colours in order, each at least 3:1 contrast on #2b2b2b and #f5f5f5", () => {
    const stations = Array.from({ length: 10 }, (_, i) => `t${i}`);
    const g = graph(
      ["root", ...stations].join(" "),
      stations.map((t) => `root>${t}`).join(" "),
    );
    const { lines } = assignLines(g);
    expect(lines.map((l) => l.colour)).toEqual(
      Array.from(
        { length: 10 },
        (_, i) => LINE_COLOURS[i % LINE_COLOURS.length],
      ),
    );
    for (const colour of LINE_COLOURS) {
      expect(contrast(colour, "#2b2b2b")).toBeGreaterThanOrEqual(3);
      expect(contrast(colour, "#f5f5f5")).toBeGreaterThanOrEqual(3);
    }
  });

  it("F-723 FI-55: the eight colours are at least 3:1 on the Seqera backgrounds too", () => {
    for (const colour of LINE_COLOURS)
      for (const background of ["#1a1625", "#f8f9fa"])
        expect(contrast(colour, background), colour).toBeGreaterThanOrEqual(3);
  });
});
