import type { PipelineReviewResult } from "@nf-builder/engine";
import { describe, expect, it } from "vitest";
import {
  chosenDeclarations,
  offeredDeclarations,
} from "../src/palette/use-github-pipeline";

const row = (name: string) => ({
  origin: null,
  name,
  type: "String",
  value: null,
});
const review = {
  reads: [
    {
      name: "outdir",
      configs: ["conf/modules.config"],
      kind: "declare",
      row: row("outdir"),
    },
    { name: "x", configs: ["conf/base.config"], kind: "declared", row: null },
    {
      name: "names",
      configs: ["conf/modules.config"],
      kind: "nested",
      row: null,
    },
  ],
} as unknown as PipelineReviewResult;

describe("F-414 use-github-pipeline", () => {
  it("F-414 IO-23: unticking the only config that reads outdir drops its declaration; ticking it again offers it ticked", () => {
    const declined = new Set<string>();
    expect(
      chosenDeclarations(review, new Set(["conf/modules.config"]), declined),
    ).toEqual(["outdir"]);
    expect(
      chosenDeclarations(review, new Set(["conf/base.config"]), declined),
    ).toEqual([]);
    expect(offeredDeclarations(review, new Set())).toEqual([]);
    expect(
      chosenDeclarations(review, new Set(["conf/modules.config"]), declined),
    ).toEqual(["outdir"]);
    // a declaration the user unticked stays out
    expect(
      chosenDeclarations(
        review,
        new Set(["conf/modules.config"]),
        new Set(["outdir"]),
      ),
    ).toEqual([]);
  });
});
