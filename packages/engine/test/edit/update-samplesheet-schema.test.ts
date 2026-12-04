import type { SamplesheetColumn, SamplesheetForm } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { readSamplesheetSchema } from "../../src/schema/samplesheet-document";
import { accepted, refused, stateFor, texts } from "./helpers";

const PATH = "assets/schema_input.json";
const SHEET = `{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "Samplesheet",
  "type": "array",
  "uniqueItems": true,
  "items": {
    "type": "object",
    "required": ["sample", "fastq_1"],
    "properties": {
      "sample": {
        "type": "string",
        "pattern": "^\\\\S+$",
        "meta": ["id"]
      },
      "fastq_1": {
        "type": "string",
        "format": "file-path",
        "exists": true
      },
      "lanes": {
        "type": "integer",
        "default": 1
      }
    }
  }
}
`;
const MAIN = `nextflow.enable.types = true

record Sample {
    sample: String
    fastq_1: Path
}

params {
    input: Channel<Sample>
}

workflow {
}
`;

const blank = (
  name: string,
  over: Partial<SamplesheetColumn> = {},
): SamplesheetColumn => ({
  origin: null,
  name,
  type: "string",
  default: null,
  description: "",
  helpText: "",
  enum: null,
  pattern: "",
  format: "",
  required: false,
  hidden: false,
  editable: true,
  exists: false,
  errorMessage: "",
  ...over,
});

const open = async (sheet: string = SHEET) => {
  const state = await stateFor({ "main.nf": MAIN, [PATH]: sheet });
  const form = readSamplesheetSchema(sheet).form as SamplesheetForm;
  return { state, form };
};

async function write(
  mutate: (form: SamplesheetForm) => SamplesheetForm,
  sheet: string = SHEET,
) {
  const { state, form } = await open(sheet);
  const r = accepted(state, {
    kind: "updateSamplesheetSchema",
    path: PATH,
    form: mutate(form),
  });
  const text = r.files.find((f) => f.path === PATH)?.text ?? "";
  JSON.parse(text);
  return {
    text,
    back: readSamplesheetSchema(text).form as SamplesheetForm,
    state,
    r,
  };
}

const set = (
  form: SamplesheetForm,
  index: number,
  over: Partial<SamplesheetColumn>,
): SamplesheetForm => ({
  columns: form.columns.map((c, i) => (i === index ? { ...c, ...over } : c)),
});

describe("F-603 UpdateSamplesheetSchema", () => {
  it("FI-13 one changed column splices only that entry", async () => {
    const { text } = await write((f) => set(f, 2, { default: 2 }));
    expect(text).toBe(SHEET.replace('"default": 1', '"default": 2'));
  });

  it("FI-13 a column's description, exists and errorMessage are written in order", async () => {
    const { text, back } = await write((f) =>
      set(f, 0, {
        exists: true,
        errorMessage: "No spaces",
        description: "The name",
      }),
    );
    const entry = text.slice(
      text.indexOf('"sample": {'),
      text.indexOf('"fastq_1": {'),
    );
    const keys = [...entry.matchAll(/^ {8}"(\w+)":/gm)].map((m) => m[1]);
    expect(keys).toEqual([
      "type",
      "exists",
      "pattern",
      "description",
      "errorMessage",
      "meta",
    ]);
    expect(back.columns[0]).toMatchObject({
      exists: true,
      errorMessage: "No spaces",
      description: "The name",
    });
  });

  it("FI-13 add, remove, rename and reorder columns (required follows)", async () => {
    const { text, back } = await write((f) => ({
      columns: [
        f.columns[2] as SamplesheetColumn,
        {
          ...(f.columns[1] as SamplesheetColumn),
          name: "reads",
          required: true,
        },
        blank("strandedness", { required: true }),
        blank("note", { type: "boolean" }),
      ],
    }));
    expect(back.columns.map((c) => [c.name, c.required])).toEqual([
      ["lanes", false],
      ["reads", true],
      ["strandedness", true],
      ["note", false],
    ]);
    // sample was removed, so it leaves `required`; fastq_1 was renamed, so `reads` takes its place
    expect(JSON.parse(text).items.required).toEqual(["reads", "strandedness"]);
    expect(text).toContain('"uniqueItems": true');
    expect(text.endsWith("\n")).toBe(true);
  });

  it("FI-13 adding to a schema with no properties creates them", async () => {
    const sheet =
      '{\n  "type": "array",\n  "items": {\n    "type": "object"\n  }\n}\n';
    const { back } = await write(
      () => ({ columns: [blank("id", { required: true })] }),
      sheet,
    );
    expect(back.columns.map((c) => [c.name, c.required])).toEqual([
      ["id", true],
    ]);
  });

  it("FI-13 unknown keys are kept", async () => {
    const { text } = await write((f) => set(f, 0, { pattern: "^x$" }));
    expect(text).toContain('"meta": ["id"]');
    expect(text).toContain('"uniqueItems": true');
  });

  it("FI-13 a column rename leaves the record unchanged", async () => {
    const { r, state } = await write((f) => set(f, 0, { name: "id" }));
    expect(r.files.map((f) => f.path)).toEqual([PATH]);
    expect(texts(state)["main.nf"]).toBe(MAIN);
  });

  it("FI-13 refuses invalid JSON, not-array, duplicates, an empty name, an edited uneditable row and no change", async () => {
    const { state, form } = await open();
    const go = (s: typeof state, f: SamplesheetForm, path = PATH) =>
      refused(s, { kind: "updateSamplesheetSchema", path, form: f }).message;
    const bad = await stateFor({ "main.nf": MAIN, [PATH]: "{" });
    expect(go(bad, form)).toMatch(/Fix the JSON in the Code view/);
    const obj = await stateFor({
      "main.nf": MAIN,
      [PATH]: '{"type": "object"}',
    });
    expect(go(obj, form)).toMatch(
      /isn't a samplesheet schema.*Nothing was changed/,
    );
    expect(go(state, { columns: [...form.columns, blank("lanes")] })).toMatch(
      /lanes appears twice/,
    );
    expect(go(state, { columns: [...form.columns, blank(" ")] })).toMatch(
      /needs a name/,
    );
    expect(go(state, form)).toMatch(/nothing to change/);
    expect(go(state, form, "assets/missing.json")).toMatch(/doesn't exist/);
    const weird = SHEET.replace(
      '"lanes": {\n        "type": "integer",\n        "default": 1\n      }',
      '"lanes": {\n        "type": ["integer", "null"]\n      }',
    );
    const w = await open(weird);
    expect(w.form.columns[2]?.editable).toBe(false);
    expect(go(w.state, set(w.form, 2, { description: "x" }))).toMatch(
      /can't edit/,
    );
    // an uneditable row that only moves (or changes `required`) is allowed
    accepted(w.state, {
      kind: "updateSamplesheetSchema",
      path: PATH,
      form: set(w.form, 2, { required: true }),
    });
  });
});
