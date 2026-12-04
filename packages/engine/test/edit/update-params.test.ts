import { describe, expect, it } from "vitest";
import { applyPatches } from "../../src/edit/patches";
import { accepted, commit, refused, stateFor, texts } from "./helpers";

const withBlock = [
  "nextflow.enable.types = true",
  "",
  "include { HELLO } from './hello.nf'",
  "",
  "// the greeting",
  "params {",
  "    greeting: String = 'Hello'",
  "}",
  "",
  "workflow {",
  "    HELLO()",
  "}",
  "",
].join("\n");
const hello =
  "nextflow.enable.types = true\n\nprocess HELLO {\n    exec:\n    println('h')\n}\n";
const newRow = { origin: null, name: "new_param", type: "String", value: "''" };
const kept = {
  origin: "greeting",
  name: "greeting",
  type: "String",
  value: "'Hello'",
};

describe("F-314 UpdateParams", () => {
  it("F-314 LA-40: a new row is appended with its default and untouched rows keep their bytes", async () => {
    const state = await stateFor({ "main.nf": withBlock, "hello.nf": hello });
    const r = accepted(state, {
      kind: "updateParams",
      path: "main.nf",
      params: [kept, newRow],
    });
    expect(r.files[0]?.text).toBe(
      withBlock.replace(
        "    greeting: String = 'Hello'\n",
        "    greeting: String = 'Hello'\n    new_param: String = ''\n",
      ),
    );
    commit(state, r);
    expect(
      applyPatches(new Map(Object.entries(texts(state))), r.inverse).files.get(
        "main.nf",
      ),
    ).toBe(withBlock);
  });

  it("F-314: a missing params block is created after the includes", async () => {
    const without = withBlock.replace(
      "// the greeting\nparams {\n    greeting: String = 'Hello'\n}\n\n",
      "",
    );
    const state = await stateFor({ "main.nf": without, "hello.nf": hello });
    const r = accepted(state, {
      kind: "updateParams",
      path: "main.nf",
      params: [newRow],
    });
    expect(r.files[0]?.text).toBe(
      without.replace(
        "workflow {",
        "params {\n    new_param: String = ''\n}\n\nworkflow {",
      ),
    );
  });

  it("F-314: an empty params block gets the row inside it", async () => {
    const empty =
      "nextflow.enable.types = true\n\nparams {\n}\n\nworkflow {\n}\n";
    const state = await stateFor({ "main.nf": empty });
    expect(
      accepted(state, {
        kind: "updateParams",
        path: "main.nf",
        params: [newRow],
      }).files[0]?.text,
    ).toBe(
      "nextflow.enable.types = true\n\nparams {\n    new_param: String = ''\n}\n\nworkflow {\n}\n",
    );
  });

  it("F-314: a script with legacy params.x = assignments, an unchanged list, a taken name, a bad name and a bad type are refused", async () => {
    const legacy =
      "nextflow.enable.types = true\n\nparams.x = 1\n\nworkflow {\n}\n";
    const state = await stateFor({
      "main.nf": withBlock,
      "hello.nf": hello,
      "legacy.nf": legacy,
    });
    const before = texts(state);
    for (const command of [
      { kind: "updateParams", path: "legacy.nf", params: [newRow] },
      { kind: "updateParams", path: "main.nf", params: [kept] },
      {
        kind: "updateParams",
        path: "main.nf",
        params: [kept, { ...newRow, name: "greeting" }],
      },
      {
        kind: "updateParams",
        path: "main.nf",
        params: [kept, { ...newRow, name: "a b" }],
      },
      {
        kind: "updateParams",
        path: "main.nf",
        params: [kept, { ...newRow, type: "" }],
      },
    ] as const)
      expect(refused(state, command).code, JSON.stringify(command)).toBe(
        "invalid",
      );
    expect(texts(state)).toEqual(before);
  });
});

const reads = [
  "nextflow.enable.types = true",
  "",
  "include { HELLO } from './hello.nf'",
  "",
  "params {",
  "    // the greeting",
  "    greeting: String = 'Hello'",
  "    // how often",
  "    times: Integer = 1",
  "    extra: String?",
  "}",
  "",
  "workflow {",
  "    ch = channel.of(params.greeting)",
  '    ch.view { v -> "${v} ${params.times}" }',
  "    HELLO()",
  "}",
  "",
].join("\n");
const row = (name: string, type: string, value: string | null) => ({
  origin: name,
  name,
  type,
  value,
});
const greeting = row("greeting", "String", "'Hello'");
const times = row("times", "Integer", "1");
const extra = row("extra", "String?", null);

