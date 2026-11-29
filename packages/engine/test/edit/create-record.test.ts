import { describe, expect, it } from "vitest";
import { applyPatches } from "../../src/edit/patches";
import { accepted, commit, refused, stateFor, texts } from "./helpers";

const start = [
  "nextflow.enable.types = true",
  "",
  "include { HELLO } from './modules/hello.nf'",
  "",
  "process SAY {",
  "    exec:",
  "    println('x')",
  "}",
  "",
  "workflow {",
  "    HELLO()",
  "}",
  "",
].join("\n");
const hello =
  "nextflow.enable.types = true\n\nprocess HELLO {\n    exec:\n    println('h')\n}\n";

const files = { "main.nf": start, "modules/hello.nf": hello };

describe("F-314 CreateRecord and CreateFunction", () => {
  it("F-314 AR-21: CreateRecord writes a record with one field and an enum with one constant, before the first process", async () => {
    const state = await stateFor(files);
    const r = accepted(state, {
      kind: "createRecord",
      path: "main.nf",
      name: "NewRecord",
      type: "record",
    });
    expect(r.files[0]?.text).toBe(
      start.replace(
        "process SAY",
        "record NewRecord {\n    id: String\n}\n\nprocess SAY",
      ),
    );
    commit(state, r);
    const e = accepted(state, {
      kind: "createRecord",
      path: "main.nf",
      name: "NewEnum",
      type: "enum",
    });
    expect(e.files[0]?.text).toBe(
      start.replace(
        "process SAY",
        "record NewRecord {\n    id: String\n}\n\nenum NewEnum {\n    VALUE,\n}\n\nprocess SAY",
      ),
    );
    commit(state, e);
    const undone = applyPatches(
      applyPatches(new Map(Object.entries(texts(state))), e.inverse).files,
      r.inverse,
    );
    expect(undone.files.get("main.nf")).toBe(start);
  });

  it("F-314 AR-21: CreateFunction writes def new_function() {} after the records", async () => {
    const state = await stateFor(files);
    commit(
      state,
      accepted(state, {
        kind: "createRecord",
        path: "main.nf",
        name: "NewRecord",
        type: "record",
      }),
    );
    const f = accepted(state, {
      kind: "createFunction",
      path: "main.nf",
      name: "new_function",
    });
    expect(f.files[0]?.text).toBe(
      start.replace(
        "process SAY",
        "record NewRecord {\n    id: String\n}\n\ndef new_function() {\n}\n\nprocess SAY",
      ),
    );
  });

  it("F-314: a declaration goes after the includes when no declaration is there, and at the end of a script with none", async () => {
    const state = await stateFor({
      "main.nf": "nextflow.enable.types = true\n",
      "b.nf": "nextflow.enable.types = true\n\ninclude { X } from './a.nf'\n",
      "a.nf":
        "nextflow.enable.types = true\n\nprocess X {\n    exec:\n    println('x')\n}\n",
    });
    expect(
      accepted(state, {
        kind: "createFunction",
        path: "main.nf",
        name: "f",
      }).files[0]?.text,
    ).toBe("nextflow.enable.types = true\n\ndef f() {\n}\n");
    expect(
      accepted(state, {
        kind: "createFunction",
        path: "b.nf",
        name: "f",
      }).files[0]?.text,
    ).toBe(
      "nextflow.enable.types = true\n\ninclude { X } from './a.nf'\n\ndef f() {\n}\n",
    );
  });

  it("F-314: a taken or invalid name, a missing file and a legacy script are refused", async () => {
    const state = await stateFor({ ...files, "legacy.nf": "workflow {\n}\n" });
    const before = texts(state);
    for (const command of [
      { kind: "createRecord", path: "main.nf", name: "SAY", type: "record" },
      { kind: "createRecord", path: "main.nf", name: "HELLO", type: "enum" },
      { kind: "createRecord", path: "main.nf", name: "1x", type: "record" },
      { kind: "createRecord", path: "nope.nf", name: "R", type: "record" },
      { kind: "createRecord", path: "legacy.nf", name: "R", type: "record" },
      { kind: "createFunction", path: "main.nf", name: "SAY" },
      { kind: "createFunction", path: "main.nf", name: "channel" },
      { kind: "createFunction", path: "main.nf", name: "file" },
    ] as const)
      expect(refused(state, command).code, JSON.stringify(command)).toMatch(
        /invalid|not-found/,
      );
    expect(texts(state)).toEqual(before);
  });
});
