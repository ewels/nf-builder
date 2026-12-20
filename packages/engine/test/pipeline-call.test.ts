import type { ScriptSourceFile } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { applyPatches } from "../src/edit/patches";
import {
  nestedParams,
  pipelineCallCommands,
  pipelineNames,
} from "../src/pipeline-call";
import {
  accepted,
  commit,
  main,
  refused,
  stateFor,
  texts,
} from "./edit/helpers";

const TYPES = "nextflow.enable.types = true\n\n";
const entry = { path: "main.nf", workflow: null };
const PIPE = `${TYPES}params {\n    names: String\n    greeting: String = 'hello'\n}\n\nworkflow {\n    main:\n    println params.names\n}\n`;
const NO_PARAMS = `${TYPES}workflow {\n    main:\n    println 'x'\n}\n`;
const CALLER = `${TYPES}workflow {\n}\n`;

const script = (
  state: Awaited<ReturnType<typeof stateFor>>,
  path: string,
): ScriptSourceFile => state.model.file(path)?.source as ScriptSourceFile;

describe("F-414 pipelineNames", () => {
  it("F-414 UX-15: pipelineNames gives GREETINGS, greetings and GreetingsParams, and moves all three to _2 together when any is taken by a param, include, process, workflow, function, record or enum", async () => {
    const free = await stateFor({ "main.nf": CALLER });
    expect(pipelineNames(free, entry, "greetings", true)).toEqual({
      workflow: "GREETINGS",
      param: "greetings",
      type: "GreetingsParams",
    });
    expect(pipelineNames(free, entry, "greetings", false)).toEqual({
      workflow: "GREETINGS",
      param: null,
      type: null,
    });
    expect(
      pipelineNames(
        free,
        { path: "main.nf", workflow: "SUB" },
        "greetings",
        true,
      ),
    ).toEqual({ workflow: "GREETINGS", param: null, type: null });
    const second = {
      workflow: "GREETINGS_2",
      param: "greetings_2",
      type: "Greetings2Params",
    };
    const taken: Record<string, string> = {
      param: `${TYPES}params {\n    greetings: String\n}\n\nworkflow {\n}\n`,
      include: `${TYPES}include { SAY as GREETINGS } from './lib.nf'\n\nworkflow {\n}\n`,
      process: `${TYPES}process GREETINGS {\n    exec:\n    println('x')\n}\n\nworkflow {\n}\n`,
      workflow: `${TYPES}workflow GREETINGS {\n    main:\n    println 'x'\n}\n\nworkflow {\n}\n`,
      function: `${TYPES}def GreetingsParams(x: String) -> String {\n    x\n}\n\nworkflow {\n}\n`,
      record: `${TYPES}record GreetingsParams {\n    a: String\n}\n\nworkflow {\n}\n`,
      enum: `${TYPES}enum GreetingsParams {\n    A\n}\n\nworkflow {\n}\n`,
    };
    for (const [what, text] of Object.entries(taken)) {
      const state = await stateFor({
        "main.nf": text,
        "lib.nf": `${TYPES}process SAY {\n    exec:\n    println('s')\n}\n`,
      });
      expect(pipelineNames(state, entry, "greetings", true), what).toEqual(
        second,
      );
    }
    // a name the config declarations add
    expect(
      pipelineNames(free, entry, "greetings", true, new Set(["greetings"])),
    ).toEqual(second);
    // a third when the second is taken as well
    const both = await stateFor({
      "main.nf": `${TYPES}params {\n    greetings: String\n    greetings_2: String\n}\n\nworkflow {\n}\n`,
    });
    expect(pipelineNames(both, entry, "greetings", true).workflow).toBe(
      "GREETINGS_3",
    );
  });

  it("F-414 UX-15: the param stem is lower snake (nf-greet becomes nf_greet, 1kg becomes _1kg) and the type alias PascalCase plus Params (NfGreetParams)", async () => {
    const state = await stateFor({ "main.nf": CALLER });
    expect(pipelineNames(state, entry, "nf-greet", true)).toEqual({
      workflow: "NF_GREET",
      param: "nf_greet",
      type: "NfGreetParams",
    });
    const kg = pipelineNames(state, entry, "1kg", true);
    expect(kg.workflow).toBe("_1KG");
    expect(kg.param).toBe("_1kg");
    expect(kg.type).toMatch(/^[A-Z][A-Za-z0-9_]*Params$/);
    expect(pipelineNames(state, entry, "Hello.World", true)).toMatchObject({
      workflow: "HELLO_WORLD",
      param: "hello_world",
      type: "HelloWorldParams",
    });
  });
});

