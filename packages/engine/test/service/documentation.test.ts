import { describe, expect, it } from "vitest";
import { createEngineService, type EngineApi } from "../../src";
import { installedPackVersions } from "../../src/packs";

const version = installedPackVersions()[0] as string;
const MAIN = `nextflow.enable.types = true

include { hello } from './modules/local/hello/main.nf'

params {
    name: String = 'a'
}

/**
 * The entry point.
 */
workflow {
    main:
    hello(params.name)
}
`;
const MODULE = `nextflow.enable.types = true

process hello {
    input:
    name: String

    output:
    text: String = name

    exec:
    println name
}
`;
const files = [
  { path: "main.nf", text: MAIN },
  { path: "modules/local/hello/main.nf", text: MODULE },
];

async function undocumented(service: EngineApi) {
  const r = await service.diagnostics();
  if (!("diagnostics" in r)) throw new Error("refused");
  return r.diagnostics.filter((d) => d.code.startsWith("undocumented-"));
}

describe("F-312 documentation through the service", () => {
  it("F-312 LA-54: documentationTarget gives the popup of the first call of a typed process", async () => {
    const service = createEngineService();
    await service.open({ version, files });
    const list = await undocumented(service);
    expect(list.map((d) => d.code).sort()).toEqual([
      "undocumented-param",
      "undocumented-process",
    ]);
    const process = list.find((d) => d.code === "undocumented-process");
    if (!process) throw new Error("no finding");
    const target = await service.documentationTarget(process);
    expect(target).toMatchObject({
      kind: "popup",
      tab: { path: "main.nf", name: null },
      field: { section: "description" },
    });
    const none = await service.documentationTarget({
      ...process,
      open: undefined,
    });
    expect(none).toMatchObject({ ok: false, code: "not-found" });
  });

  it("F-312 LA-54 LA-53: writing a description into nextflow_schema.json clears the parameter suggestion", async () => {
    const service = createEngineService();
    await service.open({ version, files });
    const param = (await undocumented(service)).find(
      (d) => d.code === "undocumented-param",
    );
    expect(param?.open?.path).toBe("nextflow_schema.json");
    const target = param && (await service.documentationTarget(param));
    expect(target).toMatchObject({
      kind: "code",
      path: "nextflow_schema.json",
    });
    await service.writeFiles([
      {
        path: "nextflow_schema.json",
        text: JSON.stringify({ properties: { name: { description: "Who" } } }),
      },
    ]);
    expect((await undocumented(service)).map((d) => d.code)).not.toContain(
      "undocumented-param",
    );
  });
});
