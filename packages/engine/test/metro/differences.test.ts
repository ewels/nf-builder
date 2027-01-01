import { describe, expect, it } from "vitest";
import { metroDifferences, metroLinkValue } from "../../src/metro/differences";
import { formatMetroMap } from "../../src/metro/format";
import { metroMap } from "../../src/metro/generate";
import { createProjector } from "../../src/projection/project";
import { stateFor } from "../edit/helpers";
import { graphOf, proc } from "./project";

/** A → B → C, then D beside the subworkflow SUB (E → F). */
const MAIN = [
  ...["A", "B", "C", "D", "E", "F"].map(proc),
  "workflow SUB {",
  "    take:",
  "    x",
  "    main:",
  "    f = F(E(x))",
  "    emit:",
  "    f = f",
  "}",
  "workflow {",
  "    c = C(B(A(channel.of(1))))",
  "    D(c)",
  "    SUB(c)",
  "}",
  "",
].join("\n");

async function differences(lines: string[], main = MAIN) {
  const state = await stateFor({ "main.nf": main });
  const projector = createProjector(state.model, state.catalogue);
  const entry = projector.project("main.nf", null);
  if (!entry) throw new Error("no entry");
  return metroDifferences(lines.join("\n"), entry, (r) =>
    projector.project(r.path, r.workflow),
  );
}

const link = (station: string, pattern: string) =>
  `%%metro process: ${station} | ${pattern}`;
const ALL = [
  "graph LR",
  "    a[A]",
  "    b[B]",
  "    c[C]",
  "    d[D]",
  "    sub[SUB]",
];
const LINKS = [
  link("a", "^A$"),
  link("b", "^B$"),
  link("c", "^C$"),
  link("d", "^D$"),
  link("sub", "^SUB:"),
];
const added = (d: Awaited<ReturnType<typeof differences>>) =>
  d.added.map((a) => a.process);

