// What the Samplesheets page lists (F-721, FI-13).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { registryFoldersOf } from "../../src/files/registry";
import { readSchema } from "../../src/schema/document";
import { samplesheetsView } from "../../src/schema/samplesheets-view";
import { diagnoseFiles } from "../diagnostics/open";

const MAIN = `nextflow.enable.types = true

include { Sheet } from './lib.nf'
include { workflow as GREET } from './pipelines/greet/main.nf'
include { workflow as TALLY } from './sub/tally/main.nf'

record Sample {
    id: String
    fastq: Path
}

params {
    reads: Channel<Sample>
    sheets: Channel<Sheet>
    ref: Path?
    lost: Path?
    far: Path?
    flag: Boolean
}

workflow {
}
`;
const LIB = `nextflow.enable.types = true

record Sheet {
    name: String
}
`;
const INCLUDED = `nextflow.enable.types = true

params {
    who: String = 'x'
}

workflow {
}
`;
const sheet = (...columns: string[]) =>
  JSON.stringify({
    type: "array",
    items: {
      type: "object",
      properties: Object.fromEntries(
        columns.map((c) => [c, { type: "string" }]),
      ),
    },
  });
const schemaOf = (props: Record<string, unknown>) =>
  JSON.stringify({
    $defs: { g: { type: "object", properties: props } },
    allOf: [{ $ref: "#/$defs/g" }],
  });
const file = (schema?: string) => ({
  type: "string",
  format: "file-path",
  ...(schema === undefined ? {} : { schema }),
});

async function open(files: Record<string, string>) {
  const { model } = await diagnoseFiles(
    Object.entries(files).map(([path, text]) => ({ path, text })),
  );
  const { diagnoser } = await diagnoseFiles(
    Object.entries(files).map(([path, text]) => ({ path, text })),
    undefined,
    registryFoldersOf(model),
  );
  const text = files["nextflow_schema.json"];
  return {
    diagnoser,
    view: samplesheetsView({
      model,
      entryPath: "main.nf",
      schema: text === undefined ? null : readSchema(text),
      info: diagnoser.samplesheets(),
    }),
  };
}

const FILES = {
  "main.nf": MAIN,
  "lib.nf": LIB,
  "pipelines/greet/main.nf": INCLUDED,
  "nextflow_schema.json": schemaOf({
    reads: file("assets/shared.json"),
    sheets: file("assets/shared.json"),
    ref: file("assets/bad.json"),
    lost: file("assets/gone.json"),
    far: file("https://example.org/s.json"),
    only: file(),
  }),
  "assets/shared.json": sheet("id"),
  "assets/bad.json": '{ "type": "object" }\n',
  "assets/schema_b.json": sheet("a", "b"),
  "assets/schema_a.json": sheet(),
  "assets/other.json": '{ "type": "array" }\n',
  "assets/broken.json": '{ "items": "array"\n',
  ".nf-builder/sheet.json": sheet("x"),
  "modules/nf-core/x/main.nf": "nextflow.enable.types = true\n",
  "modules/nf-core/x/meta.yml": "name: x\n",
  "modules/nf-core/x/schema.json": sheet("x"),
  "pipelines/greet/assets/s.json": sheet("x"),
  "pipelines/loose/main.nf": INCLUDED,
  "pipelines/loose/assets/s.json": sheet("x"),
  "sub/tally/main.nf": INCLUDED.replace("who", "whom"),
  "sub/tally/s.json": sheet("x"),
};

