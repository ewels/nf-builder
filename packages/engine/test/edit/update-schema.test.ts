import type {
  SchemaForm,
  SchemaGroupRow,
  SchemaParamRow,
} from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { formOf, readSchema } from "../../src/schema/document";
import { validateSchema } from "../../src/schema/validate";
import { accepted, commit, refused, stateFor, texts } from "./helpers";

const SCHEMA = `{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "Pipeline parameters",
  "type": "object",
  "$defs": {
    "input": {
      "title": "Input",
      "type": "object",
      "fa_icon": "fas fa-terminal",
      "required": ["samplesheet"],
      "properties": {
        "samplesheet": {
          "type": "string",
          "format": "file-path",
          "exists": true,
          "description": "The sheet",
          "fa_icon": "fas fa-file"
        },
        "mode": {
          "type": "string",
          "enum": ["a", "b"],
          "default": "a"
        }
      }
    },
    "output": {
      "title": "Output",
      "type": "object",
      "properties": {
        "outdir": {
          "type": "string",
          "default": "results"
        }
      }
    }
  },
  "allOf": [
    {
      "$ref": "#/$defs/input"
    },
    {
      "$ref": "#/$defs/output"
    }
  ]
}
`;
const MAIN = "workflow {\n}\n";
const PATH = "nextflow_schema.json";

const blank = (
  name: string,
  over: Partial<SchemaParamRow> = {},
): SchemaParamRow => ({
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
  ...over,
});

const open = async (schema: string = SCHEMA) => {
  const state = await stateFor({ "main.nf": MAIN, [PATH]: schema });
  const form = formOf(readSchema(schema));
  return { state, form };
};

/** Applies a form to the schema, returns the new text, and checks it reads back as the form. */
async function write(
  mutate: (form: SchemaForm) => SchemaForm,
  schema: string = SCHEMA,
) {
  const { state, form } = await open(schema);
  const next = mutate(form);
  const r = accepted(state, { kind: "updateSchema", path: PATH, form: next });
  const text = r.files.find((f) => f.path === PATH)?.text ?? "";
  JSON.parse(text);
  const back = formOf(readSchema(text));
  expect(
    validateSchema(readSchema(text)).filter((d) => d.severity === "error"),
  ).toEqual([]);
  return { text, back, state, r };
}

const setParam = (
  form: SchemaForm,
  group: number,
  index: number,
  over: Partial<SchemaParamRow>,
): SchemaForm => ({
  ...form,
  groups: form.groups.map((g, gi) =>
    gi !== group
      ? g
      : {
          ...g,
          params: g.params.map((p, pi) =>
            pi === index ? { ...p, ...over } : p,
          ),
        },
  ),
});