describe("F-727 differences between the map and the workflow", () => {
  it("F-727 FI-52: building again leaves ignored processes out, draws through them, and differs in nothing", async () => {
    // B alone, and every process of SUB
    const state = await stateFor({
      "main.nf": MAIN,
      "assets/metro_map.mmd": [
        "%%metro process_ignore: ^B$",
        "%%metro process_ignore: ^sub:",
        "%%metro process_ignore: (",
        "graph LR",
        "",
      ].join("\n"),
    });
    const built = metroMap(state)?.text ?? "";
    expect(built).not.toMatch(/\b[bef]\b\[|subgraph/);
    expect(built).toMatch(/\ba -->\|\w+\| c\b/);
    expect(built).toContain("%%metro process_ignore: ^B$\n");
    const d = await differences(built.split("\n"));
    expect([d.added, d.removed, d.byName]).toEqual([[], [], []]);
  });

  it("F-727 FI-52: a map just built has none", async () => {
    const state = await stateFor({ "main.nf": MAIN });
    const d = await differences(formatMetroMap(graphOf(state)).split("\n"));
    expect([d.added, d.removed, d.byName]).toEqual([[], [], []]);
    expect(d.processes).toEqual(["A", "B", "C", "D", "SUB:E", "SUB:F"]);
    expect(d.stations.map((s) => s.id)).toEqual(["a", "b", "c", "d", "e", "f"]);
    expect(d.scope).toBeNull();
  });

  it("F-727 FI-52: processes no station shows are listed, a whole unshown workflow as one, with the nearest stations through what isn't on the map", async () => {
    const d = await differences([
      link("a", "^A$"),
      link("d", "^D$"),
      "graph LR",
      "    subgraph one [One]",
      "        a[A]",
      "    end",
      "    d[D]",
    ]);
    expect(d.added).toEqual([
      {
        process: "B",
        name: "B",
        pattern: "^B$",
        link: "^B$",
        processes: 1,
        from: ["a"],
        to: ["d"],
        section: "one",
      },
      {
        process: "C",
        name: "C",
        pattern: "^C$",
        link: "^C$",
        processes: 1,
        from: ["a"],
        to: ["d"],
        section: "one",
      },
      {
        process: "SUB",
        name: "SUB",
        pattern: "^SUB:",
        link: "^SUB:",
        processes: 2,
        from: ["a"],
        to: [],
        section: "one",
      },
    ]);
  });

  it("F-727 FI-52: a workflow with one process shown lists the others one by one; ignored processes aren't listed", async () => {
    const d = await differences([
      link("a", "^A$"),
      link("b", "SUB:E$"),
      "%%metro process_ignore: ^[bcd]$",
      "graph LR",
      "    a[A]",
      "    b[E]",
    ]);
    expect(added(d)).toEqual(["SUB:F"]);
    expect(d.added[0]).toMatchObject({ from: ["b"], to: [], section: null });
    const all = await differences([
      "%%metro process_ignore: ^SUB:",
      "%%metro process_ignore: ^(A|B|C)$",
      "graph LR",
      "    x[X]",
    ]);
    expect(added(all)).toEqual(["D"]);
    expect(all.added[0]).toMatchObject({ from: [], to: [], section: null });
  });

  it("F-727 FI-52: links that match nothing are reported by station, saying whether it has another; matching ignores case", async () => {
    const d = await differences([
      ...LINKS,
      link("a", "^GONE$"),
      link("b", "^b$"),
      link("c", "^C$"),
      link("missing", "^GONE$"),
      link("x", "OLD"),
      link("x", "OLDER"),
      ...ALL,
      '    x["An old step"]',
    ]);
    expect(d.removed).toEqual([
      {
        station: "a",
        label: "A",
        pattern: "^GONE$",
        only: false,
        written: true,
      },
      {
        station: "x",
        label: "An old step",
        pattern: "OLD",
        only: true,
        written: true,
      },
      {
        station: "x",
        label: "An old step",
        pattern: "OLDER",
        only: true,
        written: true,
      },
    ]);
    expect(d.added).toEqual([]);
  });

  it("F-727 FI-52: a pattern that can't be compiled, or is very long, matches nothing and isn't reported", async () => {
    const d = await differences([
      link("a", "(?x) A"),
      link("b", `B${"|B".repeat(600)}`),
      "%%metro process_ignore: (",
      ...ALL,
    ]);
    expect(d.removed).toEqual([]);
    expect(added(d)).toEqual(["A", "B", "C", "D", "SUB"]);
  });

  it.each([
    "(?i)^a$",
    "(?is)^a$",
    "^(?P<name>A)$",
    "(?P<x>a)|(?P=x)b",
    "\\AA\\Z",
    "(?i)\\Aa\\Z",
  ])(
    "F-727 FI-52: the Python form %s a map may use is read",
    async (pattern) => {
      const d = await differences([link("a", pattern), ...ALL]);
      expect(d.removed).toEqual([]);
      expect(added(d)).not.toContain("A");
      const ignoring = await differences([
        `%%metro process_ignore: ${pattern}`,
        ...ALL,
      ]);
      expect(added(ignoring)).not.toContain("A");
    },
  );

  it("F-727 FI-52: an escaped backslash before A or Z stays a literal", async () => {
    const d = await differences([link("a", "\\\\A"), ...ALL]);
    expect(d.removed.map((r) => r.station)).toEqual(["a"]);
  });

  it("F-727 FI-52: the processes the map leaves out on purpose are counted", async () => {
    expect((await differences([...LINKS, ...ALL])).ignored).toBe(0);
    const d = await differences([
      link("a", "^A$"),
      "%%metro process_ignore: ^(A|B|C|D)$",
      "%%metro process_ignore: ^SUB:",
      ...ALL,
    ]);
    // A is on the map, so it isn't one of them
    expect(d.ignored).toBe(5);
    expect(d.added).toEqual([]);
  });

  it("F-727 FI-52: under process_scope a link is the literal end of a name, and workflows inside it are listed by process", async () => {
    const main = [
      proc("A"),
      proc("B"),
      "workflow INNER {",
      "    main:",
      "    A(channel.of(1))",
      "    B(channel.of(1))",
      "}",
      "workflow OUTER {",
      "    main:",
      "    INNER()",
      "}",
      "workflow {",
      "    OUTER()",
      "}",
      "",
    ].join("\n");
    const d = await differences(
      [
        "%%metro process_scope: OUTER",
        link("a", "A"),
        link("x", "^A$"),
        "graph LR",
        "    a[A]",
        "    x[X]",
      ],
      main,
    );
    expect(d.scope).toBe("OUTER");
    // "^A$" is a literal under a scope, so it matches nothing
    expect(d.removed.map((r) => r.station)).toEqual(["x"]);
    expect(d.added).toMatchObject([
      {
        process: "OUTER:INNER:B",
        pattern: "^OUTER:INNER:B$",
        link: "INNER:B",
      },
    ]);
    expect(metroLinkValue("OUTER:INNER:B", "outer")).toBe("INNER:B");
    expect(metroLinkValue("OTHER:B", "OUTER")).toBeNull();
    expect(metroLinkValue("OTHER:B", null)).toBe("^OTHER:B$");
  });

  it("F-727 FI-52: with auto_process a station without a link shows the processes whose name starts with its id", async () => {
    const d = await differences([
      "%%metro auto_process: true",
      link("sub", "^SUB:"),
      ...ALL,
      "    _a[hidden]",
      "    z[Z]",
    ]);
    expect(d.added).toEqual([]);
    expect(d.removed).toEqual([
      {
        station: "z",
        label: "Z",
        pattern: "(?:^|:)z[^:]*$",
        only: true,
        written: false,
      },
    ]);
    expect(d.stations.map((s) => s.id)).not.toContain("_a");
  });

  it("F-727 FI-52: stations without a link are linked by a name that is exactly one process or workflow, in any node shape; files and blank labels aren't", async () => {
    const d = await differences([
      "%%metro file: d | FASTQ",
      "graph LR",
      "    a([A])",
      '    second[["b"]]',
      "    c[ ]",
      "    d[D]",
      '    s("S-u b")',
      "    nothing[Nothing]",
    ]);
    expect(d.byName).toEqual([
      { station: "a", pattern: "^A$" },
      { station: "second", pattern: "^B$" },
      { station: "s", pattern: "^SUB:" },
    ]);
    expect(d.stations.find((s) => s.id === "c")?.label).toBe("c");
    expect(d.stations.find((s) => s.id === "s")?.label).toBe("S-u b");
    // two stations for one process, or one for a workflow and one inside it, would show progress twice
    const twice = await differences([
      "graph LR",
      "    a[A]",
      "    a2[A]",
      "    sub[SUB]",
      "    e[E]",
    ]);
    expect(twice.byName).toEqual([]);
  });

  it("F-727 FI-52: a very long line is read without backtracking", async () => {
    const d = await differences([
      `%%metro process: a | ${"x".repeat(100_000)}`,
      `a${"[".repeat(100_000)}`,
      `a ${"-".repeat(100_000)}`,
    ]);
    expect(d.removed).toEqual([]);
  });
});
