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

  it("F-314: a script with legacy params.x = assignments, a changed row and a bad name are refused", async () => {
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
      {
        kind: "updateParams",
        path: "main.nf",
        params: [{ ...kept, value: "'Hi'" }, newRow],
      },
      { kind: "updateParams", path: "main.nf", params: [newRow] },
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