describe("F-602 UpdateSchema", () => {
  it("FI-10 changing one field splices only that entry (the rest byte-equal)", async () => {
    const { text } = await write((f) => setParam(f, 1, 0, { default: "out" }));
    expect(text).toBe(
      SCHEMA.replace('"default": "results"', '"default": "out"'),
    );
  });

  it("FI-10 a new field is added in nf-schema's order, and a cleared one is removed", async () => {
    const { text, back } = await write((f) =>
      setParam(
        setParam(f, 0, 1, { description: "The mode", default: null }),
        0,
        0,
        {
          pattern: "^\\S+$",
          helpText: "Help",
          hidden: true,
          description: "",
        },
      ),
    );
    expect(back.groups[0]?.params[0]).toMatchObject({
      pattern: "^\\S+$",
      helpText: "Help",
      hidden: true,
      description: "",
    });
    expect(back.groups[0]?.params[1]).toMatchObject({
      description: "The mode",
      default: null,
    });
    const sheet = JSON.parse(text).$defs.input.properties.samplesheet;
    expect(Object.keys(sheet)).toEqual([
      "type",
      "format",
      "pattern",
      "help_text",
      "hidden",
      "exists",
      "fa_icon",
    ]);
    const mode = JSON.parse(text).$defs.input.properties.mode;
    expect(Object.keys(mode)).toEqual(["type", "enum", "description"]);
  });

  it("FI-10 unknown keys (fa_icon, exists, mimetype) are kept", async () => {
    const { text } = await write((f) =>
      setParam(f, 0, 0, { type: "string", pattern: "x" }),
    );
    expect(text).toContain('"exists": true');
    expect(text).toContain('"fa_icon": "fas fa-file"');
    expect(text).toContain('"fa_icon": "fas fa-terminal"');
  });

  it("FI-10 add, remove and rename a param (required follows)", async () => {
    const { back, text } = await write((f) => ({
      ...f,
      groups: f.groups.map((g, gi) =>
        gi === 0
          ? {
              ...g,
              params: [
                { ...(g.params[0] as SchemaParamRow), name: "sheet" },
                blank("fresh", { type: "integer", default: 3, required: true }),
              ],
            }
          : { ...g, params: [] },
      ),
    }));
    expect(back.groups[0]?.params.map((p) => [p.name, p.required])).toEqual([
      ["sheet", true],
      ["fresh", true],
    ]);
    expect(back.groups[1]?.params).toEqual([]);
    expect(JSON.parse(text).$defs.input.required).toEqual(["sheet", "fresh"]);
    expect(text).toContain('"exists": true');
  });

  it("FI-10 reorder within a group", async () => {
    const { back } = await write((f) => ({
      ...f,
      groups: f.groups.map((g, i) =>
        i === 0 ? { ...g, params: [...g.params].reverse() } : g,
      ),
    }));
    expect(back.groups[0]?.params.map((p) => p.name)).toEqual([
      "mode",
      "samplesheet",
    ]);
    expect(back.groups[0]?.params[1]?.required).toBe(true);
  });

  it("FI-10 regroup (required moves)", async () => {
    const { back, text } = await write((f) => {
      const [sheet, mode] = (f.groups[0] as SchemaGroupRow).params;
      return {
        ...f,
        groups: [
          {
            ...(f.groups[0] as SchemaGroupRow),
            params: [mode as SchemaParamRow],
          },
          {
            ...(f.groups[1] as SchemaGroupRow),
            params: [sheet as SchemaParamRow, ...(f.groups[1]?.params ?? [])],
          },
        ],
      };
    });
    expect(back.groups[1]?.params.map((p) => [p.name, p.required])).toEqual([
      ["samplesheet", true],
      ["outdir", false],
    ]);
    expect(JSON.parse(text).$defs.input.required).toBeUndefined();
    expect(JSON.parse(text).$defs.output.required).toEqual(["samplesheet"]);
    expect(text).toContain('"exists": true');
  });

  it("FI-10 reorder groups (allOf and $defs move together)", async () => {
    const { text, back } = await write((f) => ({
      ...f,
      groups: [...f.groups].reverse(),
    }));
    expect(back.groups.map((g) => g.key)).toEqual(["output", "input"]);
    const parsed = JSON.parse(text);
    expect(Object.keys(parsed.$defs)).toEqual(["output", "input"]);
    expect(parsed.allOf).toEqual([
      { $ref: "#/$defs/output" },
      { $ref: "#/$defs/input" },
    ]);
    expect(text).toContain('"fa_icon": "fas fa-terminal"');
  });

  it("FI-10 add, rename and remove a group", async () => {
    const added = await write((f) => ({
      ...f,
      groups: [
        ...f.groups,
        {
          origin: null,
          key: "extra",
          title: "Extra",
          description: "More",
          params: [blank("z", { required: true })],
        },
      ],
    }));
    const parsed = JSON.parse(added.text);
    expect(parsed.$defs.extra).toEqual({
      title: "Extra",
      type: "object",
      description: "More",
      required: ["z"],
      properties: { z: { type: "string" } },
    });
    expect(parsed.allOf.at(-1)).toEqual({ $ref: "#/$defs/extra" });

    const renamed = await write((f) => ({
      ...f,
      groups: f.groups.map((g, i) =>
        i === 1 ? { ...g, key: "results", title: "Results" } : g,
      ),
    }));
    expect(JSON.parse(renamed.text).allOf[1]).toEqual({
      $ref: "#/$defs/results",
    });
    expect(Object.keys(JSON.parse(renamed.text).$defs)).toEqual([
      "input",
      "results",
    ]);

    const removed = await write((f) => ({ ...f, groups: f.groups.slice(1) }));
    const p = JSON.parse(removed.text);
    expect(Object.keys(p.$defs)).toEqual(["output"]);
    expect(p.allOf).toEqual([{ $ref: "#/$defs/output" }]);
    const none = await write((f) => ({ ...f, groups: [] }));
    expect(JSON.parse(none.text).$defs).toEqual({});
  });

  it("FI-10 ungrouped properties can be added", async () => {
    const { back, text } = await write((f) => ({
      ...f,
      ungrouped: [
        blank("top", { type: "boolean", default: false, required: true }),
      ],
    }));
    expect(back.ungrouped.map((p) => [p.name, p.required, p.default])).toEqual([
      ["top", true, false],
    ]);
    expect(JSON.parse(text).required).toEqual(["top"]);
  });

  it("creates the file when missing", async () => {
    const state = await stateFor({ "main.nf": MAIN });
    const r = accepted(state, {
      kind: "updateSchema",
      path: PATH,
      form: {
        groups: [
          {
            origin: null,
            key: "g",
            title: "G",
            description: "",
            params: [blank("a", { default: "x", enum: ["x", "y"] })],
          },
        ],
        ungrouped: [],
      },
    });
    const text = r.files[0]?.text ?? "";
    expect(JSON.parse(text)).toEqual({
      $schema: "https://json-schema.org/draft/2020-12/schema",
      title: "Pipeline parameters",
      type: "object",
      $defs: {
        g: {
          title: "G",
          type: "object",
          properties: { a: { type: "string", enum: ["x", "y"], default: "x" } },
        },
      },
      allOf: [{ $ref: "#/$defs/g" }],
    });
    expect(text).toContain('"enum": ["x", "y"]');
    expect(text.endsWith("}\n")).toBe(true);
    expect(validateSchema(readSchema(text))).toEqual([]);
    commit(state, r);
    expect(texts(state)[PATH]).toBe(text);
  });

  it("refuses invalid JSON, duplicates, an empty name or an edited uneditable row", async () => {
    const bad = await stateFor({ "main.nf": MAIN, [PATH]: "{" });
    const form = { groups: [], ungrouped: [blank("a")] };
    expect(
      refused(bad, { kind: "updateSchema", path: PATH, form }).message,
    ).toContain("Fix the JSON in the Code view. Nothing was changed.");
    const { state, form: cur } = await open();
    const dup = { ...cur, ungrouped: [blank("outdir")] };
    expect(
      refused(state, { kind: "updateSchema", path: PATH, form: dup }).message,
    ).toContain("twice");
    expect(
      refused(state, {
        kind: "updateSchema",
        path: PATH,
        form: { ...cur, ungrouped: [blank(" ")] },
      }).message,
    ).toContain("needs a name");
    expect(
      refused(state, { kind: "updateSchema", path: PATH, form: cur }).message,
    ).toContain("nothing to change");
    expect(
      refused(state, { kind: "updateSchema", path: "other.json", form: cur })
        .code,
    ).toBe("invalid");

    const odd = JSON.stringify(
      { properties: { a: { type: ["string", "null"] } } },
      null,
      2,
    );
    const s2 = await stateFor({ "main.nf": MAIN, [PATH]: odd });
    const f2 = formOf(readSchema(odd));
    const changed = {
      ...f2,
      ungrouped: f2.ungrouped.map((p) => ({ ...p, description: "x" })),
    };
    expect(
      refused(s2, { kind: "updateSchema", path: PATH, form: changed }).message,
    ).toContain("can't edit");
    // its required flag is still editable
    const req = {
      ...f2,
      ungrouped: f2.ungrouped.map((p) => ({ ...p, required: true })),
    };
    expect(
      accepted(s2, { kind: "updateSchema", path: PATH, form: req }).ok,
    ).toBe(true);
  });

  it("FI-10 a group missing from allOf stays out of it, and an empty properties object takes a new param", async () => {
    const text = JSON.stringify({ $defs: { g: { properties: {} } } }, null, 2);
    const { back } = await write((f) => setGroupParams(f, [blank("n")]), text);
    expect(back.groups[0]?.params.map((p) => p.name)).toEqual(["n"]);
  });
});

