import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { formatMetroMap, METRO_HEADER_PREFIX } from "../../src/metro/format";
import { readMetroFile } from "../../src/metro/read";
import { graphFrom } from "./project";

const marked = (body: string): string =>
  `${METRO_HEADER_PREFIX}${"0".repeat(64)}\n${body}`;

describe("F-723 readMetroFile", () => {
  it("F-723 FI-52: readMetroFile reads title, style, legend, lines and last stations, and null without the marker", () => {
    const body = [
      "%%metro title: My pipe",
      "%%metro style: seqera",
      "%%metro legend: right",
      "%%metro line: main | Main | #4f7cff",
      "%%metro line: l2 | QC | #e7298a",
      "graph LR",
      "    a[A]",
      "    subgraph s [SUB]",
      "        b[B]",
      "        d[D]",
      "    end",
      "    c[C]",
      "    a -->|main,l2| b",
      "    b -->|main| d",
      "    b -->|l2| c",
      "",
    ].join("\n");
    expect(readMetroFile(marked(body))).toEqual({
      title: "My pipe",
      style: "seqera",
      legend: "right",
      stations: [
        { id: "a", label: "A", section: null },
        { id: "b", label: "B", section: "SUB" },
        { id: "d", label: "D", section: "SUB" },
        { id: "c", label: "C", section: null },
      ],
      lines: [
        {
          id: "main",
          name: "Main",
          automatic: true,
          colour: "#4f7cff",
          path: [2, 1, 0],
        },
        {
          id: "l2",
          name: "QC",
          automatic: false,
          colour: "#e7298a",
          path: [3, 1, 0],
        },
      ],
      waiting: [],
    });
    expect(readMetroFile(body)).toBeNull();
    expect(readMetroFile(marked(body.replace(/\n/g, "\r\n")))).toEqual(
      readMetroFile(marked(body)),
    );
    // what the builder writes is automatic throughout
    const own = readMetroFile(formatMetroMap(graphFrom("a b c", "a>b a>c")));
    expect(own).toMatchObject({
      title: null,
      style: "nfcore",
      legend: "bottom",
    });
    expect(own?.lines.map((l) => [l.name, l.automatic])).toEqual([
      ["Main", true],
      ["To C", true],
    ]);
  });

  it("F-723 step 5 FI-52: unreadable directives count as absent and never throw", () => {
    const read = (body: string) => readMetroFile(marked(body));
    expect(
      read(
        [
          "%%metro style: neon",
          "%%metro legend: middle",
          "%%metro legend : none",
          "%%metro line: l 2 | Bad id | #4f7cff",
          "%%metro line: l3 | | #4f7cff",
          "%%metro line: l4 | Two fields",
          "%%metro line: l5 | Named | red",
          "%%metro line: l5 | Again | #4f7cff",
          "%%metro line: l6 | Short | #abc | dashed",
          "graph LR",
        ].join("\n"),
      ),
    ).toMatchObject({
      style: "nfcore",
      legend: "bottom",
      lines: [
        { id: "l5", name: "Named", colour: null },
        { id: "l6", name: "Short", colour: "#abc" },
      ],
    });
    expect(
      read("%%metro style: dark\n%%metro legend: br | canvas\n"),
    ).toMatchObject({ style: "nfcore", legend: "br" });
    expect(read("%%metro style: seqera-light\n")).toMatchObject({
      style: "seqera",
    });
    fc.assert(
      fc.property(
        fc.array(
          fc.oneof(
            fc.string(),
            fc.constantFrom(
              "%%metro line: main | Main | #4f7cff",
              "%%metro style:",
              "%%metro legend: 1,2",
              "graph LR",
              "a[A] -->|main| b[B]",
              "b -->|main| a",
              "a -->|main| a",
              "subgraph s",
              "end",
            ),
          ),
        ),
        (lines) => {
          expect(() => read(lines.join("\n"))).not.toThrow();
        },
      ),
    );
  });

  it("F-723 FI-52: waiting line settings are read beside the lines; malformed and unknown ones are ignored", () => {
    const body = [
      "%%metro line: main | Main | #4f7cff",
      "%% line settings: c | QC | #e7298a",
      "%% line settings: b |  | #a6761d",
      "%% line settings: nowhere | Gone | #a6761d",
      "%% line settings: c | only two",
      "%% line settings: c | a | b | #a6761d",
      "%% line settings: c | Bad | red",
      "%% line settings:",
      "graph LR",
      "    a[A]",
      "    b[B]",
      "    c[C]",
      "    a -->|main| b",
      "",
    ].join("\n");
    expect(readMetroFile(marked(body))?.waiting).toEqual([
      { station: 2, name: "QC", colour: "#e7298a" },
      { station: 1, name: "", colour: "#a6761d" },
    ]);
  });

  it("F-723 FI-52: one very long line is read in linear time", () => {
    const n = 100_000;
    const long = [
      `a[${" ".repeat(n)}x`,
      `a[x]${" ".repeat(n)}y`,
      `a -->${" ".repeat(n)}!`,
      `a[${"]".repeat(n)}x] --> b`,
      `a[${"(".repeat(n)}`,
      `a[${"---".repeat(n / 3)}!`,
      `a[${"--> ".repeat(n / 4)}!`,
      `a${" ".repeat(n)}x`,
      `subgraph s${" ".repeat(n)}[x`,
    ];
    for (const line of long) {
      const started = performance.now();
      readMetroFile(marked(`graph LR\n    ${line}\n`));
      expect(performance.now() - started, line.slice(0, 12)).toBeLessThan(500);
    }
    expect(
      readMetroFile(marked(`graph LR\n    a[${"]".repeat(n)}x] -->|main| b\n`))
        ?.stations,
    ).toHaveLength(2);
  });
});