describe("F-414 pipelineCallCommands", () => {
  const files = {
    "main.nf": CALLER,
    "pipelines/greetings/main.nf": PIPE,
    "pipelines/plain/main.nf": NO_PARAMS,
  };

  it("F-414 IO-23 ADR-0076: pipelineCallCommands writes the params include, a `<param>: <Type>` row (creating the params block when missing) and `NAME(params.<param>)`; with no params block it writes `include { workflow as NAME }` and `NAME()` with no row", async () => {
    const state = await stateFor(files);
    const before = texts(state);
    const entryScript = script(state, "pipelines/greetings/main.nf");
    expect(
      nestedParams(entryScript).map((p) => [
        p.name,
        p.type,
        p.value,
        p.required,
      ]),
    ).toEqual([
      ["names", "String", null, true],
      ["greeting", "String", "'hello'", false],
    ]);
    const names = pipelineNames(state, entry, "greetings", true);
    const { commands, summary } = pipelineCallCommands(state, {
      target: entry,
      source: "./pipelines/greetings/main.nf",
      entry: entryScript,
      names,
    });
    expect(commands).toEqual([
      {
        kind: "addInclude",
        caller: "main.nf",
        name: "workflow",
        alias: "GREETINGS",
        paramsAlias: "GreetingsParams",
        source: "./pipelines/greetings/main.nf",
      },
      {
        kind: "updateParams",
        path: "main.nf",
        params: [
          {
            origin: null,
            name: "greetings",
            type: "GreetingsParams",
            value: null,
          },
        ],
      },
      {
        kind: "addCall",
        target: entry,
        callee: "GREETINGS",
        arguments: "params.greetings",
      },
    ]);
    expect(summary).toContain("--greetings.names");
    expect(summary).toContain("requires names");
    const applied = commands.map((c) => {
      const r = accepted(state, c);
      commit(state, r);
      return r;
    });
    expect(main(applied[2] as never)).toBe(
      `${TYPES}include { params as GreetingsParams ; workflow as GREETINGS } from './pipelines/greetings/main.nf'\n\nparams {\n    greetings: GreetingsParams\n}\n\nworkflow {\n    GREETINGS(params.greetings)\n}\n`,
    );
    expect(state.model.diagnostics()).toEqual([]);
    // undoing the three in reverse restores the bytes
    let current = new Map(Object.entries(texts(state)));
    for (const r of [...applied].reverse())
      current = new Map(applyPatches(current, r.inverse).files);
    expect(Object.fromEntries(current)).toEqual(before);

    const plainState = await stateFor(files);
    const plain = pipelineCallCommands(plainState, {
      target: entry,
      source: "./pipelines/plain/main.nf",
      entry: script(plainState, "pipelines/plain/main.nf"),
      names: pipelineNames(plainState, entry, "plain", false),
    });
    expect(plain.commands).toEqual([
      {
        kind: "addInclude",
        caller: "main.nf",
        name: "workflow",
        alias: "PLAIN",
        source: "./pipelines/plain/main.nf",
      },
      { kind: "addCall", target: entry, callee: "PLAIN" },
    ]);
    expect(plain.summary).not.toContain("--");
  });

  it("F-414 ADR-0076: in a named workflow the call keeps the record form and the summary says to include it in the entry workflow", async () => {
    const state = await stateFor({
      ...files,
      "main.nf": `${TYPES}workflow SUB {\n    main:\n    println 'x'\n}\n\nworkflow {\n    main:\n    SUB()\n}\n`,
    });
    const target = { path: "main.nf", workflow: "SUB" };
    const names = pipelineNames(state, target, "greetings", true);
    expect(names).toEqual({ workflow: "GREETINGS", param: null, type: null });
    const { commands, summary } = pipelineCallCommands(state, {
      target,
      source: "./pipelines/greetings/main.nf",
      entry: script(state, "pipelines/greetings/main.nf"),
      names,
    });
    expect(commands).toEqual([
      {
        kind: "addInclude",
        caller: "main.nf",
        name: "workflow",
        alias: "GREETINGS",
        source: "./pipelines/greetings/main.nf",
      },
      {
        kind: "addCall",
        target,
        callee: "GREETINGS",
        arguments: "record(names: null)",
      },
    ]);
    expect(summary).toContain("Fill in names on the call.");
    expect(summary).toContain(
      "Include it in the entry workflow to set its params from the command line.",
    );
    for (const c of commands) commit(state, accepted(state, c));
    expect(state.model.diagnostics()).toEqual([]);
  });

  it("F-414 UX-15: UpdateParams keeps the caller's existing rows and refuses nothing it didn't before", async () => {
    const state = await stateFor({
      ...files,
      "main.nf": `${TYPES}params {\n    outdir: String = 'results'\n}\n\nworkflow {\n    main:\n    println params.outdir\n}\n`,
    });
    const { commands } = pipelineCallCommands(state, {
      target: entry,
      source: "./pipelines/greetings/main.nf",
      entry: script(state, "pipelines/greetings/main.nf"),
      names: pipelineNames(state, entry, "greetings", true),
      extra: [{ origin: null, name: "cache", type: "String?", value: null }],
    });
    const update = commands[1];
    expect(update).toMatchObject({
      kind: "updateParams",
      params: [
        {
          origin: "outdir",
          name: "outdir",
          type: "String",
          value: "'results'",
        },
        { origin: null, name: "greetings", type: "GreetingsParams" },
        { origin: null, name: "cache", type: "String?" },
      ],
    });
    for (const c of commands) commit(state, accepted(state, c));
    expect(state.model.diagnostics()).toEqual([]);
    refused(state, commands[0] as never);
  });
});
