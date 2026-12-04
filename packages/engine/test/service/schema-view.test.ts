// F-602 (FI-10 to FI-12): the schema view through the engine service.
import { readFileSync } from "node:fs";
import { join } from "node:path";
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

describe("F-603 engine service samplesheet schema view", () => {
  const TEMPLATE = join(
    __dirname,
    "../../../lang-2610/templates/samplesheet-multiqc",
  );
  const read = (path: string) => readFileSync(join(TEMPLATE, path), "utf8");
  const SHEET = "assets/schema_input.json";
  const open = async (over: { main?: string; sheet?: string } = {}) => {
    const service = createEngineService();
    await service.open({
      version,
      files: [
        { path: "main.nf", text: over.main ?? read("main.nf") },
        { path: "nextflow_schema.json", text: read("nextflow_schema.json") },
        { path: SHEET, text: over.sheet ?? read(SHEET) },
      ],
    });
    return service;
  };

  it("FI-13 schemaView of assets/schema_input.json is rows mode with the linked record", async () => {
    const extra = read("main.nf").replace(
      "    fastq_2: Path?\n",
      "    fastq_2: Path?\n    strandedness: String?\n",
    );
    const service = await open({ main: extra });
    const rows = view(await service.schemaView(SHEET)).view;
    expect(rows.mode).toBe("rows");
    expect(rows.status).toBe("ok");
    expect(rows.form).toBeNull();
    expect(rows.rows?.columns.map((c) => [c.name, c.required])).toEqual([
      ["id", true],
      ["fastq_1", true],
      ["fastq_2", false],
    ]);
    expect(rows.link).toEqual({
      param: "input",
      record: "Sample",
      recordPath: "main.nf",
    });
    expect(rows.offers.map((o) => o.name)).toEqual(["strandedness"]);
    expect(Object.keys(rows.ranges)).toEqual(["id", "fastq_1", "fastq_2"]);
    expect(rows.diagnostics).toEqual([]);
    expect(structuredClone(rows)).toEqual(rows);
    // the root schema view lists the samplesheet it names
    const params = view(await service.schemaView("nextflow_schema.json")).view;
    expect(params.mode).toBe("params");
    expect(params.rows).toBeNull();
    expect(params.samplesheets).toEqual({ input: SHEET });
  });

  it("FI-13 a samplesheet schema that isn't an array has status not-array and the warning", async () => {
    const service = await open({ sheet: '{\n  "type": "object"\n}\n' });
    const rows = view(await service.schemaView(SHEET)).view;
    expect(rows.status).toBe("not-array");
    expect(rows.rows).toBeNull();
    expect(rows.diagnostics.map((d) => d.code)).toContain(
      "samplesheet-not-array",
    );
  });

  it("FI-13 schemaKind gives params, rows or null", async () => {
    const service = await open();
    expect(await service.schemaKind("nextflow_schema.json")).toMatchObject({
      kind: "params",
    });
    expect(await service.schemaKind(SHEET)).toMatchObject({ kind: "rows" });
    expect(await service.schemaKind("main.nf")).toMatchObject({ kind: null });
    expect(await service.schemaKind("other.json")).toMatchObject({
      kind: null,
    });
    const none = createEngineService();
    expect(await none.schemaKind(SHEET)).toMatchObject({
      ok: false,
      code: "no-project",
    });
  });
});