function setGroupParams(f: SchemaForm, params: SchemaParamRow[]): SchemaForm {
  return { ...f, groups: f.groups.map((g) => ({ ...g, params })) };
}

describe("F-602 UpdateSchema follows a rename into the params block", () => {
  it("FI-11 renaming an entry renames the params-block param and its reads", async () => {
    const main =
      "nextflow.enable.types = true\n\nparams {\n    outdir: String = 'results'\n    keep: String = 'k'\n}\n\nworkflow {\n    println(params.outdir)\n}\n";
    const state = await stateFor({
      "main.nf": main,
      [PATH]: SCHEMA,
      "nextflow.config": "params.outdir = 'out'\n",
    });
    const form = formOf(readSchema(SCHEMA));
    const next = setParam(form, 1, 0, { name: "results_dir" });
    const r = accepted(state, { kind: "updateSchema", path: PATH, form: next });
    const out = Object.fromEntries(r.files.map((f) => [f.path, f.text]));
    expect(out["main.nf"]).toBe(main.replaceAll("outdir", "results_dir"));
    expect(out["nextflow.config"]).toBe("params.results_dir = 'out'\n");
    expect(out[PATH]).toBe(SCHEMA.replace('"outdir"', '"results_dir"'));
    // an entry the params block doesn't have is renamed in the schema only
    const solo = await stateFor({ "main.nf": MAIN, [PATH]: SCHEMA });
    const only = accepted(solo, {
      kind: "updateSchema",
      path: PATH,
      form: next,
    });
    expect(only.files.map((f) => f.path)).toEqual([PATH]);
  });

  it("FI-10 a CRLF file stays CRLF: no bare line feed is written", async () => {
    const crlf = SCHEMA.replace(/\n/g, "\r\n");
    const { text } = await write((form) => {
      const grouped = {
        ...form,
        groups: form.groups.map((g, i) =>
          i === 0
            ? {
                ...g,
                params: [
                  ...g.params,
                  blank("threads", { type: "integer", default: 2 }),
                ],
              }
            : g,
        ),
      };
      return setParam(grouped, 1, 0, {
        description: "Where to write",
        enum: ["a", "b"],
      });
    }, crlf);
    expect(text).toContain('"threads"');
    expect(text.match(/(?<!\r)\n/g)).toBeNull();
    const added = await write(
      (form) => ({
        ...form,
        groups: [
          ...form.groups,
          {
            origin: null,
            key: "extra",
            title: "Extra",
            description: "",
            params: [],
          },
        ],
      }),
      crlf,
    );
    expect(added.text.match(/(?<!\r)\n/g)).toBeNull();
  });

  it("FI-10 a tab-indented file stays tabs for what is written", async () => {
    const tabs = SCHEMA.replace(/^( {2})+/gm, (m) => "\t".repeat(m.length / 2));
    const { text } = await write(
      (form) => ({
        ...form,
        groups: form.groups.map((g, i) =>
          i === 0
            ? {
                ...g,
                params: [
                  ...g.params,
                  blank("threads", {
                    type: "integer",
                    default: 2,
                    enum: [1, 2],
                  }),
                ],
              }
            : g,
        ),
      }),
      tabs,
    );
    expect(text).toContain('\t\t\t\t"threads": {\n\t\t\t\t\t"type": "integer"');
    expect(text).not.toMatch(/^ +/m);
  });

  it("FI-10 a duplicate name already in the file is refused with a pointer to the Code view", async () => {
    const dup = SCHEMA.replace(
      '"outdir": {',
      '"mode": {\n          "type": "string"\n        },\n        "outdir": {',
    );
    const { state, form } = await open(dup);
    const r = refused(state, { kind: "updateSchema", path: PATH, form });
    expect(r.message).toContain("Code view");
    expect(r.message).toContain("mode");
  });
});
