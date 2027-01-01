import { describe, expect, it } from "vitest";
import { stateFor } from "../edit/helpers";
import { BRANCHING, graphOf, proc } from "./project";

const ids = (g: ReturnType<typeof graphOf>) => g.stations.map((s) => s.id);
const edges = (g: ReturnType<typeof graphOf>) =>
  g.edges.map((e) => `${e.from}>${e.to}`);

describe("F-607 metro graph", () => {
  it("F-607 FI-50: stations are the entry workflow's process and workflow calls; chains, factories, code, params, take/emit and output nodes collapse into station-to-station edges", async () => {
    const state = await stateFor({ "main.nf": BRANCHING });
    const g = graphOf(state);
    expect(ids(g)).toEqual(["a", "b", "c", "d"]);
    expect(edges(g)).toEqual(["a>b", "a>c", "b>d"]);
    expect(g.sections).toEqual([]);
    expect(g.stations.map((s) => s.label)).toEqual(["A", "B", "C", "D"]);
  });

  it("F-607 FI-50: a call to a modelled named subworkflow becomes a subgraph section of its own calls; nested workflow calls stay single stations", async () => {
    const main = [
      proc("P"),
      proc("Q"),
      proc("R"),
      proc("S"),
      "workflow INNER {",
      "    take:",
      "    x",
      "    main:",
      "    s = S(x)",
      "    emit:",
      "    s",
      "}",
      "workflow PREP {",
      "    take:",
      "    reads",
      "    main:",
      "    p = P(reads)",
      "    q = Q(p)",
      "    i = INNER(q)",
      "    emit:",
      "    out = q",
      "}",
      "workflow {",
      "    prepared = PREP(channel.of(1))",
      "    R(prepared.out)",
      "}",
      "",
    ].join("\n");
    const g = graphOf(await stateFor({ "main.nf": main }));
    expect(g.sections).toEqual([{ id: "prep", label: "PREP" }]);
    expect(g.stations.map((s) => [s.id, s.section])).toEqual([
      ["p", "prep"],
      ["q", "prep"],
      ["inner", "prep"],
      ["r", null],
    ]);
    expect(edges(g)).toEqual(["p>q", "q>inner", "q>r"]);
  });

  it("F-607 FI-50: station and section ids are unique and match [a-zA-Z_][a-zA-Z0-9_]*; duplicate callees get _2", async () => {
    const main = [
      proc("A"),
      proc("A_B"),
      "workflow {",
      "    A()",
      "    A()",
      "    A_B()",
      "}",
      "",
    ].join("\n");
    const g = graphOf(await stateFor({ "main.nf": main }));
    expect(ids(g)).toEqual(["a", "a_2", "a_b"]);
    for (const s of g.stations)
      expect(s.id).toMatch(/^[a-zA-Z_][a-zA-Z0-9_]*$/);
    expect(new Set(ids(g)).size).toBe(g.stations.length);
  });

  it("F-607 FI-50: a cycle is broken deterministically", async () => {
    const main = [
      proc("A"),
      proc("B"),
      "workflow {",
      "    a = A(channel.of(1))",
      "    b = B(a)",
      "}",
      "",
    ].join("\n");
    const state = await stateFor({ "main.nf": main });
    const g = graphOf(state);
    // build a cyclic projection by hand: a second edge from B's output back to A's input
    const { createProjector } = await import("../../src/projection/project");
    const { metroGraph } = await import("../../src/metro/graph");
    const projector = createProjector(state.model, state.catalogue);
    const entry = projector.project("main.nf", null);
    if (!entry) throw new Error("no entry");
    const a = entry.nodes.find((n) => n.label === "A");
    const b = entry.nodes.find((n) => n.label === "B");
    if (!a || !b) throw new Error("nodes");
    const back = {
      ...(entry.edges[0] as (typeof entry.edges)[number]),
      id: "back",
      from: { node: b.id, port: "out" },
      to: { node: a.id, port: "$1" },
    };
    const cyclic = { ...entry, edges: [...entry.edges, back] };
    const once = metroGraph(cyclic, () => null, null);
    expect(edges(g)).toEqual(["a>b"]);
    expect(edges(once)).toEqual(["a>b"]);
    expect(metroGraph(cyclic, () => null, null)).toEqual(once);
  });
});

describe("F-727 metro graph", () => {
  const sub = (name: string, body: string[]): string[] => [
    `workflow ${name} {`,
    "    main:",
    ...body.map((l) => `    ${l}`),
    "}",
  ];

  it("F-727 FI-50: workflows that only wrap others are looked through, and stations carry their qualified names", async () => {
    const main = [
      proc("A"),
      proc("B"),
      ...sub("PREP", ["A(channel.of(1))"]),
      ...sub("RNASEQ", ["PREP()", "B(channel.of(1))"]),
      ...sub("NFCORE", ["RNASEQ()"]),
      "workflow {",
      "    NFCORE()",
      "}",
      "",
    ].join("\n");
    const g = graphOf(await stateFor({ "main.nf": main }));
    expect(g.sections).toEqual([{ id: "prep", label: "PREP" }]);
    expect(
      g.stations.map((s) => [s.id, s.section, s.process, s.whole]),
    ).toEqual([
      ["a", "prep", "NFCORE:RNASEQ:PREP:A", false],
      ["b", null, "NFCORE:RNASEQ:B", false],
    ]);
  });

  it("F-727 FI-50: above 40 stations each subworkflow is one station", async () => {
    const names = Array.from({ length: 41 }, (_, i) => `P${i}`);
    const main = [
      ...names.map(proc),
      proc("Z"),
      ...sub(
        "BIG",
        names.slice(0, 20).map((n) => `${n}(channel.of(1))`),
      ),
      ...sub(
        "OTHER",
        names.slice(20).map((n) => `${n}(channel.of(1))`),
      ),
      "workflow {",
      "    BIG()",
      "    OTHER()",
      "    Z(channel.of(1))",
      "}",
      "",
    ].join("\n");
    const g = graphOf(await stateFor({ "main.nf": main }));
    expect(g.sections).toEqual([]);
    expect(g.stations.map((s) => [s.id, s.whole])).toEqual([
      ["big", true],
      ["other", true],
      ["z", false],
    ]);
  });

  it("F-727 FI-50: a section between stations outside every section, which nf-metro can't place, is dropped and its stations stay", async () => {
    const main = [
      proc("A"),
      proc("B"),
      proc("C"),
      "workflow SUB {",
      "    take:",
      "    x",
      "    main:",
      "    b = B(x)",
      "    emit:",
      "    b = b",
      "}",
      "workflow {",
      "    C(SUB(A(channel.of(1))).b)",
      "}",
      "",
    ].join("\n");
    const g = graphOf(await stateFor({ "main.nf": main }));
    expect(edges(g)).toEqual(["a>b", "b>c"]);
    expect(g.sections).toEqual([]);
    expect(g.stations.every((s) => s.section === null)).toBe(true);
  });

  it("F-727 FI-50: an edge that a longer way round already implies is left out", async () => {
    const main = [
      proc("A"),
      proc("B"),
      proc("C"),
      "workflow {",
      "    a = A(channel.of(1))",
      "    b = B(a)",
      "    C(b.mix(a))",
      "}",
      "",
    ].join("\n");
    const g = graphOf(await stateFor({ "main.nf": main }));
    expect(edges(g)).toEqual(["a>b", "b>c"]);
  });
});
