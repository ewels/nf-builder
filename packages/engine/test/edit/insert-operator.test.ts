import type { EditCommand, PortRef } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { applyPatches } from "../../src/edit/patches";
import {
  accepted,
  commit,
  node,
  port,
  projection,
  refused,
  stateFor,
  texts,
} from "./helpers";

const target = { path: "main.nf", workflow: null };

const COUNT = `process COUNT {
    input:
    greeting: Path

    output:
    file('count.txt')

    script:
    """
    echo 1 > count.txt
    """
}
`;

const source = (body: string) =>
  `nextflow.enable.types = true\n\n${COUNT}\nworkflow {\n    main:\n${body}}\n`;

const insert = (to: PortRef, operator: string): EditCommand => ({
  kind: "insertOperator",
  target,
  to,
  operator,
});

describe("F-308 InsertOperator", () => {
  it("F-308 step 1 UX-15: filter on a variable edge writes COUNT(greetings.filter { v -> v != null })", async () => {
    const state = await stateFor({
      "main.nf": source(
        "    greetings = channel.fromPath('*.txt')\n    COUNT(greetings)\n",
      ),
    });
    const r = accepted(
      state,
      insert(port(state, "COUNT@1", "greeting"), "filter"),
    );
    expect(r.patches).toHaveLength(1);
    expect(r.files[0]?.text).toContain(
      "COUNT(greetings.filter { v -> v != null })",
    );
    commit(state, r);
    const chain = node(state, ".filter@1");
    expect(
      chain.kind === "chain" && chain.steps.map((s) => s.operator),
    ).toEqual(["filter"]);
    expect(
      projection(state).edges.some(
        (e) => e.from.node === chain.id && e.to.node.endsWith("/COUNT@1"),
      ),
    ).toBe(true);
    expect(state.model.diagnostics()).toEqual([]);
  });

  it("F-308 ADR-0008: into a chain's receiver it prepends and the chain stays one node; out of an inline chain it appends", async () => {
    const state = await stateFor({
      "main.nf": source(
        "    ch = channel.fromPath('*.txt')\n    ch.map { v -> v }.view()\n    COUNT(ch.unique())\n",
      ),
    });
    const chains = () =>
      projection(state).nodes.filter((n) => n.kind === "chain").length;
    const before = chains();
    // into the receiver of `ch.map { v -> v }.view()`
    const prepended = accepted(
      state,
      insert(port(state, ".map@1", "in"), "filter"),
    );
    expect(prepended.files[0]?.text).toContain(
      "ch.filter { v -> v != null }.map { v -> v }.view()",
    );
    commit(state, prepended);
    expect(chains()).toBe(before);
    const first = node(state, ".filter@1");
    expect(
      first.kind === "chain" && first.steps.map((s) => s.operator),
    ).toEqual(["filter", "map", "view"]);
    // out of the inline chain `ch.unique()` that feeds COUNT
    const appended = accepted(
      state,
      insert(port(state, "COUNT@1", "greeting"), "collect"),
    );
    expect(appended.files[0]?.text).toContain("COUNT(ch.unique().collect())");
    commit(state, appended);
    expect(chains()).toBe(before);
    expect(state.model.diagnostics()).toEqual([]);
  });

  it("F-308: an argument in parentheses keeps them and takes the operator after them", async () => {
    const state = await stateFor({
      "main.nf": source(
        "    greetings = channel.fromPath('*.txt')\n    COUNT((greetings))\n",
      ),
    });
    const r = accepted(
      state,
      insert(port(state, "COUNT@1", "greeting"), "unique"),
    );
    expect(r.files[0]?.text).toContain("COUNT((greetings).unique())");
  });

  it("F-308: code-node inputs, indirect edges and a value edge are refused with their reasons", async () => {
    const state = await stateFor({
      "main.nf": source(
        "    greetings = channel.fromPath('*.txt')\n    one = channel.value(1)\n    COUNT(one)\n    println(greetings)\n    COUNT(record(x: greetings))\n",
      ),
    });
    const before = texts(state);
    const code = projection(state).nodes.find((n) => n.kind === "code");
    expect(code).toBeDefined();
    const toCode = refused(
      state,
      insert(
        { node: code?.id as string, port: code?.inputs[0]?.id as string },
        "filter",
      ),
    );
    expect(toCode.code).toBe("invalid");
    expect(toCode.message).toMatch(/code/i);
    const value = refused(
      state,
      insert(port(state, "COUNT@1", "greeting"), "filter"),
    );
    expect(value.message).toBe(
      "filter works on channels; this edge carries a value.",
    );
    const indirect = projection(state).edges.find((e) => !e.direct);
    expect(indirect).toBeDefined();
    expect(
      refused(state, insert(indirect?.to as PortRef, "map")).message,
    ).toMatch(/inside another expression|indirect/i);
    expect(
      refused(state, insert(port(state, "COUNT@1", "greeting"), "nope")).code,
    ).toBe("invalid");
    expect(texts(state)).toEqual(before);
  });

  it("F-308 step 1: a name included from a plugin is inserted with no arguments", async () => {
    const state = await stateFor({
      "main.nf": source(
        "    greetings = channel.fromPath('*.txt')\n    COUNT(greetings)\n",
      ).replace(
        "\nprocess COUNT",
        "\ninclude { shuffle } from 'plugin/nf-example'\n\nprocess COUNT",
      ),
    });
    const r = accepted(
      state,
      insert(port(state, "COUNT@1", "greeting"), "shuffle"),
    );
    expect(r.files[0]?.text).toContain("COUNT(greetings.shuffle())");
  });

  it("F-308 UX-15: a plain value edge is refused with its reason", async () => {
    const state = await stateFor({
      "main.nf": source("    COUNT(params.greeting)\n").replace(
        "\nworkflow",
        "\nparams {\n    greeting: String = 'x'\n}\n\nworkflow",
      ),
    });
    const edge = projection(state).edges.find(
      (e) => e.type.dataflow === "plain",
    );
    expect(edge).toBeDefined();
    const r = refused(state, insert(edge?.to as PortRef, "map"));
    expect(r.message).toBe(
      "map works on channels and values; this edge carries a plain value.",
    );
  });

  it("F-308 AR-23: undo restores every byte", async () => {
    const state = await stateFor({
      "main.nf": source(
        "    greetings = channel.fromPath('*.txt')\n    COUNT(greetings)\n",
      ),
    });
    const before = texts(state);
    const r = accepted(
      state,
      insert(port(state, "COUNT@1", "greeting"), "map"),
    );
    commit(state, r);
    expect(texts(state)).not.toEqual(before);
    const undone = applyPatches(
      new Map(Object.entries(texts(state))),
      r.inverse,
    );
    expect(Object.fromEntries(undone.files)).toEqual(before);
  });
});
