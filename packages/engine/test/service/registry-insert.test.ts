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

describe("service registryModules", () => {
  it("F-506 ADR-0043: registryModules lists the registry folders with their checksums, and is empty with no project", async () => {
    const service = createEngineService();
    expect(await service.registryModules()).toEqual([]);
    await service.open({
      version,
      files: [
        { path: "main.nf", text: "workflow {\n}\n" },
        {
          path: "modules/nf-core/a/main.nf",
          text: "process A {\n    script:\n    'a'\n}\n",
        },
        { path: "modules/nf-core/a/meta.yml", text: "name: a\n" },
      ],
    });
    const [a] = await service.registryModules();
    expect(a).toMatchObject({
      path: "modules/nf-core/a",
      module: "nf-core/a",
      recorded: null,
      nestedIn: null,
    });
    expect(a?.current).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("service makeLocalCopy", () => {
  it("F-506 FI-22: applying makeLocalCopy through the service reports the folder move and registryModules no longer lists the folder", async () => {
    const service = createEngineService();
    const summary = await service.open({
      version,
      files: [
        {
          path: "main.nf",
          text: "include { A } from 'nf-core/a'\n\nworkflow {\n    A()\n}\n",
        },
        {
          path: "modules/nf-core/a/main.nf",
          text: "process A {\n    script:\n    'a'\n}\n",
        },
        { path: "modules/nf-core/a/meta.yml", text: "name: a\n" },
      ],
    });
    const done = (await service.apply(
      { kind: "makeLocalCopy", folder: "modules/nf-core/a" },
      summary.revision,
    )) as {
      ok?: boolean;
      revision: number;
      moves?: unknown;
      files: readonly { path: string }[];
    };
    expect(done.ok).toBe(true);
    expect(done.moves).toEqual([
      { from: "modules/nf-core/a", to: "modules/local/a" },
    ]);
    expect(done.files.map((f) => f.path)).toContain("modules/local/a/main.nf");
    expect(await service.registryModules()).toEqual([]);
    const again = (await service.apply(
      {
        kind: "replaceFileText",
        path: "modules/local/a/main.nf",
        text: "process A {\n    script:\n    'b'\n}\n",
      },
      done.revision,
    )) as { ok?: boolean };
    expect(again.ok).toBe(true);
  });
});
