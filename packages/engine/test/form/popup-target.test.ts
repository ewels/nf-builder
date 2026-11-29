import { describe, expect, it } from "vitest";
import { popupTarget } from "../../src/form/popup-target";
import { base, call, port } from "../details/helpers";

describe("F-303 popup target", () => {
  it("F-303 UX-40 UX-42: only a call of a modelled typed process opens Configure; workflow, legacy, unresolved and other kinds don't, each with a reason", () => {
    expect(
      popupTarget(call("a", { typed: true, name: "GREET", path: "g.nf" })),
    ).toEqual({
      kind: "form",
      at: { kind: "declaration", path: "g.nf", name: "GREET" },
      title: "Edit process GREET",
    });
    expect(popupTarget(call("a", { typed: false }))).toEqual({
      kind: "unavailable",
      reason: "Editing legacy processes arrives with Migrate to typed.",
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
        kind: "factory",
        namespace: "channel",
        factory: "of",
      }),
    ).toEqual({
      kind: "unavailable",
      reason: "Factory nodes have no Configure form yet.",
    });
  });

  it("F-316 UX-32: a named workflow call gives {kind: 'workflow', at} with the title 'Edit workflow ALIGN'", () => {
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
      title: "Edit workflow ALIGN",
    });
    // a legacy workflow has a form too
    expect(
      popupTarget(call("a", { kind: "workflow", typed: false, name: "W" })),
    ).toMatchObject({ kind: "workflow", title: "Edit workflow W" });
  });
});
