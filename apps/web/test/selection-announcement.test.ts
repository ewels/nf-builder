import { describe, expect, it } from "vitest";
import { selectionMessage } from "../src/canvas/selection-announcement";

const labels: Record<string, string> = {
  a: "SAY_HELLO",
  b: "greetings",
  c: "TALLY",
};
const labelOf = (id: string) => labels[id] ?? id;

describe("F-701 selection announcement", () => {
  it("F-701 QA-11: one, many, an edge and none", () => {
    expect(selectionMessage(["a"], labelOf, null)).toBe("SAY_HELLO selected");
    expect(selectionMessage(["a", "c", "b"], labelOf, null)).toBe(
      "3 nodes selected",
    );
    expect(selectionMessage([], labelOf, { source: "b", target: "a" })).toBe(
      "Channel greetings to SAY_HELLO selected",
    );
    expect(selectionMessage([], labelOf, null)).toBe("Selection cleared");
  });
});
