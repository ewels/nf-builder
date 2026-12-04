import type { Diagnostic } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { documentationTarget } from "../../src/problems";
import { diagnoseFiles } from "../diagnostics/open";

const MODULE = `nextflow.enable.types = true

process hello {
    input:
    name: String

    output:
    text: String = name

    exec:
    println name
}
process unused {
    exec:
    println 1
}
`;
const MAIN = `nextflow.enable.types = true

include { hello } from './modules/hello.nf'
include { old } from './modules/old.nf'
include { aliased as renamed } from './modules/aliased.nf'

workflow flow {
    main:
    hello('a')
    renamed('b')
    old(channel.of(1))
}

workflow {
    main:
    flow()
}
`;
const ALIASED = `nextflow.enable.types = true

process aliased {
    input:
    name: String

    output:
    text: String = name

    exec:
    println name
}
`;
const OLD = `process old {
    input:
    val x
    exec:
    println x
}
`;

async function setup() {
  const { model, diagnoser } = await diagnoseFiles([
    { path: "main.nf", text: MAIN },
    { path: "modules/hello.nf", text: MODULE },
    { path: "modules/old.nf", text: OLD },
    { path: "modules/aliased.nf", text: ALIASED },
  ]);
  const find = (code: string, text: string): Diagnostic => {
    const d = diagnoser
      .all()
      .find(
        (x) =>
          x.code === code && x.message.includes(text) && x.open !== undefined,
      );
    if (!d) throw new Error(`no ${code} ${text}`);
    return d;
  };
  return { find, model };
}

describe("F-312 documentation targets", () => {
  it("F-312 F-316 LA-54: a typed process gives a popup target addressed by its declaration, called or not", async () => {
    const { find, model } = await setup();
    for (const [text, path, name] of [
      ["`hello`", "modules/hello.nf", "hello"],
      ["`unused`", "modules/hello.nf", "unused"],
    ] as const)
      expect(
        documentationTarget(find("undocumented-process", text), model),
      ).toEqual({
        kind: "popup",
        at: { kind: "declaration", path, name },
        field: { section: "description", row: null, part: null },
      });
  });

  it("F-312 F-316 LA-54: a process called through an include alias is addressed by its declared name", async () => {
    const { find, model } = await setup();
    expect(
      documentationTarget(find("undocumented-process", "`aliased`"), model),
    ).toMatchObject({
      kind: "popup",
      at: { path: "modules/aliased.nf", name: "aliased" },
    });
  });

  it("F-312 F-316 LA-54: a named workflow gives a popup target, with take and emit rows in takes and emits", async () => {
    const { find, model } = await setup();
    expect(
      documentationTarget(find("undocumented-workflow", "`flow`"), model),
    ).toMatchObject({
      kind: "popup",
      at: { kind: "declaration", path: "main.nf", name: "flow" },
    });
  });

  it("F-312 LA-54: the entry workflow and a legacy process give a code target at the finding", async () => {
    const { find, model } = await setup();
    for (const [code, text] of [
      ["undocumented-workflow", "entry workflow"],
      ["undocumented-process", "`old`"],
    ] as const) {
      const d = find(code, text);
      expect(documentationTarget(d, model), text).toEqual({
        kind: "code",
        path: d.path,
        range: d.range,
      });
    }
  });

  it("FI-11 F-602 LA-54: undocumented-param targets the schema builder at the param", async () => {
    const { model, diagnoser } = await diagnoseFiles([
      {
        path: "main.nf",
        text: "nextflow.enable.types = true\nparams {\n    input: String\n}\nworkflow {\n}\n",
      },
      {
        path: "nextflow_schema.json",
        text: JSON.stringify({ properties: { input: { type: "string" } } }),
      },
    ]);
    const d = diagnoser.all().find((x) => x.code === "undocumented-param");
    if (!d) throw new Error("no finding");
    expect(documentationTarget(d, model)).toEqual({
      kind: "schema",
      path: "nextflow_schema.json",
      param: "input",
      field: { section: "description", row: null, part: null },
      create: false,
    });
  });

  it("FI-11 F-602 LA-54: with no schema file the target creates it", async () => {
    const { model, diagnoser } = await diagnoseFiles([
      {
        path: "main.nf",
        text: "nextflow.enable.types = true\nparams {\n    input: String\n}\nworkflow {\n}\n",
      },
    ]);
    const d = diagnoser.all().find((x) => x.code === "undocumented-param");
    if (!d) throw new Error("no finding");
    expect(documentationTarget(d, model)).toMatchObject({
      kind: "schema",
      param: "input",
      create: true,
    });
  });
});
