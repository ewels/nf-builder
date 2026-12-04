import { installChecksum, type RegistryModuleInfo } from "@nf-builder/engine";
import { describe, expect, it } from "vitest";
import { createRegistryStatus } from "../src/registry/registry-status";

const files = [
  { path: "main.nf", text: "process FASTQC {\n}\n" },
  { path: "meta.yml", text: "name: fastqc\n" },
];
const bundle = (name: string, version: string) =>
  ({
    format: 1,
    name,
    version,
    checksum: "sha256:0",
    component: "FASTQC",
    requires: [],
    files,
  }) as never;
const EXPECTED = installChecksum({
  name: "nf-core/fastqc",
  version: "1",
  files,
  requires: [],
});

function setup(
  infos: RegistryModuleInfo[],
  modules: { name: string; version: string | null }[] = [
    { name: "nf-core/fastqc", version: "0.0.0-new" },
  ],
  indexFails = false,
) {
  const calls: string[] = [];
  const status = createRegistryStatus({
    client: () => ({
      index: async () => {
        calls.push("index");
        if (indexFails) throw new Error("offline");
        return { modules } as never;
      },
      bundle: async (name: string, version: string) => {
        calls.push(`bundle ${name}@${version}`);
        return bundle(name, version);
      },
    }),
    engine: () => ({ registryModules: async () => infos }),
  });
  return { status, calls };
}
const info = (over: Partial<RegistryModuleInfo> = {}): RegistryModuleInfo => ({
  path: "modules/nf-core/fastqc",
  module: "nf-core/fastqc",
  recorded: EXPECTED,
  current: EXPECTED,
  nestedIn: null,
  copyBlock: null,
  ...over,
});
const fastqc = "modules/nf-core/fastqc";

describe("F-506 web registry status", () => {
  it("F-506 UX-32: fetches the latest bundle once per name@version for the session; a folder this app installed is that version", async () => {
    const { status, calls } = setup([info()]);
    const first = await status.statuses([fastqc], { details: true });
    expect(first.get(fastqc)).toMatchObject({
      version: "0.0.0-new",
      update: null,
      modified: false,
      snapshot: "ok",
    });
    await status.statuses([fastqc], { details: true });
    expect(calls.filter((c) => c.startsWith("bundle"))).toEqual([
      "bundle nf-core/fastqc@0.0.0-new",
    ]);
  });

  it("F-506 UX-32: a different recorded checksum is an unknown version with an update; an edit is modified", async () => {
    const { status } = setup([info({ recorded: "old", current: "edited" })]);
    expect(
      (await status.statuses([fastqc], { details: true })).get(fastqc),
    ).toMatchObject({ version: null, update: "0.0.0-new", modified: true });
  });

  it("F-506 UX-32: no fetch for untracked folders in the summary, but the details request fetches to match them", async () => {
    const { status, calls } = setup([
      info({ recorded: null, current: EXPECTED }),
    ]);
    const summary = await status.statuses([fastqc], { details: false });
    expect(summary.get(fastqc)).toMatchObject({
      tracked: false,
      version: null,
      update: null,
    });
    expect(calls.filter((c) => c.startsWith("bundle"))).toEqual([]);
    const details = await status.statuses([fastqc], { details: true });
    expect(details.get(fastqc)?.version).toBe("0.0.0-new");
    expect(calls.filter((c) => c.startsWith("bundle"))).toHaveLength(1);
  });

  it("F-506: only the asked-for folders come back; missing, live-only and unavailable snapshots are states, not errors", async () => {
    const missing = setup([info()], []);
    expect(
      (await missing.status.statuses([fastqc], { details: true })).get(fastqc)
        ?.snapshot,
    ).toBe("missing");
    const live = setup([info()], [{ name: "nf-core/fastqc", version: null }]);
    expect(
      (await live.status.statuses([fastqc], { details: true })).get(fastqc)
        ?.snapshot,
    ).toBe("live-only");
    const down = setup([info()], [], true);
    expect(
      (await down.status.statuses([fastqc], { details: true })).get(fastqc)
        ?.snapshot,
    ).toBe("unavailable");
    const two = setup([info(), info({ path: "x/y", module: "nf-core/y" })]);
    expect([
      ...(await two.status.statuses([fastqc], { details: true })).keys(),
    ]).toEqual([fastqc]);
  });

  it("F-506 UX-32: a required module (nested in another) gets no update claim, whatever its checksum", async () => {
    const { status } = setup([
      info({ recorded: "old", current: "old", nestedIn: "modules/nf-core/x" }),
    ]);
    expect(
      (await status.statuses([fastqc], { details: true })).get(fastqc),
    ).toMatchObject({ version: null, update: null });
  });

  it("F-507: release(name, version) returns the resolved bundle and the checksum the status used, fetched once", async () => {
    const { status, calls } = setup([info()]);
    const got = await status.release("nf-core/fastqc", "0.0.0-new");
    expect(got?.files).toMatchObject({
      name: "nf-core/fastqc",
      version: "0.0.0-new",
      requires: [],
    });
    expect(got?.checksum).toBe(EXPECTED);
    await status.statuses([fastqc], { details: true });
    expect(calls.filter((c) => c.startsWith("bundle"))).toHaveLength(1);
  });
});
