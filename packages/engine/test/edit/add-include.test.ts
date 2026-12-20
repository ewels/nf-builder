import { describe, expect, it } from "vitest";
import { applyPatches } from "../../src/edit/patches";
import { accepted, commit, main, refused, stateFor, texts } from "./helpers";

const B = "process B {\n    script:\n    'b'\n}\n";
const files = {
  "b.nf": B,
  "modules/local/c/main.nf": "process C {\n    script:\n    'c'\n}\n",
  "main.nf": "include { B } from './b.nf'\n\nworkflow {\n    B()\n}\n",
};

describe("F-310 AddInclude", () => {
  it("F-310 AR-21: AddInclude inserts `include { X as X_2 } from '<rel>'` at an item boundary, and the inverse restores the bytes", async () => {
    const state = await stateFor(files);
    const before = texts(state);
    const r = accepted(state, {
      kind: "addInclude",
      caller: "main.nf",
      name: "B",
      alias: "B_2",
      source: "./b.nf",
    });
    expect(main(r)).toBe(
      "include { B } from './b.nf'\ninclude { B as B_2 } from './b.nf'\n\nworkflow {\n    B()\n}\n",
    );
    commit(state, r);
    expect(state.model.file("main.nf")?.source.problems).toEqual([]);
    expect(state.model.lookup("main.nf", "B_2")?.kind).toBe("include");
    const back = applyPatches(new Map(Object.entries(texts(state))), r.inverse);
    expect(Object.fromEntries(back.files)).toEqual(before);
  });

  it("F-310 AR-21: AddInclude without an alias includes the name as it is", async () => {
    const state = await stateFor(files);
    const r = accepted(state, {
      kind: "addInclude",
      caller: "main.nf",
      name: "C",
      alias: null,
      source: "./modules/local/c/main.nf",
    });
    expect(main(r)).toContain(
      "include { B } from './b.nf'\ninclude { C } from './modules/local/c/main.nf'\n",
    );
  });

  it("F-310: refuses a name or alias already bound in the caller, a source outside the project or missing, and a caller with top-level statements", async () => {
    const state = await stateFor({
      ...files,
      "stmt.nf": "x = 1\n\nworkflow {\n}\n",
    });
    const add = (over: object) =>
      refused(state, {
        kind: "addInclude",
        caller: "main.nf",
        name: "C",
        alias: null,
        source: "./modules/local/c/main.nf",
        ...over,
      });
    expect(add({ name: "B", source: "./b.nf" }).message).toContain("B");
    expect(add({ alias: "B" }).code).toBe("invalid");
    expect(add({ source: "../outside.nf" }).message).toContain("outside");
    expect(add({ source: "./nope.nf" }).code).toBe("invalid");
    expect(add({ name: "not valid" }).code).toBe("invalid");
    expect(add({ caller: "stmt.nf" }).message).toContain(
      "outside a workflow block",
    );
    expect(add({ caller: "gone.nf" }).code).toBe("not-found");
    expect(texts(state)["main.nf"]).toBe(files["main.nf"]);
  });
});

