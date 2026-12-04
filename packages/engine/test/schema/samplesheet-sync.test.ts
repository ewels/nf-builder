import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Diagnostic, TextEdit } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { diagnoseFiles } from "../diagnostics/open";

const TEMPLATE = join(
  __dirname,
  "../../../lang-2610/templates/samplesheet-multiqc",
);
const read = (path: string) => readFileSync(join(TEMPLATE, path), "utf8");
const SHEET_PATH = "assets/schema_input.json";
const MAIN = read("main.nf");
const SCHEMA = read("nextflow_schema.json");
const SHEET = read(SHEET_PATH);

const apply = (text: string, edits: readonly TextEdit[]) => {
  let out = text;
  for (const e of [...edits].sort((a, b) => b.start - a.start))
    out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return out;
};
const sync = (list: readonly Diagnostic[]) =>
  list.filter((d) => d.code.startsWith("samplesheet-"));

async function open(
  over: { main?: string; sheet?: string | null; schema?: string } = {},
) {
  const sheet = over.sheet === undefined ? SHEET : over.sheet;
  const main = over.main ?? MAIN;
  const schema = over.schema ?? SCHEMA;
  const { diagnoser } = await diagnoseFiles([
    { path: "main.nf", text: main },
    { path: "nextflow_schema.json", text: schema },
    ...(sheet === null ? [] : [{ path: SHEET_PATH, text: sheet }]),
  ]);
  return { diagnoser, main, schema, sheet: sheet ?? "" };
}

const sheetWith = (mutate: (items: Record<string, any>) => void): string => {
  const json = JSON.parse(SHEET);
  mutate(json.items);
  return `${JSON.stringify(json, null, 2)}\n`;
};

