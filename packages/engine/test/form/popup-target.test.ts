import { describe, expect, it } from "vitest";
import { popupTarget } from "../../src/form/popup-target";
import { base, call, port } from "../details/helpers";

describe("F-303 popup target", () => {
  it("F-303 UX-40 UX-42: only a call of a modelled process opens Configure; unresolved, unparsed and other kinds don't, each with a reason", () => {
    expect(
      popupTarget(call("a", { typed: true, name: "GREET", path: "g.nf" })),
    ).toEqual({
      kind: "form",
      at: { kind: "declaration", path: "g.nf", name: "GREET" },
    });
    expect(
      popupTarget(call("a", { status: "unresolved", path: null, name: "X" })),
    ).toEqual({
      kind: "unavailable",
      reason: "X isn't found in the project.",
    });
    expect(popupTarget(call("a", { status: "unparsed", typed: true }))).toEqual(
      {
        kind: "unavailable",
        reason:
          "P has code that doesn't parse. Fix it in the Code tab before editing it here.",
      },
    );
    expect(popupTarget(call("a", { kind: "agent", typed: true }))).toEqual({
      kind: "unavailable",
      reason: "Agent nodes have no Configure form yet.",
    });
    expect(
      popupTarget({
        ...base("b", "x", [port("in")], [port("out")]),
        kind: "code",
        text: "x = 1",
      }),
    ).toEqual({
      kind: "unavailable",
      reason: "Code nodes have no Configure form yet.",
    });
  });

  it("F-305 UX-32: params, output, chain and factory nodes give forms; code nodes stay unavailable", () => {
    const at = (local: string) => ({
      ...base(`main.nf#/${local}`, local, [port("in")], [port("out")]),
    });
    expect(popupTarget({ ...at(":params"), kind: "params" })).toEqual({
      kind: "form",
      at: { kind: "params", path: "main.nf" },
    });
    expect(popupTarget({ ...at(":output"), kind: "output" })).toEqual({
      kind: "form",
      at: { kind: "outputs", path: "main.nf" },
    });
    expect(popupTarget({ ...at("ch"), kind: "chain", steps: [] })).toEqual({
      kind: "form",
      at: {
        kind: "statement",
        target: { path: "main.nf", workflow: null },
        node: "main.nf#/ch",
      },
    });
    expect(
      popupTarget({
        ...at("channel.of@1"),
        id: "sub/w.nf#ALIGN/channel.of@1",
        kind: "factory",
        namespace: "channel",
        factory: "of",
      }),
    ).toMatchObject({
      kind: "form",
      at: {
        kind: "statement",
        target: { path: "sub/w.nf", workflow: "ALIGN" },
      },
    });
    // params are declared in the entry script only
    expect(
      popupTarget({
        ...at(":params"),
        id: "sub/w.nf#ALIGN/:params",
        kind: "params",
      }),
    ).toMatchObject({ kind: "unavailable" });
    expect(popupTarget({ ...at(":code@1"), kind: "code", text: "x" })).toEqual({
      kind: "unavailable",
      reason: "Code nodes have no Configure form yet.",
    });
  });

  it("F-306 UX-41: a legacy process call gives a form, and the reason 'arrives with Migrate to typed' is gone", () => {
    expect(
      popupTarget(call("a", { typed: false, name: "P", path: "p.nf" })),
    ).toEqual({
      kind: "form",
      at: { kind: "declaration", path: "p.nf", name: "P" },
    });
  });

  it("F-316 UX-32: a named workflow call gives {kind: 'workflow', at} ", () => {
    expect(
      popupTarget(
        call("a", {
          kind: "workflow",
          typed: true,
          name: "ALIGN",
          path: "subworkflows/local/align/main.nf",
        }),
      ),
    ).toEqual({
      kind: "workflow",
      at: {
        kind: "declaration",
        path: "subworkflows/local/align/main.nf",
        name: "ALIGN",
      },
    });
    // a legacy workflow has a form too
    expect(
      popupTarget(call("a", { kind: "workflow", typed: false, name: "W" })),
    ).toMatchObject({ kind: "workflow" });
  });

  it("F-316 UX-32: a call through an include alias addresses the declared name, for workflows and processes", () => {
    for (const kind of ["workflow", "process"] as const)
      expect(
        popupTarget(
          call("a", {
            kind,
            typed: true,
            name: "MAP",
            declared: "ALIGN",
            path: "x.nf",
          }),
        ),
      ).toMatchObject({
        at: { kind: "declaration", path: "x.nf", name: "ALIGN" },
      });
  });
});
