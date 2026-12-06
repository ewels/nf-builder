import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createEngineService, type EngineRefusal } from "../../src";
import { installedPackVersions } from "../../src/packs";
import { readTree } from "../model/read-tree";
import { oracle } from "../module-spec/helpers";

const version = installedPackVersions()[0] as string;
const cases = new URL("../../../../tools/oracle/cases/", import.meta.url)
  .pathname;
const META = "modules/local/legacy_count/meta.yml";
const opened = async (name: string) => {
  const service = createEngineService();
  await service.open({ version, files: readTree(join(cases, name)) });
  return service;
};
const must = <T extends object>(r: T | EngineRefusal): T => {
  if ("ok" in r && r.ok === false)
    throw new Error(`refused: ${r.code}: ${r.message}`);
  return r as T;
};

describe("F-604 engine service meta.yml", () => {
  it("F-604 FI-20 FI-21: moduleSpecView and moduleSpecUpdatePreview through EngineApi; preview `changed: false` on f604-start", async () => {
    const start = await opened("f604-start");
    const { view } = must(await start.moduleSpecView(META));
    expect(view).toMatchObject({
      name: "local/legacy_count",
      kind: "Process",
      editable: true,
      update: { available: true, definition: "LEGACY_COUNT" },
    });
    expect(view.inputs).toHaveLength(1);
    const same = must(await start.moduleSpecUpdatePreview(META));
    expect(same.changed).toBe(false);
    expect(same.before).toBe(same.after);

    const inputs = await opened("f604-inputs");
    const before = must(await inputs.moduleSpecUpdatePreview(META));
    expect(before.changed).toBe(true);
    expect(before.after).toBe(
      oracle("f604-updated/modules/local/legacy_count/meta.yml"),
    );
    // read-only: the revision and the file stay
    expect(must(await inputs.moduleSpecView(META)).revision).toBe(
      before.revision,
    );

    const refusal = await start.moduleSpecUpdatePreview("nope/meta.yml");
    expect("ok" in refusal && refusal.ok === false && refusal.code).toBe(
      "not-found",
    );
  });

  it("F-716 step 1 FI-21: moduleSpecView says the meta.yml differs from the process (f604-inputs) and not when up to date (f604-start)", async () => {
    const start = must(
      await (await opened("f604-start")).moduleSpecView(META),
    ).view;
    expect(start.update).toMatchObject({ available: true, differs: false });
    const inputs = must(
      await (await opened("f604-inputs")).moduleSpecView(META),
    ).view;
    expect(inputs.update).toMatchObject({ available: true, differs: true });
    const service = createEngineService();
    await service.open({
      version,
      files: [{ path: "m/meta.yml", text: "a: [\n" }],
    });
    const bad = must(await service.moduleSpecView("m/meta.yml")).view;
    expect(bad.update.available).toBe(false);
    expect("differs" in bad.update).toBe(false);
  });

  it("F-604 FI-22: in a registry folder the view is read-only and Update is unavailable with the registry reason", async () => {
    const service = await opened("f504-insert-fastqc");
    const { view } = must(
      await service.moduleSpecView("modules/nf-core/fastqc/meta.yml"),
    );
    expect(view.editable).toMatchObject({
      reason: expect.stringContaining("read-only"),
    });
    expect(view.update).toMatchObject({
      available: false,
      reason: expect.stringContaining("registry module"),
    });
  });

  it("F-604 ADR-0059: a malformed meta.yml gives a read-only view", async () => {
    const service = createEngineService();
    await service.open({
      version,
      files: [{ path: "m/meta.yml", text: "a: [\n" }],
    });
    const { view } = must(await service.moduleSpecView("m/meta.yml"));
    expect(view.editable).toMatchObject({
      reason: expect.stringContaining("YAML"),
    });
    expect(view.update.available).toBe(false);
  });
});
