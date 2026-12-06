import type {
  Callee,
  FlowType,
  GraphEdge,
  GraphNode,
  Port,
  Projection,
  WorkflowRef,
} from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { CANVAS_METRICS, canvasView, nodeTitle, portY } from "../../src/canvas";

const range = {
  start: 0,
  end: 0,
  line: 1,
  column: 1,
  endLine: 1,
  endColumn: 1,
};
const ref: WorkflowRef = {
  path: "main.nf",
  name: null,
  modelled: true,
  typed: true,
  range,
};
const flow = (
  dataflow: FlowType["dataflow"],
  name: string | null = "Path",
): FlowType => ({
  dataflow,
  element: name === null ? null : { name, args: [], nullable: false },
});
const port = (id: string, type: FlowType | null = null): Port => ({
  id,
  label: id,
  type,
  argument: null,
  argumentType: null,
});
const base = (id: string, label: string, inputs: Port[], outputs: Port[]) => ({
  id,
  label,
  inputs,
  outputs,
  range,
  guards: [],
});
const callee = (over: Partial<Callee> = {}): Callee => ({
  name: "P",
  kind: "process",
  status: "modelled",
  typed: false,
  path: "p.nf",
  module: null,
  ...over,
});
const call = (id: string, c: Partial<Callee>, inputs = 1, outputs = 1) =>
  ({
    ...base(
      id,
      c.name ?? "P",
      Array.from({ length: inputs }, (_, i) => port(`in${i}`)),
      Array.from({ length: outputs }, (_, i) => port(`out${i}`)),
    ),
    kind: "call",
    callee: callee(c),
  }) as GraphNode;
const projection = (
  nodes: GraphNode[],
  edges: GraphEdge[] = [],
): Projection => ({ workflow: ref, nodes, edges, statements: [] });
const edge = (
  from: [string, string],
  to: [string, string],
  type: FlowType,
  variable: string | null,
): GraphEdge => ({
  id: `${from[0]}[${from[1]}] -> ${to[0]}[${to[1]}]`,
  from: { node: from[0], port: from[1] },
  to: { node: to[0], port: to[1] },
  type,
  variable,
  direct: true,
});
const one = (n: GraphNode, portLabels = true) => {
  const node = canvasView(projection([n]), { portLabels }).nodes[0];
  if (node === undefined) throw new Error("no node");
  return node;
};