describe("F-603 samplesheet sync", () => {
  it("F-603 step 1: a field added to Sample gives samplesheet-missing-column on the field, whose fix adds the column (required when not nullable)", async () => {
    const main = MAIN.replace(
      "    fastq_2: Path?\n",
      "    fastq_2: Path?\n    strandedness: String?\n    lane: Integer\n",
    );
    const { diagnoser, sheet } = await open({ main });
    const found = sync(diagnoser.file("main.nf"));
    expect(found.map((d) => [d.code, d.severity])).toEqual([
      ["samplesheet-missing-column", "warning"],
      ["samplesheet-missing-column", "warning"],
    ]);
    const [first, second] = found as [Diagnostic, Diagnostic];
    expect(main.slice(first.range.start, first.range.end)).toBe("strandedness");
    expect(first.fix?.title).toBe(
      "Add column `strandedness` to assets/schema_input.json",
    );
    expect(first.fix?.path).toBe(SHEET_PATH);
    const a = JSON.parse(apply(sheet, first.fix?.edits ?? [])).items;
    expect(a.properties.strandedness).toEqual({ type: "string" });
    expect(a.required).toEqual(["id", "fastq_1"]);
    const b = JSON.parse(apply(sheet, second.fix?.edits ?? [])).items;
    expect(b.properties.lane).toEqual({ type: "integer" });
    expect(b.required).toEqual(["id", "fastq_1", "lane"]);
    // a Path field gets file-path and exists
    const path = await open({
      main: MAIN.replace(
        "    fastq_2: Path?\n",
        "    fastq_2: Path?\n    bed: Path\n",
      ),
    });
    const d = sync(path.diagnoser.file("main.nf"))[0] as Diagnostic;
    expect(
      JSON.parse(apply(path.sheet, d.fix?.edits ?? [])).items.properties.bed,
    ).toEqual({ type: "string", format: "file-path", exists: true });
  });

  it("FI-13 a column with no field gives samplesheet-extra-column (suggestion) whose fix adds a nullable field when the column isn't required", async () => {
    const sheet = sheetWith((items) => {
      items.properties.strandedness = { type: "string" };
      items.properties.lane = { type: "integer" };
      items.required.push("lane");
    });
    const { diagnoser, main } = await open({ sheet });
    const found = sync(diagnoser.file(SHEET_PATH));
    expect(found.map((d) => [d.code, d.severity])).toEqual([
      ["samplesheet-extra-column", "suggestion"],
      ["samplesheet-extra-column", "suggestion"],
    ]);
    const [a, b] = found as [Diagnostic, Diagnostic];
    expect(sheet.slice(a.range.start, a.range.end)).toBe('"strandedness"');
    expect(a.fix?.title).toBe("Add `strandedness` to the Sample record");
    expect(a.fix?.path).toBe("main.nf");
    expect(apply(main, a.fix?.edits ?? [])).toBe(
      main.replace(
        "    fastq_2: Path?\n",
        "    fastq_2: Path?\n    strandedness: String?\n",
      ),
    );
    expect(apply(main, b.fix?.edits ?? [])).toContain("    lane: Integer\n");
  });

  it("FI-13 samplesheet-column-type with a fix that retypes the field", async () => {
    const sheet = sheetWith((items) => {
      items.properties.id = { type: "integer" };
    });
    const { diagnoser, main } = await open({ sheet });
    const found = sync(diagnoser.file("main.nf"));
    expect(found.map((d) => d.code)).toEqual(["samplesheet-column-type"]);
    const d = found[0] as Diagnostic;
    expect(d.severity).toBe("warning");
    expect(main.slice(d.range.start, d.range.end)).toBe("String");
    expect(d.fix?.title).toBe("Change `id` to Integer");
    expect(apply(main, d.fix?.edits ?? [])).toBe(
      main.replace("id: String", "id: Integer"),
    );
    // a Path? field keeps its question mark; a String field accepts a file-path column
    const f2 = await open({
      sheet: sheetWith((items) => {
        items.properties.fastq_2 = { type: "boolean" };
        items.properties.id = { type: "string", format: "file-path" };
      }),
    });
    const list = sync(f2.diagnoser.file("main.nf"));
    expect(list.map((x) => x.code)).toEqual(["samplesheet-column-type"]);
    expect(apply(main, list[0]?.fix?.edits ?? [])).toContain(
      "fastq_2: Boolean?",
    );
  });

  it("FI-13 samplesheet-column-required both ways (warning and suggestion)", async () => {
    const sheet = sheetWith((items) => {
      items.required = ["fastq_1", "fastq_2"];
    });
    const { diagnoser, sheet: text } = await open({ sheet });
    const found = sync(diagnoser.file("main.nf"));
    expect(found.map((d) => [d.code, d.severity])).toEqual([
      ["samplesheet-column-required", "warning"],
      ["samplesheet-column-required", "suggestion"],
    ]);
    const [id, fastq2] = found as [Diagnostic, Diagnostic];
    expect(id.fix?.title).toBe(
      "Make `id` required in assets/schema_input.json",
    );
    expect(JSON.parse(apply(text, id.fix?.edits ?? [])).items.required).toEqual(
      ["fastq_1", "fastq_2", "id"],
    );
    expect(fastq2.fix?.title).toBe(
      "Make `fastq_2` optional in assets/schema_input.json",
    );
    expect(
      JSON.parse(apply(text, fastq2.fix?.edits ?? [])).items.required,
    ).toEqual(["fastq_1"]);
  });

  it("FI-13 a missing referenced file warns samplesheet-schema-missing with no fix", async () => {
    const { diagnoser, schema } = await open({ sheet: null });
    const found = sync(diagnoser.file("nextflow_schema.json"));
    expect(found.map((d) => [d.code, d.severity])).toEqual([
      ["samplesheet-schema-missing", "warning"],
    ]);
    const d = found[0] as Diagnostic;
    expect(schema.slice(d.range.start, d.range.end)).toBe(
      '"assets/schema_input.json"',
    );
    expect(d.fix).toBeUndefined();
  });

  it("FI-13 no sync diagnostics without a link, or when the samplesheet JSON is invalid", async () => {
    const noLink = await open({
      schema: SCHEMA.replace(
        '          "schema": "assets/schema_input.json",\n',
        "",
      ),
      sheet: sheetWith((items) => {
        items.properties.extra = { type: "string" };
      }),
    });
    for (const p of ["main.nf", SHEET_PATH, "nextflow_schema.json"])
      expect(sync(noLink.diagnoser.file(p)), p).toEqual([]);
    const broken = await open({
      main: MAIN.replace(
        "    fastq_2: Path?\n",
        "    fastq_2: Path?\n    x: String\n",
      ),
      sheet: "{",
    });
    expect(sync(broken.diagnoser.file("main.nf"))).toEqual([]);
    expect(broken.diagnoser.file(SHEET_PATH).map((d) => d.code)).toEqual([
      "schema-json",
    ]);
  });

  it("FI-13 a record in a registry folder gets the diagnostic without a record fix", async () => {
    const record = MAIN.slice(
      MAIN.indexOf("/**\n * One row"),
      MAIN.indexOf("params {"),
    );
    const folder = "modules/nf-core/types";
    const main = MAIN.replace(record, "").replace(
      "include { FASTQC }",
      "include { Sample } from './modules/nf-core/types/main.nf'\ninclude { FASTQC }",
    );
    const types = `nextflow.enable.types = true\n\n${record}`.replace(
      "id: String",
      "id: Integer",
    );
    const { diagnoser: registered } = await diagnoseFiles(
      [
        { path: "main.nf", text: main },
        { path: "nextflow_schema.json", text: SCHEMA },
        { path: SHEET_PATH, text: SHEET },
        { path: `${folder}/main.nf`, text: types },
      ],
      undefined,
      [{ path: folder, module: "nf-core/types" }],
    );
    const found = sync(registered.file(`${folder}/main.nf`));
    expect(found.map((d) => d.code)).toEqual(["samplesheet-column-type"]);
    expect(found[0]?.fix).toBeUndefined();
    // the same project outside a registry folder has the fix
    const { diagnoser: local } = await diagnoseFiles([
      { path: "main.nf", text: main },
      { path: "nextflow_schema.json", text: SCHEMA },
      { path: SHEET_PATH, text: SHEET },
      { path: `${folder}/main.nf`, text: types },
    ]);
    expect(sync(local.file(`${folder}/main.nf`))[0]?.fix?.title).toBe(
      "Change `id` to String",
    );
  });

  it("FI-13 the add-field fix is withheld for a last field on the line of `}`, an open block comment, and a record with no fields", async () => {
    const sheet = sheetWith((items) => {
      items.properties.extra = { type: "string" };
    });
    const record = (body: string) =>
      MAIN.replace(
        /record Sample \{[\s\S]*?\n\}\n/,
        `record Sample {${body}}\n`,
      );
    const layouts: Record<string, string> = {
      "closing brace on the line": " id: String ",
      "open block comment":
        "\n    id: String /* a note\n    over two lines */\n",
    };
    for (const [name, body] of Object.entries(layouts)) {
      const { diagnoser } = await open({ main: record(body), sheet });
      const found = sync(diagnoser.file(SHEET_PATH)).find(
        (d) =>
          d.code === "samplesheet-extra-column" &&
          d.message.includes("`extra`"),
      );
      expect(found, name).toBeDefined();
      expect(found?.fix, name).toBeUndefined();
    }
    // a record with no fields is a syntax error ("Missing record body"), so it never links: no finding, so no fix
    const empty = await open({ main: record("\n"), sheet });
    expect(sync(empty.diagnoser.file(SHEET_PATH)).filter((d) => d.fix)).toEqual(
      [],
    );
    // a closed comment on the last field's line is fine: the field goes on the next line
    const closed = record("\n    id: String // the name\n");
    const { diagnoser } = await open({ main: closed, sheet });
    const fix = sync(diagnoser.file(SHEET_PATH)).find(
      (d) =>
        d.code === "samplesheet-extra-column" && d.message.includes("`extra`"),
    )?.fix;
    expect(apply(closed, fix?.edits ?? [])).toBe(
      closed.replace("// the name\n", "// the name\n    extra: String?\n"),
    );
  });

  it("FI-13 a referenced file that isn't JSON says so instead of doesn't exist", async () => {
    const { diagnoser } = await diagnoseFiles([
      { path: "main.nf", text: MAIN },
      {
        path: "nextflow_schema.json",
        text: SCHEMA.replace("schema_input.json", "samplesheet.csv"),
      },
      { path: "assets/samplesheet.csv", text: "id,reads\n" },
    ]);
    const found = sync(diagnoser.file("nextflow_schema.json"));
    expect(found.map((d) => d.code)).toEqual(["samplesheet-schema-missing"]);
    expect(found[0]?.message).toContain("isn't a JSON samplesheet schema");
  });

  it("FI-13 two params sharing one samplesheet schema report each finding once", async () => {
    const json = JSON.parse(SCHEMA);
    const props = json.$defs.input_output_options.properties;
    props.again = { ...props.input };
    const main = MAIN.replace(
      "    input: Channel<Sample>\n",
      "    input: Channel<Sample>\n    again: Channel<Sample>\n",
    );
    const { diagnoser } = await open({
      main,
      schema: JSON.stringify(json, null, 2),
      sheet: sheetWith((items) => {
        items.properties.id = { type: "integer" };
      }),
    });
    expect(
      sync(diagnoser.file("main.nf")).filter(
        (d) => d.code === "samplesheet-column-type",
      ),
    ).toHaveLength(1);
  });

  it("the samplesheet template has no samplesheet diagnostics", async () => {
    const { diagnoser } = await open();
    for (const p of ["main.nf", SHEET_PATH, "nextflow_schema.json"])
      expect(sync(diagnoser.file(p)), p).toEqual([]);
    expect(
      diagnoser.file(SHEET_PATH).filter((d) => d.severity !== "suggestion"),
    ).toEqual([]);
  });
});
