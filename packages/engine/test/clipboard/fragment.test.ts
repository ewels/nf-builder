import type { GraphNode } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import {
  buildFragment,
  copyReason,
  summarise,
} from "../../src/clipboard/fragment";
import { EditRefusal } from "../../src/edit/refusal";
import { node, projection, stateFor } from "../edit/helpers";
import { caseFiles } from "./fixtures";

const request = (
  nodes: string[],
  positions: Record<string, { x: number; y: number }> = {},
) => ({ path: "main.nf", workflow: null, nodes, positions });
const VERSION = "26.10";

const refusal = (fn: () => unknown): EditRefusal => {
  try {
    fn();
  } catch (error) {
    if (error instanceof EditRefusal) return error;
    throw error;
  }
  throw new Error("expected a refusal");
};

describe("F-310 buildFragment", () => {
  it("F-310 UX-26: copying two connected calls carries both definition files, the edge by port id, and offsets", async () => {
    const state = await stateFor(caseFiles("f310-copy-source"));
    const make = node(state, "make").id;
    const size = node(state, "SIZE@1").id;
    const f = buildFragment(
      state,
      request([size, make], {
        [make]: { x: 100, y: 50 },
        [size]: { x: 400, y: 80 },
      }),
      VERSION,
    );
    expect(f.languageVersion).toBe(VERSION);
    expect(f.nodes.map((n) => [n.callee, n.kind, n.definition])).toEqual([
      ["MAKE", "process", "modules/local/make/main.nf"],
      ["SIZE", "process", "modules/local/size/main.nf"],
    ]);
    expect(f.nodes.map((n) => n.offset)).toEqual([
      { x: 0, y: 0 },
      { x: 300, y: 30 },
    ]);
    expect(f.edges).toHaveLength(1);
    expect(f.edges[0]?.from.node).toBe(make);
    expect(f.edges[0]?.to).toEqual({ node: size, port: "data" });
    expect(f.files.map((x) => x.path).sort()).toEqual([
      "modules/local/make/main.nf",
      "modules/local/size/main.nf",
    ]);
    expect(f.files.find((x) => x.path.includes("make"))?.text).toBe(
      caseFiles("f310-copy-source")["modules/local/make/main.nf"],
    );
    expect(summarise(f)).toEqual({
      nodes: 2,
      connections: 1,
      labels: ["MAKE", "SIZE"],
      languageVersion: VERSION,
      widened: [],
    });
    expect(structuredClone(f)).toEqual(f);
  });

  it("F-310: edges to unselected nodes are dropped", async () => {
    const state = await stateFor(caseFiles("f310-copy-source"));
    const f = buildFragment(
      state,
      request([node(state, "SIZE@1").id]),
      VERSION,
    );
    expect(f.edges).toEqual([]);
    expect(f.nodes).toHaveLength(1);
    expect(f.files.map((x) => x.path)).toEqual(["modules/local/size/main.nf"]);
  });

  it("F-310: a definition at modules/main.nf or modules/local/main.nf doesn't copy its parent directory", async () => {
    for (const path of ["modules/main.nf", "modules/local/main.nf"]) {
      const dir = path.slice(0, path.lastIndexOf("/") + 1);
      const state = await stateFor({
        "main.nf": `include { P } from './${path}'\n\nworkflow {\n    P()\n}\n`,
        [path]: "process P {\n    script:\n    'p'\n}\n",
        [`${dir}neighbour.nf`]: "process N {\n    script:\n    'n'\n}\n",
        "modules/local/q/main.nf": "process Q {\n    script:\n    'q'\n}\n",
      });
      const f = buildFragment(state, request([node(state, "P@1").id]), VERSION);
      expect(f.files.map((x) => x.path)).toEqual([path]);
    }
  });

  it("F-310: transitive local includes and the module directory come along", async () => {
    const state = await stateFor({
      "main.nf":
        "include { P } from './modules/local/p/main.nf'\n\nworkflow {\n    P()\n}\n",
      "modules/local/p/main.nf":
        "include { helper } from '../../../lib.nf'\n\nprocess P {\n    script:\n    'p'\n}\n",
      "modules/local/p/meta.yml": "name: p\n",
      "modules/local/p/templates/t.sh": "echo\n",
      "modules/local/other/main.nf": "process O {\n    script:\n    'o'\n}\n",
      "lib.nf":
        "include { more } from './more.nf'\n\nprocess helper {\n    script:\n    'h'\n}\n",
      "more.nf": "process more {\n    script:\n    'm'\n}\n",
    });
    const f = buildFragment(state, request([node(state, "P@1").id]), VERSION);
    expect(f.files.map((x) => x.path).sort()).toEqual([
      "lib.nf",
      "modules/local/p/main.nf",
      "modules/local/p/meta.yml",
      "modules/local/p/templates/t.sh",
      "more.nf",
    ]);
  });

  it("F-315: take, emit, params and output nodes refuse naming the node; copyReason gives the same text", async () => {
    const state = await stateFor({
      ...caseFiles("f315-copy-source"),
      "sub.nf":
        "workflow W {\n    take:\n    x\n\n    main:\n    y = x.map { v -> v }\n\n    emit:\n    y\n}\n",
    });
    const entryNodes = projection(state).nodes;
    const subNodes = projection(state, "sub.nf", "W").nodes;
    const cases = [
      { nodes: entryNodes, kind: "params", workflow: null, path: "main.nf" },
      { nodes: entryNodes, kind: "output", workflow: null, path: "main.nf" },
      { nodes: subNodes, kind: "take", workflow: "W", path: "sub.nf" },
      { nodes: subNodes, kind: "emit", workflow: "W", path: "sub.nf" },
    ];
    for (const c of cases) {
      const n = c.nodes.find((x) => x.kind === c.kind);
      expect(n, c.kind).toBeDefined();
      const keep = c.nodes.find(
        (x) => x.kind === "chain" || x.kind === "factory",
      );
      const r = refusal(() =>
        buildFragment(
          state,
          {
            path: c.path,
            workflow: c.workflow,
            nodes: [keep?.id ?? "", n?.id ?? ""],
            positions: {},
          },
          VERSION,
        ),
      );
      expect(r.code).toBe("invalid");
      expect(r.message, c.kind).toContain("can't be copied");
      expect(r.message).toContain(n?.label as string);
      expect(r.message).toBe(copyReason(n as GraphNode));
    }
    expect(
      refusal(() => buildFragment(state, request([]), VERSION)).message,
    ).toContain("Select");
  });

  it("F-315 UX-26: a factory, its chain and the call it feeds copy as statement units with their offsets and internal reads", async () => {
    const state = await stateFor(caseFiles("f315-copy-source"));
    const factory = node(state, "greetings").id;
    const chain = node(state, "upper").id;
    const call = node(state, "greeting_file").id;
    const f = buildFragment(
      state,
      request([call, chain, factory], {
        [factory]: { x: 100, y: 50 },
        [chain]: { x: 350, y: 50 },
        [call]: { x: 600, y: 80 },
      }),
      VERSION,
    );
    expect(f.statements.map((s) => s.binds)).toEqual([
      ["greetings"],
      ["upper"],
      ["greeting_file"],
    ]);
    expect(f.statements.map((s) => s.text)).toEqual([
      "greetings = channel.of(params.greeting)",
      "upper = greetings.map { g -> g.toUpperCase() }",
      "greeting_file = SAY_HELLO(upper)",
    ]);
    expect(f.statements.flatMap((s) => s.nodes.map((n) => n.offset))).toEqual([
      { x: 0, y: 0 },
      { x: 250, y: 0 },
      { x: 500, y: 30 },
    ]);
    const [first, second, third] = f.statements;
    const at = (s: string, text: string) => s.indexOf(text);
    expect(first?.writes).toEqual([{ start: 0, end: 9, name: "greetings" }]);
    expect(first?.reads.map((r) => [r.name, r.class, r.property])).toEqual([
      ["params", "params", "greeting"],
    ]);
    expect(second?.reads).toEqual([
      {
        name: "greetings",
        class: "internal",
        property: null,
        start: at(second?.text ?? "", "greetings"),
        end: at(second?.text ?? "", "greetings") + 9,
      },
    ]);
    expect(third?.reads.map((r) => [r.name, r.class])).toEqual([
      ["upper", "internal"],
    ]);
    expect(third?.callees.map((c) => [c.name, c.declared])).toEqual([
      ["SAY_HELLO", "SAY_HELLO"],
    ]);
    expect(third?.assignment).toEqual({
      start: 0,
      end: "greeting_file = ".length,
    });
    expect(f.nodes.map((n) => [n.callee, n.definition])).toEqual([
      ["SAY_HELLO", "modules/local/say_hello/main.nf"],
    ]);
    expect(f.edges).toHaveLength(2);
    expect(f.files.map((x) => x.path)).toContain(
      "modules/local/say_hello/main.nf",
    );
    expect(summarise(f)).toMatchObject({ nodes: 3, connections: 2 });
    expect(structuredClone(f)).toEqual(f);
  });

  it("F-315: selecting only the chain of `ch = channel.of(1).map { … }` copies the whole statement and counts both nodes", async () => {
    const state = await stateFor({
      "main.nf":
        "workflow {\n    ch = channel.of(1).map { n -> n + 1 }\n    ch.view()\n}\n",
    });
    const chain = projection(state).nodes.find(
      (n) => n.kind === "chain" && n.label.includes("map"),
    );
    const f = buildFragment(state, request([chain?.id ?? ""]), VERSION);
    expect(f.statements).toHaveLength(1);
    expect(f.statements[0]?.nodes).toHaveLength(2);
    expect(f.statements[0]?.text).toBe("ch = channel.of(1).map { n -> n + 1 }");
    expect(summarise(f).nodes).toBe(2);
    expect(f.widened).toEqual(["ch"]);
  });

  it("F-315 UX-26: a code node's reads are classed: names the source workflow binds are external, builtins are left alone", async () => {
    const state = await stateFor(caseFiles("f315-copy-source"));
    const code = projection(state).nodes.find((n) => n.kind === "code");
    expect(code?.label).toContain("log.info");
    const f = buildFragment(state, request([code?.id ?? ""]), VERSION);
    expect(f.statements).toHaveLength(1);
    expect(f.statements[0]?.reads.map((r) => [r.name, r.class])).toEqual([
      ["upper", "external"],
      ["greetings", "external"],
    ]);
    expect(f.nodes).toEqual([]);
    expect(f.edges).toEqual([]);
  });

  it("F-315: an argument fed from outside the selection is cleared in the statement, and its reads are dropped", async () => {
    const state = await stateFor(caseFiles("f315-copy-source"));
    const call = node(state, "greeting_file").id;
    const factory = node(state, "greetings").id;
    const f = buildFragment(state, request([call, factory]), VERSION);
    const third = f.statements.find((s) => s.binds[0] === "greeting_file");
    expect(third?.reads).toEqual([]);
    expect(third?.clearedArguments).toEqual([
      {
        start: "greeting_file = SAY_HELLO(".length,
        end: "greeting_file = SAY_HELLO(upper".length,
        text: "",
      },
    ]);
  });

  it("F-315: a calls-only selection gives the F-310 fragment unchanged", async () => {
    const state = await stateFor(caseFiles("f310-copy-source"));
    const make = node(state, "make").id;
    const size = node(state, "SIZE@1").id;
    const f = buildFragment(state, request([make, size]), VERSION);
    expect(f.statements).toEqual([]);
    expect(f.widened).toEqual([]);
    expect(f.edges).toHaveLength(1);
    expect(f.nodes.map((n) => n.callee)).toEqual(["MAKE", "SIZE"]);
  });

  it("F-310: a callee that isn't a project file (plugin, unresolved) refuses", async () => {
    const state = await stateFor({
      "main.nf":
        "include { MISSING } from './nope.nf'\n\nworkflow {\n    MISSING()\n}\n",
    });
    const n = projection(state).nodes.find((x) => x.kind === "call");
    expect(
      refusal(() => buildFragment(state, request([n?.id ?? ""]), VERSION))
        .message,
    ).toContain("MISSING");
  });

  it("F-310 IO-12: a file over 1 MB refuses", async () => {
    const files = caseFiles("f310-copy-source");
    files["modules/local/make/main.nf"] =
      `${files["modules/local/make/main.nf"]}\n// ${"x".repeat(1_000_001)}\n`;
    const state = await stateFor(files);
    const r = refusal(() =>
      buildFragment(state, request([node(state, "make").id]), VERSION),
    );
    expect(r.message).toContain("1 MB");
    expect(r.message).toContain("modules/local/make/main.nf");
  });

  it("F-310 ADR-0039: a definition in the workflow's own file is marked inline", async () => {
    const state = await stateFor({
      "main.nf":
        "process P {\n    script:\n    'p'\n}\n\nworkflow {\n    P()\n}\n",
    });
    const f = buildFragment(state, request([node(state, "P@1").id]), VERSION);
    expect(f.nodes[0]?.inline).toBe(true);
    expect(f.files).toEqual([]);
  });
});

describe("F-315 copy refuses calls it can't carry", () => {
  it("F-315 UX-26: a chain whose statement calls an unresolved include is refused naming the callee, not crashed on", async () => {
    const state = await stateFor({
      "main.nf":
        "include { P } from './missing.nf'\n\nworkflow {\n    ch = channel.of(1)\n    r = P(ch).map { x -> x }\n    r.view()\n}\n",
    });
    const chain = projection(state).nodes.find(
      (n) => n.kind === "chain" && n.label.includes("map"),
    );
    const r = refusal(() =>
      buildFragment(state, request([chain?.id ?? ""]), VERSION),
    );
    expect(r.code).toBe("invalid");
    expect(r.message).toContain("P can't be copied");
  });
});
