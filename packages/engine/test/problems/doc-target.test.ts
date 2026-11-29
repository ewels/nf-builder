import type { Diagnostic, Projection } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { documentationTarget } from "../../src/problems";
import { diagnoseFiles } from "../diagnostics/open";
import { projectorFor } from "../projection/open";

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
  const projector = await projectorFor(model);
  const projections = projector
    .workflows()
    .flatMap((w) => projector.project(w.path, w.name) ?? []);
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
  return { find, projections: projections as readonly Projection[] };
}

describe("F-312 documentation targets", () => {
  it("F-312 LA-54: a typed process called in a workflow gives a popup target with the field", async () => {
    const { find, projections } = await setup();
    const d = find("undocumented-process", "`hello`");
    const target = documentationTarget(d, projections);
    expect(target).toMatchObject({
      kind: "popup",
      node: "main.nf#flow/hello@1",
      field: { section: "description" },
      tab: { path: "main.nf", name: "flow" },
    });
  });

  it("F-312 LA-54: a process called through an include alias is found by its declared name", async () => {
    const { find, projections } = await setup();
    const d = find("undocumented-process", "`aliased`");
    expect(documentationTarget(d, projections)).toMatchObject({
      kind: "popup",
      node: "main.nf#flow/renamed@1",
    });
  });

  it("F-312 LA-54: a workflow, a legacy process or an uncalled process gives a code target at the finding", async () => {
    const { find, projections } = await setup();
    for (const [code, text] of [
      ["undocumented-workflow", "`flow`"],
      ["undocumented-process", "`old`"],
      ["undocumented-process", "`unused`"],
    ] as const) {
      const d = find(code, text);
      expect(documentationTarget(d, projections), text).toEqual({
        kind: "code",
        path: d.path,
        range: d.range,
      });
    }
  });

  it("F-312 LA-54: a parameter's target is the schema file, from its start", async () => {
    const { model, diagnoser } = await diagnoseFiles([
      {
        path: "main.nf",
        text: "nextflow.enable.types = true\nparams {\n    input: String\n}\nworkflow {\n}\n",
      },
      { path: "nextflow_schema.json", text: "{}" },
    ]);
    void model;
    const d = diagnoser.all().find((x) => x.code === "undocumented-param");
    if (!d) throw new Error("no finding");
    const target = documentationTarget(d, []);
    expect(target).toMatchObject({
      kind: "code",
      path: "nextflow_schema.json",
      range: { start: 0, end: 0 },
    });
  });
});