describe("F-205 canvas view", () => {
  it("F-205 UX-21 UX-22: each node kind and callee variant maps to its appearance, shape, title and subtitle", () => {
    const rows: [GraphNode, string, string, string, string | null][] = [
      [call("a", { kind: "process" }), "process", "card", "P", "process"],
      [call("a", { kind: "agent" }), "agent", "card", "P", "agent"],
      [call("a", { kind: "workflow" }), "workflow", "card", "P", "workflow"],
      [call("a", { kind: "pipeline" }), "workflow", "card", "P", "pipeline"],
      [
        {
          ...base("c", ".flatMap.collect", [port("in")], [port("out")]),
          kind: "chain",
          steps: [
            { operator: "flatMap", range, known: true },
            { operator: "collect", range, known: true },
          ],
        },
        "chain",
        "pill",
        "flatMap → collect",
        null,
      ],
      [
        {
          ...base("f", "channel.of", [], [port("out")]),
          kind: "factory",
          namespace: "channel",
          factory: "of",
        },
        "factory",
        "card",
        "channel.of",
        "channel factory",
      ],
      [
        { ...base("p", "params", [], [port("x")]), kind: "params" },
        "params",
        "card",
        "params",
        "pipeline inputs",
      ],
      [
        { ...base("o", "output", [port("x")], []), kind: "output" },
        "output",
        "card",
        "output",
        "publish",
      ],
      [
        {
          ...base("t", "reads", [], [port("out")]),
          kind: "take",
          name: "reads",
        },
        "take",
        "pill",
        "reads",
        "take",
      ],
      [
        { ...base("e", "bam", [port("in")], []), kind: "emit", name: "bam" },
        "emit",
        "pill",
        "bam",
        "emit",
      ],
      [
        {
          ...base("k", "log.info 'x'", [], []),
          kind: "code",
          text: "log.info 'x'\nmore",
        },
        "code",
        "card",
        "log.info 'x'",
        "code",
      ],
    ];
    for (const [node, appearance, shape, title, subtitle] of rows) {
      const v = one(node);
      expect([v.appearance, v.shape, v.title, v.subtitle], node.kind).toEqual([
        appearance,
        shape,
        title,
        subtitle,
      ]);
      expect(v.kind).toBe(node.kind);
    }
  });

  it("F-708 UX-21 UX-22: each look carries a kind word and a note for the header strip", () => {
    const chain = {
      ...base("c", ".map", [port("in")], [port("out")]),
      kind: "chain",
      steps: [{ operator: "map", range, known: true }],
    } as GraphNode;
    const rows: [GraphNode, string, string | null][] = [
      [call("a", { kind: "process" }), "process", null],
      [call("a", { kind: "agent" }), "agent", null],
      [call("a", { kind: "workflow" }), "workflow", null],
      [call("a", { kind: "pipeline" }), "pipeline", null],
      [call("a", { module: "nf-core/fastqc" }), "module", "nf-core/fastqc"],
      [
        call("a", { kind: "workflow", module: "nf-core/sub" }),
        "workflow",
        "nf-core/sub",
      ],
      [
        call("a", { status: "unparsed", typed: null }),
        "call",
        "could not be parsed",
      ],
      [
        call("a", { status: "unresolved", kind: null, typed: null }),
        "call",
        "not found",
      ],
      [chain, "operator", null],
      [
        {
          ...base("f", "channel.of", [], [port("out")]),
          kind: "factory",
          namespace: "channel",
          factory: "of",
        } as GraphNode,
        "factory",
        null,
      ],
      [
        { ...base("p", "params", [], [port("x")]), kind: "params" },
        "params",
        null,
      ],
      [
        { ...base("o", "output", [port("x")], []), kind: "output" },
        "output",
        null,
      ],
      [
        {
          ...base("t", "reads", [], [port("out")]),
          kind: "take",
          name: "reads",
        },
        "take",
        null,
      ],
      [
        { ...base("e", "bam", [port("in")], []), kind: "emit", name: "bam" },
        "emit",
        null,
      ],
      [{ ...base("k", "x", [], []), kind: "code", text: "x" }, "code", null],
    ];
    for (const [node, kindWord, note] of rows) {
      const v = one(node);
      expect([v.kindWord, v.note], `${node.kind} ${kindWord}`).toEqual([
        kindWord,
        note,
      ]);
    }
  });

  it("F-708 UX-24 QA-12: a port carries its dataflow, and a missing type is unknown", () => {
    const v = one({
      ...base(
        "a",
        "P",
        [port("c", flow("channel")), port("n")],
        [port("v", flow("value")), port("p", flow("plain"))],
      ),
      kind: "call",
      callee: callee(),
    } as GraphNode);
    expect(v.inputs.map((p) => p.dataflow)).toEqual(["channel", "unknown"]);
    expect(v.outputs.map((p) => p.dataflow)).toEqual(["value", "plain"]);
  });

  it("F-307 UX-22 UX-50: opens is true for resolved workflow and pipeline calls only", () => {
    const rows: [Partial<Callee>, boolean][] = [
      [{ kind: "workflow" }, true],
      [{ kind: "pipeline" }, true],
      [{ kind: "process" }, false],
      [{ kind: "agent" }, false],
      [{ kind: "workflow", status: "unparsed" }, false],
      [{ kind: "workflow", status: "unresolved", path: null }, false],
    ];
    for (const [c, opens] of rows)
      expect(one(call("a", c)).opens, JSON.stringify(c)).toBe(opens);
    const factory = {
      ...base("f", "channel.of", [], [port("out")]),
      kind: "factory",
      namespace: "channel",
      factory: "of",
    } as GraphNode;
    expect(one(factory).opens).toBe(false);
  });

  it("F-205 UX-22: a registry callee's subtitle is its module name", () => {
    const v = one(call("a", { module: "nf-core/fastqc" }));
    expect([v.appearance, v.subtitle]).toEqual(["module", "nf-core/fastqc"]);
    const w = one(call("a", { kind: "workflow", module: "nf-core/sub" }));
    expect([w.appearance, w.subtitle]).toEqual(["workflow", "nf-core/sub"]);
  });

  it("F-205 UX-22: unparsed and unresolved callees draw as unparsed, subtitled 'could not be parsed' and 'not found'", () => {
    const u = one(call("a", { status: "unparsed", typed: null }));
    expect([u.appearance, u.subtitle]).toEqual([
      "unparsed",
      "could not be parsed",
    ]);
    const r = one(call("a", { status: "unresolved", kind: null, typed: null }));
    expect([r.appearance, r.subtitle]).toEqual(["unparsed", "not found"]);
  });

  it("F-205 UX-23 ADR-0007: only a call whose callee is typed carries the typed badge", () => {
    expect(one(call("a", { typed: true })).badge).toBe("typed");
    expect(one(call("a", { typed: true, kind: "workflow" })).badge).toBe(
      "typed",
    );
    expect(one(call("a", { typed: false })).badge).toBeNull();
    expect(one(call("a", { typed: null })).badge).toBeNull();
    expect(
      one({ ...base("p", "params", [], []), kind: "params" }).badge,
    ).toBeNull();
  });

  it("F-205 UX-22 ADR-0008: a chain's title lists its operators joined by arrows", () => {
    const v = one({
      ...base("c", ".map.collect", [port("in")], [port("out")]),
      kind: "chain",
      steps: [
        { operator: "map", range, known: true },
        { operator: "collect", range, known: true },
      ],
    });
    expect(v.title).toBe("map → collect");
  });

  it("F-205 UX-21: a take or emit pill is wide enough for its prefix as well as its name", () => {
    const m = CANVAS_METRICS;
    const take = one({
      ...base("t", "read_pairs_ch", [], [port("out")]),
      kind: "take",
      name: "read_pairs_ch",
    });
    const chain = one({
      ...base("c", ".map", [port("in")], [port("out")]),
      kind: "chain",
      steps: [{ operator: "map", range, known: true }],
    });
    expect(m.pillPrefixWidth).toBeGreaterThan(0);
    expect(take.width).toBe(
      "read_pairs_ch".length * m.pillCharWidth +
        m.pillPadding +
        m.pillPrefixWidth,
    );
    // the chain pill carries its kind word "operator", wider than take and emit
    expect(chain.width).toBe(
      Math.max(
        m.pillMinWidth,
        "map".length * m.pillCharWidth +
          m.pillPadding +
          Math.max(
            m.pillPrefixWidth,
            "operator".length * m.kindCharWidth + m.kindGap,
          ) +
          m.pillToggleWidth,
      ),
    );
    const long = one({
      ...base("e", "x", [port("in")], []),
      kind: "emit",
      name: "x".repeat(100),
    });
    expect(long.width).toBe(m.pillMaxWidth);
  });

  it("F-205 UX-24 LA-28: edge dataflow comes from the type; null is unknown", () => {
    const nodes = [call("a", {}), call("b", {})];
    const types: [FlowType, string][] = [
      [flow("channel"), "channel"],
      [flow("value"), "value"],
      [flow("plain"), "plain"],
      [flow(null, null), "unknown"],
    ];
    for (const [type, expected] of types) {
      const v = canvasView(
        projection(nodes, [edge(["a", "out0"], ["b", "in0"], type, "x")]),
        { portLabels: true },
      );
      expect(v.edges[0]?.dataflow).toBe(expected);
    }
  });

  it("F-205 UX-24: the tooltip is the formatted type and the variable, or the source node and port", () => {
    const nodes = [call("a", { name: "SRC" }), call("b", {})];
    const tip = (type: FlowType, variable: string | null) =>
      canvasView(
        projection(nodes, [edge(["a", "out0"], ["b", "in0"], type, variable)]),
        { portLabels: true },
      ).edges[0]?.tooltip;
    expect(tip(flow("value"), "params.fasta")).toBe(
      "Value<Path> · params.fasta",
    );
    expect(tip(flow("channel"), "ch")).toBe("Channel<Path> · ch");
    expect(tip(flow("plain"), null)).toBe("Path · SRC out0");
    expect(tip(flow(null, null), null)).toBe("Unknown type · SRC out0");
  });

  it("F-205 UX-21: without port labels every port is kept and nodes are shorter", () => {
    const n = call("a", {}, 3, 2);
    const on = one(n, true);
    const off = one(n, false);
    expect(off.inputs).toEqual(on.inputs);
    expect(off.outputs).toEqual(on.outputs);
    expect(on.inputs.map((p) => p.id)).toEqual(["in0", "in1", "in2"]);
    expect(off.rowHeight).toBeLessThan(on.rowHeight);
    expect(off.height).toBeLessThan(on.height);
    expect(off.width).toBe(on.width);
  });

  it("F-205 UX-21: port types are formatted, null when unknown, and the aria label counts ports", () => {
    const n = {
      ...base("a", "P", [port("i", flow("channel"))], [port("o")]),
      kind: "call",
      callee: callee({ typed: true }),
    } as GraphNode;
    const v = one(n);
    expect(v.inputs[0]?.type).toBe("Channel<Path>");
    expect(v.outputs[0]?.type).toBeNull();
    expect(v.ariaLabel).toBe("P, process, typed, 1 input, 1 output");
  });

  it("F-205 AR-11 AR-31: view ids are projection keys, edges reference existing ports, and the view survives structuredClone", () => {
    const nodes = [call("a", {}, 1, 1), call("b", {}, 1, 1)];
    const p = projection(nodes, [
      edge(["a", "out0"], ["b", "in0"], flow("channel"), "x"),
    ]);
    const v = canvasView(p, { portLabels: true });
    expect(v.nodes.map((n) => n.id)).toEqual(["a", "b"]);
    for (const e of v.edges) {
      const s = v.nodes.find((n) => n.id === e.source);
      const t = v.nodes.find((n) => n.id === e.target);
      expect(s?.outputs.map((x) => x.id)).toContain(e.sourcePort);
      expect(t?.inputs.map((x) => x.id)).toContain(e.targetPort);
    }
    expect(structuredClone(v)).toEqual(v);
  });

  it("F-206 F-205: nodeTitle equals each canvas node's title", () => {
    const nodes: GraphNode[] = [
      call("a", { name: "ALIGN" }),
      call("u", { status: "unparsed" }),
      {
        ...base("c", ".map.collect", [port("in")], [port("out")]),
        kind: "chain",
        steps: [
          { operator: "map", range, known: true },
          { operator: "collect", range, known: true },
        ],
      },
      { ...base("p", "params", [], [port("x")]), kind: "params" },
      { ...base("o", "output", [port("x")], []), kind: "output" },
      { ...base("t", "reads", [], [port("out")]), kind: "take", name: "reads" },
      {
        ...base("k", "log.info 'x'", [], []),
        kind: "code",
        text: "log.info 'x'",
      },
    ];
    const view = canvasView(projection(nodes), { portLabels: true });
    for (const node of nodes)
      expect(nodeTitle(node), node.id).toBe(
        view.nodes.find((n) => n.id === node.id)?.title,
      );
  });

  describe("F-308 UX-28 expanded chains", () => {
    const chain = (): GraphNode => ({
      ...base(
        "c",
        ".map.filter.collect",
        [port("in"), port("2:1"), port("params.x")],
        [port("out")],
      ),
      kind: "chain",
      steps: [
        { operator: "map", range, known: true },
        { operator: "filter", range, known: true },
        { operator: "collect", range, known: true },
      ],
    });
    const viewOf = (expanded?: ReadonlySet<string>) => {
      const node = canvasView(projection([chain()]), {
        portLabels: true,
        ...(expanded ? { expanded } : {}),
      }).nodes[0];
      if (!node) throw new Error("no node");
      return node;
    };

    it("F-308 UX-28: an expanded chain is a card with a row per step and the same port ids", () => {
      const collapsed = viewOf();
      const expanded = viewOf(new Set(["c"]));
      expect(collapsed.shape).toBe("pill");
      expect(collapsed.expanded).toBe(false);
      expect(expanded.shape).toBe("card");
      expect(expanded.appearance).toBe("chain");
      expect(expanded.expanded).toBe(true);
      expect(expanded.height).toBe(
        CANVAS_METRICS.headerHeight +
          3 * CANVAS_METRICS.rowHeight +
          CANVAS_METRICS.portsPadding +
          CANVAS_METRICS.cardBorder,
      );
      expect(expanded.rowHeight).toBe(CANVAS_METRICS.rowHeight);
      // the same handles, in the same order
      expect(expanded.inputs.map((p) => p.id)).toEqual(
        collapsed.inputs.map((p) => p.id),
      );
      expect(expanded.outputs.map((p) => p.id)).toEqual(["out"]);
      // a row per step, with the ports on it: `in` and other reads on the first, `out` on the last
      expect(expanded.steps).toEqual([
        { operator: "map", ports: ["in", "params.x"] },
        { operator: "filter", ports: ["2:1"] },
        { operator: "collect", ports: ["out"] },
      ]);
      const rows = Object.fromEntries(
        [...expanded.inputs, ...expanded.outputs].map((p) => [p.id, p.row]),
      );
      expect(rows).toEqual({ in: 0, "2:1": 1, "params.x": 0, out: 2 });
      // a collapsed chain still lists its steps, so the page can offer the toggle
      expect(collapsed.steps?.map((s) => s.operator)).toEqual([
        "map",
        "filter",
        "collect",
      ]);
      expect(collapsed.inputs.every((p) => p.row === undefined)).toBe(true);
    });

    it("F-308 UX-28: a chain pill leaves room for its button, so a short title isn't truncated", () => {
      const m = CANVAS_METRICS;
      const join = one({
        ...base("c", ".join", [port("in")], [port("out")]),
        kind: "chain",
        steps: [{ operator: "join", range, known: true }],
      });
      expect(join.width).toBe(
        "join".length * m.pillCharWidth +
          m.pillPadding +
          Math.max(
            m.pillPrefixWidth,
            "operator".length * m.kindCharWidth + m.kindGap,
          ) +
          m.pillToggleWidth,
      );
    });

    it("F-308 UX-28: portY puts an expanded chain's port on its step's row", () => {
      const expanded = viewOf(new Set(["c"]));
      const out = expanded.outputs[0];
      expect(portY(expanded, 0, out?.row)).toBe(
        CANVAS_METRICS.headerHeight +
          2 * CANVAS_METRICS.rowHeight +
          CANVAS_METRICS.rowHeight / 2,
      );
    });

    it("F-308 UX-28: only a chain expands, and an unlisted id changes nothing", () => {
      const node = canvasView(projection([call("a", { kind: "process" })]), {
        portLabels: true,
        expanded: new Set(["a", "c"]),
      }).nodes[0];
      expect(node?.expanded).toBe(false);
      expect(node?.steps).toBeUndefined();
      expect(viewOf(new Set(["other"])).shape).toBe("pill");
    });

    it("F-308: an expanded chain is as tall in compact mode, so its step names stay readable", () => {
      const node = canvasView(projection([chain()]), {
        portLabels: false,
        expanded: new Set(["c"]),
      }).nodes[0];
      expect(node?.rowHeight).toBe(CANVAS_METRICS.rowHeight);
    });
  });
});

describe("F-713 ADR-0103 UX-21 canvas metrics", () => {
  it("F-713 ADR-0103 UX-21: cards are 220 px; height = headerHeight + rows×22 + portsPadding + the card's 2 px border", () => {
    const m = CANVAS_METRICS;
    expect(m.cardWidth).toBe(220);
    expect(m.rowHeight).toBe(22);
    expect(m.stripHeight).toBe(33);
    expect(m.portsPadding).toBe(6);
    expect(m.headerHeight).toBe(39);
    expect(m.cardBorder).toBe(2);
    const node = canvasView(
      projection([call("a", { kind: "process" }, 2, 1)]),
      { portLabels: true },
    ).nodes[0];
    expect(node?.width).toBe(220);
    expect(node?.height).toBe(39 + 2 * 22 + 6 + 2);
    const bare = canvasView(
      projection([call("a", { kind: "process" }, 0, 0)]),
      {
        portLabels: true,
      },
    ).nodes[0];
    expect(bare?.height).toBe(39 + 2);
  });
});