describe("F-305 UpdateParams", () => {
  it("F-305 step 1 UX-41: renaming a param rewrites its reads in every script, one patch per file; the inverse restores the bytes", async () => {
    const other =
      "nextflow.enable.types = true\n\nworkflow OTHER {\n    main:\n    ch = channel.of(params.greeting)\n    ch.view()\n}\n";
    const files = { "main.nf": reads, "hello.nf": hello, "other.nf": other };
    const state = await stateFor(files);
    const r = accepted(state, {
      kind: "updateParams",
      path: "main.nf",
      params: [{ ...greeting, name: "salutation" }, times, extra],
    });
    expect(r.patches.map((p) => p.path).sort()).toEqual([
      "main.nf",
      "other.nf",
    ]);
    const text = (path: string) =>
      r.files.find((f) => f.path === path)?.text ?? "";
    expect(text("main.nf")).toContain("    salutation: String = 'Hello'\n");
    expect(text("main.nf")).toContain("channel.of(params.salutation)");
    expect(text("main.nf")).toContain("params.times");
    expect(text("other.nf")).toContain("channel.of(params.salutation)");
    expect(text("main.nf")).toContain("    // the greeting\n");
    commit(state, r);
    expect(state.model.file("main.nf")?.source.problems).toEqual([]);
    const back = applyPatches(new Map(Object.entries(texts(state))), r.inverse);
    expect(back.files.get("main.nf")).toBe(reads);
    expect(back.files.get("other.nf")).toBe(other);
  });

  it("F-305 step 1: a changed type or default is rewritten in place and the other rows keep their bytes and comments", async () => {
    const state = await stateFor({ "main.nf": reads, "hello.nf": hello });
    const r = accepted(state, {
      kind: "updateParams",
      path: "main.nf",
      params: [greeting, { ...times, type: "Float", value: "1.5" }, extra],
    });
    expect(r.files[0]?.text).toBe(
      reads.replace("times: Integer = 1", "times: Float = 1.5"),
    );
  });

  it("F-305 step 1: rows reorder, and a row loses its default", async () => {
    const state = await stateFor({ "main.nf": reads, "hello.nf": hello });
    const r = accepted(state, {
      kind: "updateParams",
      path: "main.nf",
      params: [extra, { ...greeting, value: null }, times],
    });
    const text = r.files[0]?.text ?? "";
    expect(text.indexOf("extra: String?")).toBeLessThan(
      text.indexOf("greeting: String"),
    );
    expect(text).toContain("    greeting: String\n");
    expect(text).toContain("    // how often\n    times: Integer = 1\n}");
    commit(state, r);
    expect(state.model.file("main.nf")?.source.problems).toEqual([]);
  });

  it("F-305 step 1: an unused param is removed with its comment; one a script reads is refused naming the file", async () => {
    const state = await stateFor({ "main.nf": reads, "hello.nf": hello });
    const r = accepted(state, {
      kind: "updateParams",
      path: "main.nf",
      params: [greeting, times],
    });
    expect(r.files[0]?.text).toBe(reads.replace("    extra: String?\n", ""));
    const read = refused(state, {
      kind: "updateParams",
      path: "main.nf",
      params: [times, extra],
    });
    expect(read.message).toMatch(/greeting is still read in main\.nf/);
    expect(read.path).toBe("main.nf");
  });

  it("F-305: removing every param removes the block", async () => {
    const state = await stateFor({
      "main.nf": [
        "nextflow.enable.types = true",
        "",
        "params {",
        "    unused: String = 'x'",
        "}",
        "",
        "workflow {",
        "    HELLO()",
        "}",
        "",
      ].join("\n"),
      "hello.nf": hello,
    });
    const r = accepted(state, {
      kind: "updateParams",
      path: "main.nf",
      params: [],
    });
    expect(r.files[0]?.text).toBe(
      "nextflow.enable.types = true\n\nworkflow {\n    HELLO()\n}\n",
    );
  });

  it("F-305: a row whose origin isn't a param, or twice the same origin, is refused", async () => {
    const state = await stateFor({ "main.nf": reads, "hello.nf": hello });
    const before = texts(state);
    for (const params of [
      [greeting, times, extra, { ...newRow, origin: "gone" }],
      [greeting, greeting, times],
    ])
      expect(
        refused(state, { kind: "updateParams", path: "main.nf", params }).code,
      ).toBe("invalid");
    expect(texts(state)).toEqual(before);
  });

  it("F-305: swapping two names renames the reads of both once", async () => {
    const state = await stateFor({ "main.nf": reads, "hello.nf": hello });
    const r = accepted(state, {
      kind: "updateParams",
      path: "main.nf",
      params: [
        { ...greeting, name: "times", type: "String" },
        { ...times, name: "greeting", type: "Integer" },
        extra,
      ],
    });
    const text = r.files[0]?.text ?? "";
    expect(text).toContain("channel.of(params.times)");
    expect(text).toContain("params.greeting");
  });

  it("F-305 UX-41: a read inside a string and a closure is renamed, and a similarly named property is left alone", async () => {
    const text = [
      "nextflow.enable.types = true",
      "",
      "params {",
      "    greeting: String = 'Hello'",
      "    greeting_extra: String = 'x'",
      "}",
      "",
      "workflow {",
      '    println("say ${params.greeting} and ${params.greeting_extra}")',
      "    ch = channel.of(1).map { n -> n + params.greeting.size() }",
      "    ch.view()",
      "}",
      "",
    ].join("\n");
    const state = await stateFor({ "main.nf": text });
    const r = accepted(state, {
      kind: "updateParams",
      path: "main.nf",
      params: [
        {
          origin: "greeting",
          name: "salutation",
          type: "String",
          value: "'Hello'",
        },
        {
          origin: "greeting_extra",
          name: "greeting_extra",
          type: "String",
          value: "'x'",
        },
      ],
    });
    const out = r.files[0]?.text ?? "";
    expect(out).toContain("${params.salutation} and ${params.greeting_extra}");
    expect(out).toContain("n + params.salutation.size()");
    commit(state, r);
    expect(state.model.file("main.nf")?.source.problems).toEqual([]);
  });
});

