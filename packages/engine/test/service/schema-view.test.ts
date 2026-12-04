// F-602 (FI-10 to FI-12): the schema view through the engine service.
import { describe, expect, it } from "vitest";
import {
  createEngineService,
  type EngineRefusal,
  type SchemaViewResult,
} from "../../src";
import { installedPackVersions } from "../../src/packs";

const version = installedPackVersions()[0] as string;
const MAIN =
  "nextflow.enable.types = true\n\nparams {\n    greeting: String = 'Hello'\n    times: Integer = 2\n}\n\nworkflow {\n}\n";
const SCHEMA = JSON.stringify(
  {
    $defs: {
      g: {
        type: "object",
        properties: { greeting: { type: "string", default: "Hello" } },
      },
    },
    allOf: [{ $ref: "#/$defs/g" }],
  },
  null,
  2,
);

const view = (r: SchemaViewResult | EngineRefusal): SchemaViewResult => {
  if ("ok" in r) throw new Error(`refused: ${r.code} ${r.message}`);
  return r;
};

describe("F-602 engine service schema view", () => {
  it("F-602: schemaView returns revision and view, with the offers and the entry ranges", async () => {
    const service = createEngineService();
    expect(await service.schemaView("nextflow_schema.json")).toMatchObject({
      ok: false,
      code: "no-project",
    });
    const summary = await service.open({
      version,
      files: [
        { path: "main.nf", text: MAIN },
        { path: "nextflow_schema.json", text: SCHEMA },
      ],
    });
    const result = view(await service.schemaView("nextflow_schema.json"));
    expect(result.revision).toBe(summary.revision);
    expect(result.view.status).toBe("ok");
    expect(result.view.draft).toBeNull();
    expect(result.view.form?.groups[0]?.params[0]?.name).toBe("greeting");
    expect(result.view.offers.map((o) => o.name)).toEqual(["times"]);
    expect(result.view.offers[0]?.entry).toMatchObject({
      type: "integer",
      default: 2,
      origin: null,
    });
    expect(Object.keys(result.view.ranges)).toEqual(["greeting"]);
    expect(structuredClone(result)).toEqual(result);
  });

  it("F-602: a missing file gives status missing with every param as an offer, and invalid JSON has no form", async () => {
    const service = createEngineService();
    await service.open({ version, files: [{ path: "main.nf", text: MAIN }] });
    const missing = view(await service.schemaView("nextflow_schema.json"));
    expect(missing.view.status).toBe("missing");
    expect(missing.view.offers.map((o) => o.name)).toEqual([
      "greeting",
      "times",
    ]);
    const other = createEngineService();
    await other.open({
      version,
      files: [
        { path: "main.nf", text: MAIN },
        { path: "nextflow_schema.json", text: "{" },
      ],
    });
    const bad = view(await other.schemaView("nextflow_schema.json"));
    expect(bad.view.status).toBe("invalid-json");
    expect(bad.view.form).toBeNull();
    expect(bad.view.diagnostics.map((d) => d.code)).toContain("schema-json");
  });

  it("F-602: schemaView refuses a non-schema path", async () => {
    const service = createEngineService();
    await service.open({ version, files: [{ path: "main.nf", text: MAIN }] });
    expect(await service.schemaView("main.nf")).toMatchObject({
      ok: false,
      code: "not-found",
    });
  });
});
