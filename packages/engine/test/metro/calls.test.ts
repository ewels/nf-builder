import { describe, expect, it } from "vitest";
import { callTrees, processNames, targetsOf } from "../../src/metro/calls";
import { createProjector } from "../../src/projection/project";
import { stateFor } from "../edit/helpers";
import { proc } from "./project";

describe("F-727 call tree", () => {
  it("F-727 FI-50: processes carry their qualified names through workflows and aliases; a workflow that calls itself isn't followed again", async () => {
    const main = [
      "include { P as Q } from './p'",
      proc("P"),
      "workflow INNER {",
      "    main:",
      "    Q(channel.of(1))",
      "    INNER()",
      "}",
      "workflow OUTER {",
      "    main:",
      "    INNER()",
      "    P(channel.of(1))",
      "}",
      "workflow {",
      "    OUTER()",
      "}",
      "",
    ].join("\n");
    const state = await stateFor({ "main.nf": main, "p.nf": proc("P") });
    const projector = createProjector(state.model, state.catalogue);
    const entry = projector.project("main.nf", null);
    if (!entry) throw new Error("no entry");
    const trees = callTrees(entry, (r) =>
      projector.project(r.path, r.workflow),
    );
    expect(processNames(trees)).toEqual(["OUTER:INNER:Q", "OUTER:P"]);
    // the recursive call is a workflow that isn't read again
    expect(trees.flatMap(targetsOf)).toEqual([
      "OUTER:INNER:Q",
      "OUTER:INNER:INNER:",
      "OUTER:P",
    ]);
    expect(trees[0]?.processes).toBe(3);
  });
});