describe("F-314 AddInclude pipelines and plugins", () => {
  const typedFiles = {
    "pipelines/greet/main.nf":
      "nextflow.enable.types = true\n\nworkflow {\n    main:\n    channel.of('Hello').view()\n}\n",
    "lib.nf":
      "nextflow.enable.types = true\n\ndef shout(text: String) -> String {\n    text.toUpperCase()\n}\n",
    "main.nf":
      "nextflow.enable.types = true\n\nworkflow {\n    channel.of(1).view()\n}\n",
    "legacy.nf": "workflow {\n    channel.of(1).view()\n}\n",
  };

  it("F-314: `workflow as GREET` is accepted only with an alias and a typed source", async () => {
    const state = await stateFor(typedFiles);
    const r = accepted(state, {
      kind: "addInclude",
      caller: "main.nf",
      name: "workflow",
      alias: "GREET",
      source: "./pipelines/greet/main.nf",
    });
    expect(main(r)).toContain(
      "include { workflow as GREET } from './pipelines/greet/main.nf'",
    );
    commit(state, r);
    expect(state.model.file("main.nf")?.source.problems).toEqual([]);
    const before = texts(state);
    for (const command of [
      { alias: null, caller: "main.nf", source: "./pipelines/greet/main.nf" },
      { alias: "G", caller: "main.nf", source: "./lib.nf" },
      { alias: "G", caller: "legacy.nf", source: "./pipelines/greet/main.nf" },
    ])
      expect(
        refused(state, { kind: "addInclude", name: "workflow", ...command })
          .code,
        JSON.stringify(command),
      ).toBe("invalid");
    expect(texts(state)).toEqual(before);
  });

  it("F-314: `plugin/nf-schema` is accepted as a source", async () => {
    const state = await stateFor(typedFiles);
    const r = accepted(state, {
      kind: "addInclude",
      caller: "main.nf",
      name: "samplesheetToList",
      alias: null,
      source: "plugin/nf-schema",
    });
    expect(main(r)).toContain(
      "include { samplesheetToList } from 'plugin/nf-schema'",
    );
    expect(
      refused(state, {
        kind: "addInclude",
        caller: "main.nf",
        name: "x",
        alias: null,
        source: "plugin/../etc",
      }).code,
    ).toBe("invalid");
  });
});

describe("F-414 AddInclude paramsAlias", () => {
  const typed = {
    "main.nf": "nextflow.enable.types = true\n\nworkflow {\n}\n",
    "pipelines/p/main.nf":
      "nextflow.enable.types = true\n\nparams {\n    names: String = 'a'\n}\n\nworkflow P {\n    main:\n    println params.names\n}\n\nworkflow {\n    main:\n    P()\n}\n",
    "pipelines/q/main.nf":
      "nextflow.enable.types = true\n\nworkflow {\n    main:\n    println 'q'\n}\n",
  };
  const add = (over: object = {}) => ({
    kind: "addInclude" as const,
    caller: "main.nf",
    name: "workflow",
    alias: "P",
    paramsAlias: "PParams",
    source: "./pipelines/p/main.nf",
    ...over,
  });

  it("F-414 AR-21: AddInclude with paramsAlias writes `include { params as P ; workflow as W }` on one line, and the model binds P to the params block", async () => {
    const state = await stateFor(typed);
    const before = texts(state);
    const r = accepted(state, add());
    expect(main(r)).toBe(
      "nextflow.enable.types = true\n\ninclude { params as PParams ; workflow as P } from './pipelines/p/main.nf'\n\nworkflow {\n}\n",
    );
    commit(state, r);
    expect(state.model.file("main.nf")?.source.problems).toEqual([]);
    expect(state.model.lookup("main.nf", "PParams")?.kind).toBe("include");
    expect(state.model.lookup("main.nf", "P")?.kind).toBe("include");
    const include = state.model
      .file("main.nf")
      ?.includes.find((i) => i.kind === "script");
    const entries = include?.kind === "script" ? include.entries : [];
    expect(entries.map((e) => [e.entry.name.name, e.pipeline])).toEqual([
      ["params", true],
      ["workflow", true],
    ]);
    const back = applyPatches(new Map(Object.entries(texts(state))), r.inverse);
    expect(Object.fromEntries(back.files)).toEqual(before);
  });

  it("F-414 AR-21: AddInclude refuses a paramsAlias without `workflow`, a lower-case paramsAlias, a source with no params block and a bound alias", async () => {
    const state = await stateFor(typed);
    const before = texts(state);
    for (const over of [
      { name: "P2" },
      { paramsAlias: "pParams" },
      { paramsAlias: "" },
      { paramsAlias: "P" },
      { source: "./pipelines/q/main.nf", alias: "Q" },
      { source: "plugin/nf-x" },
    ])
      refused(state, add(over));
    expect(texts(state)).toEqual(before);
    commit(state, accepted(state, add()));
    refused(state, add({ alias: "P3" }));
  });
});