describe("F-602 UpdateParams follows a rename into the schema and configs (ADR 0084 amended)", () => {
  const main = [
    "nextflow.enable.types = true",
    "",
    "params {",
    "    greeting: String = 'Hello'",
    "    keep: String = 'k'",
    "}",
    "",
    "workflow {",
    "    println(params.greeting)",
    "}",
    "",
  ].join("\n");
  const schema = `{
  "type": "object",
  "$defs": {
    "g": {
      "type": "object",
      "required": [
        "greeting"
      ],
      "properties": {
        "greeting": {
          "type": "string"
        },
        "keep": {
          "type": "string"
        }
      }
    }
  },
  "allOf": [
    {
      "$ref": "#/$defs/g"
    }
  ]
}
`;
  const config = [
    "params.greeting = 'Hi'",
    "params {",
    "    greeting = 'Yo'",
    '    keep = "${params.greeting} there"',
    "}",
    "profiles {",
    "    test {",
    "        params.greeting = 'T'",
    "    }",
    "}",
    "includeConfig 'conf/extra.config'",
    "",
  ].join("\n");
  const extra = "params.other = params.greeting.toUpperCase()\n";
  const rename = [
    {
      origin: "greeting",
      name: "salutation",
      type: "String",
      value: "'Hello'",
    },
    { origin: "keep", name: "keep", type: "String", value: "'k'" },
  ];

  it("FI-11 a param rename renames its schema entry and required entry", async () => {
    const state = await stateFor({
      "main.nf": main,
      "nextflow_schema.json": schema,
    });
    const r = accepted(state, {
      kind: "updateParams",
      path: "main.nf",
      params: rename,
    });
    const out = Object.fromEntries(r.files.map((f) => [f.path, f.text]));
    expect(out["nextflow_schema.json"]).toBe(
      schema.replaceAll('"greeting"', '"salutation"'),
    );
    expect(out["main.nf"]).toContain("println(params.salutation)");
    commit(state, r);
    expect(
      applyPatches(new Map(Object.entries(texts(state))), r.inverse).files.get(
        "nextflow_schema.json",
      ),
    ).toBe(schema);
  });

  it("FI-11 a param rename rewrites params.x reads and params assignments in nextflow.config and its includeConfig files, not in registry folders", async () => {
    const state = await stateFor({
      "main.nf": main,
      "nextflow.config": config,
      "conf/extra.config": extra,
      "other.config": "params.greeting = 'untouched'\n",
      "modules/nf-core/fastqc/nextflow.config":
        "params.greeting = 'registry'\n",
    });
    const r = accepted(state, {
      kind: "updateParams",
      path: "main.nf",
      params: rename,
    });
    const out = Object.fromEntries(r.files.map((f) => [f.path, f.text]));
    expect(out["nextflow.config"]).toBe(
      config
        .replace("params.greeting = 'Hi'", "params.salutation = 'Hi'")
        .replace("greeting = 'Yo'", "salutation = 'Yo'")
        .replace("${params.greeting}", "${params.salutation}")
        .replace("params.greeting = 'T'", "params.salutation = 'T'"),
    );
    expect(out["conf/extra.config"]).toBe(
      "params.other = params.salutation.toUpperCase()\n",
    );
    expect(Object.keys(out).sort()).toEqual([
      "conf/extra.config",
      "main.nf",
      "nextflow.config",
    ]);
  });
});
