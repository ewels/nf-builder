import type { ScriptSourceFile } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { includeForm } from "../../src/form/read-declarations";
import { pipelineCallCommands, pipelineNames } from "../../src/pipeline-call";
import { diagnoseFiles } from "../diagnostics/open";
import {
  accepted,
  commit,
  node,
  projection,
  refused,
  stateFor,
  texts,
} from "./helpers";

const TYPES = "nextflow.enable.types = true\n\n";
const PIPE = `${TYPES}params {\n    names: String = 'a,b'\n}\n\nworkflow {\n    main:\n    println params.names\n}\n`;
const CALLER = `${TYPES}include { params as GreetingsParams ; workflow as GREETINGS } from './pipelines/greetings/main.nf'\n\nparams {\n    greetings: GreetingsParams\n}\n\nworkflow {\n    main:\n    GREETINGS(params.greetings)\n}\n`;
const CALLER_BARE = `${TYPES}workflow {\n}\n`;
const files = { "main.nf": CALLER, "pipelines/greetings/main.nf": PIPE };

describe("F-414 the params form of an included pipeline", () => {
  it("F-414 AR-03: a caller with `include { params as GreetingsParams ; workflow as GREETINGS }` and `greetings: GreetingsParams` has no diagnostics (model, undefined-name lint, pack lints)", async () => {
    const state = await stateFor(files);
    expect(state.model.diagnostics()).toEqual([]);
    const { diagnoser } = await diagnoseFiles(
      Object.entries(files).map(([path, text]) => ({ path, text })),
    );
    // doc-comment suggestions aside, nothing is reported
    expect(
      diagnoser
        .file("main.nf")
        .filter((d) => d.severity !== "suggestion")
        .map((d) => `${d.code}: ${d.message}`),
    ).toEqual([]);
  });

  it("F-414 F-305: the params form reads `greetings: GreetingsParams` with no default and UpdateParams writes it back unchanged", async () => {
    const state = await stateFor(files);
    const r = refused(state, {
      kind: "updateParams",
      path: "main.nf",
      params: [
        {
          origin: "greetings",
          name: "greetings",
          type: "GreetingsParams",
          value: null,
        },
      ],
    });
    expect(r.message).toMatch(/nothing|no change/i);
    // a change elsewhere in the block keeps the row's bytes
    const next = accepted(state, {
      kind: "updateParams",
      path: "main.nf",
      params: [
        {
          origin: "greetings",
          name: "greetings",
          type: "GreetingsParams",
          value: null,
        },
        { origin: null, name: "outdir", type: "String", value: "'results'" },
      ],
    });
    commit(state, next);
    expect(texts(state)["main.nf"]).toContain(
      "params {\n    greetings: GreetingsParams\n    outdir: String = 'results'\n}",
    );
    expect(state.model.diagnostics()).toEqual([]);
  });

  it("F-414 F-323: the include form lists both entries; renaming GreetingsParams in it renames the param's type and refuses a lower-case alias", async () => {
    const state = await stateFor(files);
    const include = state.model.file("main.nf")?.includes[0];
    if (include?.kind !== "script") throw new Error("no include");
    const form = includeForm(include.node as never, include.target);
    expect(form.entries).toEqual([
      { origin: 0, name: "params", alias: "GreetingsParams" },
      { origin: 1, name: "workflow", alias: "GREETINGS" },
    ]);
    const update = (alias: string) => ({
      kind: "updateInclude" as const,
      path: "main.nf",
      index: 0,
      form: {
        ...form,
        entries: [
          { origin: 0, name: "params", alias },
          { origin: 1, name: "workflow", alias: "GREETINGS" },
        ],
      },
    });
    refused(state, update("greetingsParams"));
    const r = accepted(state, update("HelloParams"));
    commit(state, r);
    const text = texts(state)["main.nf"] as string;
    expect(text).toContain("params as HelloParams ; workflow as GREETINGS");
    expect(text).toContain("greetings: HelloParams");
    expect(state.model.diagnostics()).toEqual([]);
  });

  it("F-414 UX-23: the params node shows a greetings port wired to the GREETINGS call's params port", async () => {
    const state = await stateFor(files);
    const call = node(state, "GREETINGS@1", "main.nf");
    expect(call.inputs.map((i) => i.id)).toEqual(["params"]);
    expect(call.inputs[0]?.label).toBe("params");
    const params = projection(state).nodes.find((n) => n.kind === "params");
    expect(params?.outputs.map((o) => o.id)).toContain("greetings");
    expect(
      projection(state).edges.some(
        (e) =>
          e.from.node === params?.id &&
          e.from.port === "greetings" &&
          e.to.node === call.id &&
          e.to.port === "params",
      ),
    ).toBe(true);
  });

  it("F-414 ADR-0092: with a nextflow_schema.json the pipeline's params row also gets a `type: object` schema entry in the same undo group, and sync then reports nothing", async () => {
    const schema = `${JSON.stringify(
      {
        $schema: "https://json-schema.org/draft/2020-12/schema",
        title: "Pipeline parameters",
        description: "The parameters of this pipeline.",
        type: "object",
        $defs: {},
        allOf: [],
      },
      null,
      2,
    )}\n`;
    const start = {
      "main.nf": CALLER_BARE,
      "pipelines/greetings/main.nf": PIPE,
      "nextflow_schema.json": schema,
    };
    const state = await stateFor(start);
    const flagged = await diagnoseFiles(
      Object.entries({ ...files, "nextflow_schema.json": schema }).map(
        ([path, text]) => ({ path, text }),
      ),
    );
    // the form without the schema entry is what sync flags
    expect(flagged.diagnoser.all().map((d) => d.code)).toContain(
      "schema-missing-param",
    );
    const { commands } = pipelineCallCommands(state, {
      target: { path: "main.nf", workflow: null },
      source: "./pipelines/greetings/main.nf",
      entry: state.model.file("pipelines/greetings/main.nf")
        ?.source as ScriptSourceFile,
      names: pipelineNames(
        state,
        { path: "main.nf", workflow: null },
        "greetings",
        true,
      ),
    });
    expect(commands.map((c) => c.kind)).toEqual([
      "addInclude",
      "updateParams",
      "updateSchema",
      "addCall",
    ]);
    for (const c of commands) commit(state, accepted(state, c));
    const written = JSON.parse(texts(state)["nextflow_schema.json"] as string);
    expect(written.properties.greetings).toMatchObject({ type: "object" });
    const after = await diagnoseFiles(
      Object.entries(texts(state)).map(([path, text]) => ({ path, text })),
    );
    expect(
      after.diagnoser
        .all()
        .filter((d) => d.severity !== "suggestion")
        .map((d) => `${d.code}: ${d.message}`),
    ).toEqual([]);
  });
});
