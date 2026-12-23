// CreateSamplesheet, LinkSamplesheet and UnlinkSamplesheet (F-721, FI-13, AR-21).
import type { EditCommand } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { createDiagnoser } from "../../src/diagnostics/diagnose";
import { loadLints } from "../../src/diagnostics/lints";
import { createEditState } from "../../src/edit/apply";
import { applyPatches } from "../../src/edit/patches";
import { installedPacks } from "../../src/packs";
import { createProjector } from "../../src/projection/project";
import { accepted, commit, refused, stateFor, texts, version } from "./helpers";

const SCHEMA_PATH = "nextflow_schema.json";
const SHEET_PATH = "assets/schema_reads.json";

const MAIN = `nextflow.enable.types = true

record Sample {
    id: String
    fastq_1: Path
    fastq_2: Path?
    lanes: Integer
}

params {
    reads: Channel<Sample>
    outdir: String = 'results'
    other: Path?
}

workflow {
}
`;

const SHEET = `{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "Samplesheet schema",
  "type": "array",
  "items": {
    "type": "object",
    "required": ["id", "fastq_1", "lanes"],
    "properties": {
      "id": {
        "type": "string"
      },
      "fastq_1": {
        "type": "string",
        "format": "file-path",
        "exists": true
      },
      "fastq_2": {
        "type": "string",
        "format": "file-path",
        "exists": true
      },
      "lanes": {
        "type": "integer"
      }
    }
  }
}
`;

const BLANK = `{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "Samplesheet schema",
  "type": "array",
  "items": {
    "type": "object",
    "properties": {}
  }
}
`;

const NEW_SCHEMA = `{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "Pipeline parameters",
  "type": "object",
  "$defs": {
    "parameters": {
      "title": "Parameters",
      "type": "object",
      "required": ["reads"],
      "properties": {
        "reads": {
          "type": "string",
          "format": "file-path",
          "schema": "assets/schema_reads.json"
        },
        "outdir": {
          "type": "string",
          "default": "results"
        },
        "other": {
          "type": "string",
          "format": "file-path"
        }
      }
    }
  },
  "allOf": [
    {
      "$ref": "#/$defs/parameters"
    }
  ]
}
`;

/** A schema with one group holding `props` (name to the entry's text). */
const schemaWith = (props: Record<string, string>) =>
  `{
  "$defs": {
    "g": {
      "type": "object",
      "properties": {
${Object.entries(props)
  .map(([k, v]) => `        ${JSON.stringify(k)}: ${v}`)
  .join(",\n")}
      }
    }
  },
  "allOf": [{ "$ref": "#/$defs/g" }]
}
`;
const PLAIN = `{
          "type": "string",
          "format": "file-path"
        }`;
const linked = (path: string) => `{
          "type": "string",
          "format": "file-path",
          "schema": "${path}"
        }`;
const KEY = (path: string) => `,
          "schema": "${path}"`;

const create = (
  over: Partial<Extract<EditCommand, { kind: "createSamplesheet" }>> = {},
): EditCommand => ({
  kind: "createSamplesheet",
  param: "reads",
  path: SHEET_PATH,
  columns: "record",
  ...over,
});
const link = (param: string, path: string, from?: string): EditCommand => ({
  kind: "linkSamplesheet",
  param,
  path,
  ...(from === undefined ? {} : { from }),
});
const unlink = (param: string): EditCommand => ({
  kind: "unlinkSamplesheet",
  param,
});

const textOf = (
  r: { files: readonly { path: string; text: string | null }[] },
  path: string,
) => r.files.find((f) => f.path === path)?.text;

