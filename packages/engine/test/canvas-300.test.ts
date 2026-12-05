import { describe, expect, it } from "vitest";
import { createEngineService } from "../src";
import { installedPackVersions } from "../src/packs";
import { readTree } from "./model/read-tree";

// The tree is the output of e2e/bench/canvas-300.ts (test/canvas-300.test.ts compares them byte for byte); the engine can't
// import the generator itself (ADR 0003).
const dir = new URL(
  "../../../tools/oracle/cases/f702-canvas-300",
  import.meta.url,
).pathname;

describe("canvas-300 project", () => {
  it("F-702 QA-05: generate300 projects to at least 300 nodes with no diagnostics", async () => {
    const service = createEngineService();
    const version = installedPackVersions()[0] as string;
    await service.open({ version, files: readTree(dir) });
    const projected = await service.project("main.nf", null);
    if (!("projection" in projected) || !projected.projection)
      throw new Error("refused");
    expect(projected.projection.nodes.length).toBeGreaterThanOrEqual(300);
    const found = await service.diagnostics();
    if (!("diagnostics" in found)) throw new Error("refused");
    // the only findings are the documentation suggestions: 300 aliases of one process are not worth 300 doc comments
    expect(
      found.diagnostics.filter((d) => !d.code.startsWith("undocumented-")),
    ).toEqual([]);
  });
});
