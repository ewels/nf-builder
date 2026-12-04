import { describe, expect, it } from "vitest";
import {
  createEngineService,
  type EngineRefusal,
  type RegistryInsertPlanResult,
} from "../../src";
import { installedPackVersions } from "../../src/packs";

const version = installedPackVersions()[0] as string;
const request = {
  module: "nf-core/fastqc",
  component: "FASTQC",
  target: { path: "main.nf", workflow: null },
};

describe("service registryInsertPlan", () => {
  it("F-504 ADR-0043: registryInsertPlan answers at the current revision and refuses with no project", async () => {
    const service = createEngineService();
    const none = (await service.registryInsertPlan(request)) as EngineRefusal;
    expect(none.ok).toBe(false);
    const summary = await service.open({
      version,
      files: [
        {
          path: "main.nf",
          text: "nextflow.enable.types = true\n\nworkflow {\n}\n",
        },
      ],
    });
    const plan = (await service.registryInsertPlan(
      request,
    )) as RegistryInsertPlanResult;
    expect(plan.revision).toBe(summary.revision);
    expect(plan.folder).toBe("modules/nf-core/fastqc");
    expect(plan.needsBundle).toBe(true);
    const bad = (await service.registryInsertPlan({
      ...request,
      target: { path: "nope.nf", workflow: null },
    })) as EngineRefusal;
    expect(bad.ok).toBe(false);
  });
});
