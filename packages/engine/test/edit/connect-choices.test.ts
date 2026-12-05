import { describe, expect, it } from "vitest";
import type { CanvasNodeView, CanvasView } from "../../src/canvas/types";
import { connectChoices } from "../../src/edit/connect-choices";
import type { ConnectionTarget } from "../../src/edit/connection-targets";
import type { EngineRefusal, PortDropResult } from "../../src/service/types";

const node = (
  id: string,
  title: string,
  inputs: readonly string[],
): CanvasNodeView =>
  ({
    id,
    title,
    inputs: inputs.map((p) => ({ id: p, label: p })),
    outputs: [],
  }) as unknown as CanvasNodeView;

const view = {
  nodes: [
    node("a", "DESCRIBE", ["sample", "extra"]),
    node("b", "SAY_HELLO", ["greeting"]),
    node("c", "TALLY", []),
    node("d", "OTHER", []),
  ],
  edges: [],
} as unknown as CanvasView;

const target = (
  n: string,
  port: string,
  status: ConnectionTarget["status"],
  message: string | null = null,
): ConnectionTarget => ({ node: n, port, status, message });

const plan = (offer: "input" | "take"): PortDropResult => ({
  revision: 1,
  offer,
  name: "x",
  type: null,
  label: "Add",
  commands: [],
});

const refusal: EngineRefusal = {
  ok: false,
  revision: 1,
  code: "invalid",
  message: "No.",
  path: null,
  problems: [],
};

const from = { node: "p", port: "out" };

describe("F-701 connectChoices", () => {
  it("F-701 QA-11 UX-25: choices order ok, mismatch, add, refused; refused carry the reason", () => {
    const choices = connectChoices(
      view,
      from,
      [
        target("a", "extra", "refused", "Already connected."),
        target("a", "sample", "mismatch", "Type error."),
        target("b", "greeting", "ok"),
      ],
      new Map([
        ["b", plan("input")],
        ["c", plan("take")],
      ]),
    );
    expect(choices.map((c) => c.label)).toEqual([
      "SAY_HELLO · greeting",
      "DESCRIBE · sample",
      "New input on SAY_HELLO",
      "New take on TALLY",
      "DESCRIBE · extra",
    ]);
    expect(choices[1]).toMatchObject({
      kind: "port",
      status: "mismatch",
      reason: "Type error.",
    });
    expect(choices[4]).toMatchObject({
      kind: "port",
      status: "refused",
      reason: "Already connected.",
    });
    expect(choices[0]).toMatchObject({ status: "ok", reason: null });
  });

  it("F-701 UX-51: a call node gets an add choice from its drop plan; a refusal gives none", () => {
    const choices = connectChoices(
      view,
      from,
      [],
      new Map<string, PortDropResult | EngineRefusal>([
        ["b", plan("input")],
        ["d", refusal],
      ]),
    );
    expect(choices).toHaveLength(1);
    expect(choices[0]).toMatchObject({
      kind: "add",
      node: "b",
      label: "New input on SAY_HELLO",
    });
  });
});
