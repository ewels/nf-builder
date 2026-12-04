import { describe, expect, it } from "vitest";
import { createEngineService, type EngineApi, problemKey } from "../../src";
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

async function pulled(service: EngineApi) {
  const r = await service.diagnostics();
  if (!("diagnostics" in r)) throw new Error("refused");
  return r;
}
async function undocumented(service: EngineApi) {
  return (await pulled(service)).diagnostics.filter((d) =>
    d.code.startsWith("undocumented-"),
  );
}

describe("F-312 documentation through the service", () => {
  it("F-312 LA-54: the diagnostics result gives the popup address of a typed process", async () => {
    const service = createEngineService();
    await service.open({ version, files });
    const list = await undocumented(service);
    expect(list.map((d) => d.code).sort()).toEqual([
      "undocumented-param",
      "undocumented-process",
    ]);
    // no schema file yet: the parameter suggestion's action creates it in the schema builder (F-602)
    const param = list.find((d) => d.code === "undocumented-param");
    expect(param?.open?.path).toBe("nextflow_schema.json");
    const process = list.find((d) => d.code === "undocumented-process");
    if (!process) throw new Error("no finding");
    const { documentation } = await pulled(service);
    expect(documentation[problemKey(process)]).toMatchObject({
      kind: "popup",
      at: {
        kind: "declaration",
        path: "modules/local/hello/main.nf",
        name: "hello",
      },
      field: { section: "description" },
    });
    // the other findings have no action, so no target
    expect(Object.keys(documentation).sort()).toEqual(
      [problemKey(process), problemKey(param as never)].sort(),
    );
    expect(documentation[problemKey(param as never)]).toMatchObject({
      kind: "schema",
      param: "name",
      create: true,
    });
  });

  it("F-312 LA-54 LA-53: writing a description into nextflow_schema.json clears the parameter suggestion", async () => {
    const service = createEngineService();
    await service.open({ version, files });
    await service.writeFiles([
      {
        path: "nextflow_schema.json",
        text: JSON.stringify({ properties: { name: { type: "string" } } }),
      },
    ]);
    const param = (await undocumented(service)).find(
      (d) => d.code === "undocumented-param",
    );
    expect(param?.open?.path).toBe("nextflow_schema.json");
    expect(
      param && (await pulled(service)).documentation[problemKey(param)],
    ).toMatchObject({
      kind: "schema",
      path: "nextflow_schema.json",
      param: "name",
      create: false,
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

  it("F-312 F-307 LA-54: a take added by AddTake raises undocumented-port, opening the takes row", async () => {
    const service = createEngineService();
    await service.open({
      version,
      files: [
        {
          path: "main.nf",
          text: "nextflow.enable.types = true\n\n/** Runs. */\nworkflow flow {\n    main:\n    println 1\n}\n\n/** Entry. */\nworkflow {\n    main:\n    flow()\n}\n",
        },
      ],
    });
    expect(
      (await undocumented(service)).filter(
        (d) => d.code === "undocumented-port",
      ),
    ).toEqual([]);
    const revision = (await service.diagnostics()) as { revision: number };
    const result = await service.apply(
      {
        kind: "addTake",
        target: { path: "main.nf", workflow: "flow" },
        name: "added",
        type: "String",
      },
      revision.revision,
    );
    expect(result.ok).toBe(true);
    const ports = (await undocumented(service)).filter(
      (d) => d.code === "undocumented-port",
    );
    expect(ports.map((d) => d.message)).toEqual([
      expect.stringContaining("Take `added`"),
    ]);
    expect(ports[0]?.open?.field).toEqual({
      section: "takes",
      row: 0,
      part: "description",
    });
  });
});