describe("F-721 samplesheet commands", () => {
  it("F-721 step 4 FI-13 AR-21: createSamplesheet with a record writes its columns, the link and nextflow_schema.json", async () => {
    const state = await stateFor({ "main.nf": MAIN });
    const r = accepted(state, create());
    expect(r.patches.map((p) => [p.kind, p.path])).toEqual([
      ["create", SHEET_PATH],
      ["create", SCHEMA_PATH],
    ]);
    expect(textOf(r, SHEET_PATH)).toBe(SHEET);
    expect(textOf(r, SCHEMA_PATH)).toBe(NEW_SCHEMA);
  });

  it("F-721 step 4 AR-23: one inverse restores every byte", async () => {
    const cases: Record<string, string>[] = [
      { "main.nf": MAIN },
      { "main.nf": MAIN, [SCHEMA_PATH]: schemaWith({ reads: PLAIN }) },
    ];
    for (const files of cases) {
      const state = await stateFor(files);
      const before = texts(state);
      const r = accepted(state, create());
      commit(state, r);
      const back = applyPatches(
        new Map(Object.entries(texts(state))),
        r.inverse,
      );
      expect(Object.fromEntries(back.files)).toEqual(before);
    }
  });

  it("F-721 step 4 FI-13: an existing schema with no entry for the param gains one entry; with an entry only the schema key", async () => {
    const without = schemaWith({ outdir: '{ "type": "string" }' });
    const a = accepted(
      await stateFor({ "main.nf": MAIN, [SCHEMA_PATH]: without }),
      create(),
    );
    const added = textOf(a, SCHEMA_PATH) as string;
    expect(JSON.parse(added).$defs.g).toEqual({
      type: "object",
      required: ["reads"],
      properties: {
        outdir: { type: "string" },
        reads: {
          type: "string",
          format: "file-path",
          schema: SHEET_PATH,
        },
      },
    });
    expect(added).toContain('"outdir": { "type": "string" }');

    const with_ = schemaWith({ reads: PLAIN });
    const b = accepted(
      await stateFor({ "main.nf": MAIN, [SCHEMA_PATH]: with_ }),
      create(),
    );
    expect(textOf(b, SCHEMA_PATH)).toBe(
      with_.replace('"file-path"', `"file-path"${KEY(SHEET_PATH)}`),
    );
  });

  it("F-721 FI-13: a new entry of type string gets format file-path", async () => {
    const r = accepted(
      await stateFor({
        "main.nf": MAIN,
        [SCHEMA_PATH]: schemaWith({ reads: PLAIN }),
      }),
      create({ param: "outdir", columns: "blank" }),
    );
    expect(
      JSON.parse(textOf(r, SCHEMA_PATH) as string).$defs.g.properties.outdir,
    ).toEqual({
      type: "string",
      format: "file-path",
      default: "results",
      schema: SHEET_PATH,
    });
  });

  it("F-721 FI-13: start blank writes no columns and no required", async () => {
    const r = accepted(
      await stateFor({ "main.nf": MAIN }),
      create({ columns: "blank" }),
    );
    expect(textOf(r, SHEET_PATH)).toBe(BLANK);
  });

  it("F-721 D7: create for a param that names a missing file writes only that file", async () => {
    const r = accepted(
      await stateFor({
        "main.nf": MAIN,
        [SCHEMA_PATH]: schemaWith({ reads: linked(`./${SHEET_PATH}`) }),
      }),
      create(),
    );
    expect(r.patches.map((p) => p.path)).toEqual([SHEET_PATH]);
  });

  it("F-721 step 5 FI-13: linkSamplesheet inserts only the schema key", async () => {
    const lf = schemaWith({ reads: PLAIN });
    const draft7 = `{
  "$schema": "http://json-schema.org/draft-07/schema",
  "definitions": {
    "g": {
      "type": "object",
      "properties": {
        "reads": {
          "type": "string",
          "format": "file-path"
        }
      }
    }
  },
  "allOf": [{ "$ref": "#/definitions/g" }]
}
`;
    const inline = schemaWith({
      reads: '{ "type": "string", "description": "d" }',
    });
    const cases: [string, string][] = [
      [lf, `"file-path"${KEY("x.json")}`],
      [
        lf.replace(/\n/g, "\r\n"),
        `"file-path"${KEY("x.json").replace(/\n/g, "\r\n")}`,
      ],
      [
        lf.replace(/ {2}/g, "\t"),
        `"file-path"${KEY("x.json").replace(/ {2}/g, "\t")}`,
      ],
      [draft7, `"file-path"${KEY("x.json")}`],
    ];
    for (const [before, inserted] of cases) {
      const r = accepted(
        await stateFor({
          "main.nf": MAIN,
          [SCHEMA_PATH]: before,
          "x.json": BLANK,
        }),
        link("reads", "x.json"),
      );
      expect(r.patches.map((p) => p.path)).toEqual([SCHEMA_PATH]);
      expect(textOf(r, SCHEMA_PATH)).toBe(
        before.replace('"file-path"', inserted),
      );
    }
    const r = accepted(
      await stateFor({
        "main.nf": MAIN,
        [SCHEMA_PATH]: inline,
        "x.json": BLANK,
      }),
      link("reads", "x.json"),
    );
    expect(textOf(r, SCHEMA_PATH)).toBe(
      inline.replace('"string",', '"string", "schema": "x.json",'),
    );
  });

  it("F-721 FI-13: link with from moves the key in one patch; a sharing param keeps its own", async () => {
    const before = schemaWith({
      reads: linked("x.json"),
      outdir: linked("x.json"),
      other: PLAIN,
    });
    const r = accepted(
      await stateFor({
        "main.nf": MAIN,
        [SCHEMA_PATH]: before,
        "x.json": BLANK,
      }),
      link("other", "x.json", "reads"),
    );
    expect(r.patches).toHaveLength(1);
    expect(textOf(r, SCHEMA_PATH)).toBe(
      schemaWith({
        reads: PLAIN,
        outdir: linked("x.json"),
        other: linked("x.json"),
      }),
    );
  });

  it("F-721 FI-13: unlink keeps the file, and link then unlink restores the bytes", async () => {
    const before = schemaWith({ reads: PLAIN });
    const state = await stateFor({
      "main.nf": MAIN,
      [SCHEMA_PATH]: before,
      "x.json": BLANK,
    });
    commit(state, accepted(state, link("reads", "x.json")));
    const r = accepted(state, unlink("reads"));
    expect(r.patches.map((p) => p.path)).toEqual([SCHEMA_PATH]);
    commit(state, r);
    expect(texts(state)[SCHEMA_PATH]).toBe(before);
    expect(texts(state)["x.json"]).toBe(BLANK);
  });

  it("F-721 FI-13: a `schema` that isn't a string can be unlinked", async () => {
    const state = await stateFor({
      "main.nf": MAIN,
      [SCHEMA_PATH]: schemaWith({
        reads: `{
          "type": "string",
          "schema": 5
        }`,
      }),
    });
    commit(state, accepted(state, unlink("reads")));
    expect(texts(state)[SCHEMA_PATH]).not.toContain('"schema"');
  });

  const stops = " Nothing was changed.";
  const json = schemaWith({
    reads: PLAIN,
    outdir: linked("y.json"),
    bad: "true",
  });
  const rows: [string, EditCommand, string, string?][] = [
    ["a taken path", create({ path: "x.json" }), "x.json already exists."],
    [
      "a path outside",
      create({ path: "../a.json" }),
      '"../a.json" isn\'t a valid path',
    ],
    [
      "a managed path",
      create({ path: ".nf-builder/a.json" }),
      "nf-builder keeps .nf-builder/ up to date itself.",
    ],
    [
      "a path under a file",
      create({ path: "x.json/a.json" }),
      "x.json is a file",
    ],
    [
      "create without .json",
      create({ path: "a.txt" }),
      "A samplesheet schema is a JSON file, so its name ends in .json.",
    ],
    [
      "link without .json",
      link("reads", "main.nf"),
      "A samplesheet schema is a JSON file, so its name ends in .json.",
    ],
    [
      "create the root schema",
      create({ path: SCHEMA_PATH }),
      "nextflow_schema.json describes the parameters, so it can't describe a samplesheet. Choose another file.",
    ],
    [
      "link the root schema",
      link("reads", SCHEMA_PATH),
      "nextflow_schema.json describes the parameters, so it can't describe a samplesheet. Choose another file.",
    ],
    [
      "link a path that isn't normal",
      link("reads", "./x.json"),
      "`./x.json` isn't a path inside the project.",
    ],
    [
      "create a placeholder path",
      create({ path: "${a}.json" }),
      "`${a}.json` isn't a path inside the project.",
    ],
    [
      "link a missing file",
      link("reads", "no.json"),
      "`no.json` doesn't exist.",
      "not-found",
    ],
    [
      "link a managed file",
      link("reads", ".nf-builder/s.json"),
      "nf-builder keeps .nf-builder/ up to date itself. Choose another file.",
    ],
    [
      "create for an unknown param",
      create({ param: "nope" }),
      "There is no parameter `nope` in `main.nf` or nextflow_schema.json.",
      "not-found",
    ],
    [
      "link an unknown param",
      link("nope", "x.json"),
      "There is no parameter `nope` in `main.nf` or nextflow_schema.json.",
      "not-found",
    ],
    [
      "create for a param with another file",
      create({ param: "outdir" }),
      "--`outdir` already uses `y.json`. Unlink it first.",
    ],
    [
      "link a param with another file",
      link("outdir", "x.json"),
      "--`outdir` already uses `y.json`. Unlink it first.",
    ],
    [
      "link the same file again",
      link("outdir", "y.json"),
      "--`outdir` already uses `y.json`.",
    ],
    [
      "record columns without a record",
      create({ param: "other" }),
      "--`other` isn't a channel of records, so there are no columns to copy. Start blank instead.",
    ],
    [
      "from a param that doesn't name it",
      link("reads", "x.json", "outdir"),
      "--`outdir` doesn't use `x.json`.",
    ],
    [
      "from the param itself",
      link("outdir", "y.json", "outdir"),
      "--`outdir` doesn't use `y.json`.",
    ],
    [
      "an entry that isn't an object",
      link("bad", "x.json"),
      "The entry of `bad` in nextflow_schema.json isn't an object. Fix it in the Code view first.",
    ],
    [
      "unlink a param with no samplesheet",
      unlink("reads"),
      "--`reads` has no samplesheet.",
      "not-found",
    ],
    [
      "a registry folder",
      create({ path: "modules/nf-core/x/a.json", columns: "blank" }),
      "is inside the registry module",
      "registry-read-only",
    ],
    ["a binary file", link("reads", "bin.json"), "bin.json is a binary file."],
  ];
  it.each(rows)(
    "F-721 ADR-0096: refuses %s with its message and changes nothing",
    async (_name, command, message, code = "invalid") => {
      const state = await createEditState(version, [
        ...Object.entries({
          "main.nf": MAIN,
          [SCHEMA_PATH]: json,
          "x.json": BLANK,
          "y.json": BLANK,
          ".nf-builder/s.json": BLANK,
          "modules/nf-core/x/main.nf": "nextflow.enable.types = true\n",
          "modules/nf-core/x/meta.yml": "name: x\n",
        }).map(([path, text]) => ({ path, text })),
        { path: "bin.json", bytes: new Uint8Array([0, 255]) },
      ]);
      const r = refused(state, command);
      expect(r.code).toBe(code);
      expect(r.message).toContain(message);
      if (!["a binary file"].includes(_name))
        expect(r.message.endsWith(stops)).toBe(true);
    },
  );

  it.each(["[]", "{ nope"])(
    "F-721 ADR-0096: an unreadable schema (%s) refuses all three",
    async (text) => {
      const state = await stateFor({
        "main.nf": MAIN,
        [SCHEMA_PATH]: text,
        "x.json": BLANK,
      });
      for (const command of [
        create(),
        link("reads", "x.json"),
        unlink("reads"),
      ])
        expect(refused(state, command).message).toBe(
          `nextflow_schema.json can't be read. Fix it in the Code view first.${stops}`,
        );
    },
  );

  it("F-721 step 6 FI-12: a created sheet and schema give no diagnostics", async () => {
    const main = MAIN.replace(
      "    lanes: Integer\n",
      "    lanes: Integer\n    ratio: Float?\n    paired: Boolean\n    wait: Duration?\n    tags: List<String>\n",
    );
    for (const columns of ["record", "blank"] as const) {
      const state = await stateFor({ "main.nf": main });
      commit(state, accepted(state, create({ columns })));
      const pack = installedPacks[0]!;
      const diagnoser = createDiagnoser({
        model: state.model,
        projector: createProjector(state.model, state.catalogue),
        catalogue: await pack.loadCatalogue(),
        lints: await loadLints(version),
      });
      const found = [SCHEMA_PATH, SHEET_PATH].flatMap((p) => diagnoser.file(p));
      const sync = diagnoser
        .all()
        .filter((d) => /^(schema|samplesheet)-/.test(d.code));
      // a blank sheet lacks every column of the record
      if (columns === "record") expect([...found, ...sync]).toEqual([]);
      else
        expect(new Set(sync.map((d) => d.code))).toEqual(
          new Set(["samplesheet-missing-column"]),
        );
      expect(found.filter((d) => d.severity === "error")).toEqual([]);
    }
  });
});
