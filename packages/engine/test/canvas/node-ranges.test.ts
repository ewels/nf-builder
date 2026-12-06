import { describe, expect, it } from "vitest";
import { nodeSourceRanges } from "../../src/canvas";
import { openFiles, projectorFor } from "../projection/open";

describe("F-717 node source ranges", () => {
  it("F-717 UX-27: nodeSourceRanges gives the selected nodes' ranges in the workflow's file, nothing for another path or a node spanning the workflow", async () => {
    const text = [
      "workflow {",
      "    numbers = channel.of(1, 2)",
      "    numbers.view { v -> v }",
      "}",
      "",
    ].join("\n");
    const model = await openFiles([{ path: "main.nf", text }]);
    const projector = await projectorFor(model);
    const projection = projector.project("main.nf", null);
    if (projection === null) throw new Error("no projection");
    const factory = projection.nodes.find((n) => n.kind === "factory");
    if (!factory) throw new Error("no factory");
    expect(nodeSourceRanges(projection, "main.nf", [factory.id])).toEqual([
      { start: factory.range.start, end: factory.range.end },
    ]);
    expect(nodeSourceRanges(projection, "other.nf", [factory.id])).toEqual([]);
    expect(nodeSourceRanges(projection, "main.nf", ["nope"])).toEqual([]);
    const spanning = projection.nodes.filter(
      (n) =>
        (n.kind === "params" || n.kind === "output") &&
        n.range.start === projection.workflow.range.start &&
        n.range.end === projection.workflow.range.end,
    );
    expect(
      nodeSourceRanges(
        projection,
        "main.nf",
        spanning.map((n) => n.id),
      ),
    ).toEqual([]);
  });
});