describe("F-721 samplesheets view", () => {
  it("F-721 step 2 FI-13: linked and unlinked groups", async () => {
    const { view } = await open(FILES);
    expect(view.script).toBe("main.nf");
    expect(view.schema).toBe("ok");
    expect(
      view.linked.map((r) => [r.param, r.path, r.status, r.columns]),
    ).toEqual([
      ["reads", "assets/shared.json", "ok", 1],
      ["sheets", "assets/shared.json", "ok", 1],
      ["ref", "assets/bad.json", "invalid", null],
      ["lost", "assets/gone.json", "missing", null],
      ["far", null, "outside", null],
    ]);
    expect(view.linked[4]?.value).toBe("https://example.org/s.json");
    expect(view.linked[1]?.record).toEqual({
      name: "Sheet",
      path: "lib.nf",
    });
    expect(view.unlinked).toEqual([
      { path: "assets/schema_a.json", columns: 0 },
      { path: "assets/schema_b.json", columns: 2 },
    ]);
    const files = Object.fromEntries(
      view.files.map((f) => [f.path, f.accepted]),
    );
    expect(files["assets/bad.json"]).toBe(false);
    expect(files["assets/schema_a.json"]).toBe(true);
    expect(files["nextflow_schema.json"]).toBeUndefined();
    expect(files[".nf-builder/sheet.json"]).toBeUndefined();
  });

  it("F-721 step 6 FI-12: the oracle case f721-samplesheets has two linked schemas and one unlinked, with no diagnostics", async () => {
    const dir = join(
      import.meta.dirname,
      "../../../../tools/oracle/cases/f721-samplesheets",
    );
    const { view, diagnoser } = await open(
      Object.fromEntries(
        [
          "main.nf",
          "modules/local/fastqc/main.nf",
          "modules/local/multiqc/main.nf",
          "nextflow.config",
          "nextflow_schema.json",
          "assets/schema_contrasts.json",
          "assets/schema_fubar.json",
          "assets/schema_input.json",
        ].map((path) => [path, readFileSync(join(dir, path), "utf8")]),
      ),
    );
    expect(view.linked.map((r) => [r.param, r.path, r.columns])).toEqual([
      ["reads", "assets/schema_fubar.json", 4],
      ["contrasts", "assets/schema_contrasts.json", 3],
    ]);
    expect(view.unlinked.map((u) => u.path)).toEqual([
      "assets/schema_input.json",
    ]);
    expect(
      diagnoser.all().filter((d) => /^(schema|samplesheet)-/.test(d.code)),
    ).toEqual([]);
  });

  it("F-721 step 3 FI-13: a project with none lists nothing and reports nothing", async () => {
    const { view, diagnoser } = await open({
      "main.nf": "nextflow.enable.types = true\n\nworkflow {\n}\n",
      "data.json": '{ "a": 1 }\n',
    });
    expect(view).toEqual({
      script: "main.nf",
      schema: "missing",
      linked: [],
      unlinked: [],
      params: [],
      files: [{ path: "data.json", accepted: false }],
    });
    expect(
      diagnoser.all().filter((d) => d.code.startsWith("samplesheet-")),
    ).toEqual([]);
  });

  it("F-721 FI-13: params that can name a file, with their record and column count", async () => {
    const { view } = await open(FILES);
    expect(view.params).toEqual([
      {
        name: "reads",
        type: "Channel<Sample>",
        record: { name: "Sample", path: "main.nf", columns: 2 },
        linked: "assets/shared.json",
      },
      {
        name: "sheets",
        type: "Channel<Sheet>",
        record: { name: "Sheet", path: "lib.nf", columns: 1 },
        linked: "assets/shared.json",
      },
      { name: "ref", type: "Path?", record: null, linked: "assets/bad.json" },
      { name: "lost", type: "Path?", record: null, linked: "assets/gone.json" },
      {
        name: "far",
        type: "Path?",
        record: null,
        linked: "https://example.org/s.json",
      },
      { name: "only", type: "", record: null, linked: null },
    ]);
    const unreadable = await open({ ...FILES, "nextflow_schema.json": "[]" });
    expect(unreadable.view.schema).toBe("unreadable");
    // nothing is known to be linked, so every samplesheet schema is listed as not linked
    expect(unreadable.view.linked).toEqual([]);
    expect(unreadable.view.unlinked.map((u) => u.path)).toEqual([
      "assets/schema_a.json",
      "assets/schema_b.json",
      "assets/shared.json",
    ]);
  });

  it("F-721 FI-13: differences are counted per param and offers aren't repeated for a shared file", async () => {
    const main = `nextflow.enable.types = true

record Sample {
    id: String
    extra: String
}

params {
    a: Channel<Sample>
    b: Channel<Sample>
}

workflow {
}
`;
    const { view, diagnoser } = await open({
      "main.nf": main,
      "nextflow_schema.json": schemaOf({
        a: file("s.json"),
        b: file("s.json"),
      }),
      "s.json": sheet("id", "more"),
    });
    // a missing column and `id` not required (warnings), the column `more` (a suggestion), for each param
    expect(view.linked.map((r) => [r.warnings, r.suggestions])).toEqual([
      [2, 1],
      [2, 1],
    ]);
    expect(
      diagnoser
        .samplesheets()
        .offers.get("s.json")
        ?.map((o) => o.name),
    ).toEqual(["extra"]);
  });

  it("F-721 FI-13: a `schema` that isn't a string gets a row named by its text, like a name outside the project", async () => {
    const { view } = await open({
      "main.nf": MAIN,
      "nextflow_schema.json": schemaOf({
        reads: { type: "string", schema: 5 },
        ref: true,
      }),
    });
    expect(
      view.linked.map((r) => [r.param, r.value, r.path, r.status]),
    ).toEqual([["reads", "5", null, "outside"]]);
    expect(view.params.find((p) => p.name === "ref")?.badEntry).toBe(true);
    expect(
      view.params.find((p) => p.name === "reads")?.badEntry,
    ).toBeUndefined();
  });
});
