import { describe, expect, it } from "vitest";
import { cleanLineName } from "../../src/metro/carry";
import { formatMetroMap, METRO_HEADER_PREFIX } from "../../src/metro/format";
import type { MetroGraph } from "../../src/metro/graph";
import { LINE_COLOURS } from "../../src/metro/lines";
import { type MetroFile, readMetroFile } from "../../src/metro/read";
import { graphFrom, lineRows, settingsOf } from "./project";

const [BLUE, ORANGE, GREEN, PINK, , BROWN] = LINE_COLOURS as string[];
const carried = (graph: MetroGraph, old: MetroFile): string[] =>
  lineRows(formatMetroMap(graph, old));

/** A, B, C and D with main to D and l2, renamed and recoloured, to C. */
const before = graphFrom("a b c d", "a>b a>c b>d");
const qc = settingsOf(before, { l2: { name: "QC", colour: PINK as string } });

describe("F-723 carrying line settings", () => {
  it("F-723 step 2 FI-51: a new branch keeps a renamed line's name and colour", () => {
    // a new terminal called before C
    expect(carried(graphFrom("a b d e c", "a>b a>e a>c b>d"), qc)).toEqual([
      `main | Main | ${BLUE}`,
      `l2 | To E | ${ORANGE}`,
      `l3 | QC | ${PINK}`,
    ]);
    // the renamed branch grows longest: its settings follow it to `main`
    expect(
      carried(graphFrom("a b c d f g", "a>b a>c b>d c>f f>g"), qc),
    ).toEqual([`main | QC | ${PINK}`, `l2 | To D | ${BLUE}`]);
  });

  it("F-723 step 3 FI-51: removing a branch keeps the other lines'", () => {
    const old = settingsOf(graphFrom("a b d c e", "a>b a>c a>e b>d"), {
      l3: { name: "Reports", colour: BROWN as string },
    });
    expect(carried(graphFrom("a b d e", "a>b a>e b>d"), old)).toEqual([
      `main | Main | ${BLUE}`,
      `l2 | Reports | ${BROWN}`,
    ]);
  });

  it("F-723 FI-51: an extended, shortened or renamed last station keeps its line", () => {
    const kept = [`main | Main | ${BLUE}`, `l2 | QC | ${PINK}`];
    expect(
      carried(graphFrom("a b c d e f", "a>b a>c b>d d>f c>e"), qc),
    ).toEqual(kept);
    const long = settingsOf(graphFrom("a b c d e f", "a>b a>c b>d d>f c>e"), {
      l2: { name: "QC", colour: PINK as string },
    });
    expect(carried(before, long)).toEqual(kept);
    expect(carried(graphFrom("a b x d", "a>b a>x b>d"), qc)).toEqual(kept);
  });

  it("F-723 FI-51: automatic names follow the station; a ninth line reuses the palette", () => {
    expect(carried(graphFrom("a b c d:DONE", "a>b a>c b>d"), qc)).toEqual([
      `main | Main | ${BLUE}`,
      `l2 | QC | ${PINK}`,
    ]);
    const recoloured = settingsOf(before, {
      main: { colour: GREEN as string },
    });
    expect(
      carried(graphFrom("a b c:NEW d", "a>b a>c b>d"), recoloured),
    ).toEqual([`main | Main | ${GREEN}`, `l2 | To NEW | ${ORANGE}`]);
    const ids = ["t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8", "t9"];
    const fan = (n: number) =>
      graphFrom(
        ["a", ...ids.slice(0, n)].join(" "),
        ids
          .slice(0, n)
          .map((t) => `a>${t}`)
          .join(" "),
      );
    const eight = settingsOf(fan(8), { l2: { name: "Two" } });
    const rows = carried(fan(9), eight);
    expect(rows[1]).toBe(`l2 | Two | ${ORANGE}`);
    expect(rows[8]).toBe(`l9 | To T9 | ${BLUE}`);
  });

  it("F-723 FI-51: two lines ending at one station, and stations with equal labels, match in file order", () => {
    const hand = readMetroFile(
      [
        `${METRO_HEADER_PREFIX}${"0".repeat(64)}`,
        `%%metro line: main | One | ${PINK}`,
        `%%metro line: l2 | Two | ${BROWN}`,
        "graph LR",
        "    a[A]",
        "    b[B]",
        "    a -->|main,l2| b",
      ].join("\n"),
    ) as MetroFile;
    expect(carried(graphFrom("a b", "a>b"), hand)).toEqual([
      `main | One | ${PINK}`,
    ]);
    expect(carried(graphFrom("a b c", "a>b a>c"), hand)).toEqual([
      `main | One | ${PINK}`,
      `l2 | Two | ${BROWN}`,
    ]);
    // equal labels: the first is the first, whatever its id
    const twins = settingsOf(graphFrom("a t:X t_2:X", "a>t a>t_2"), {
      main: { name: "First" },
      l2: { name: "Second" },
    });
    expect(carried(graphFrom("a u:X u_2:X", "a>u a>u_2"), twins)).toEqual([
      `main | First | ${BLUE}`,
      `l2 | Second | ${ORANGE}`,
    ]);
  });

  it("F-723 FI-51: a line name is one line of single spaces", () => {
    expect(cleanLineName('  A\r\n\t"b"  & <c> \u0007 ')).toBe('A "b" & <c>');
  });
});
