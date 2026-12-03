import { join } from "node:path";
import type { EditCommand } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { applyCommand } from "../../src/edit/apply";
import { readTree } from "../model/read-tree";
import { accepted, commit, refused, stateFor, texts } from "./helpers";

const cases = new URL("../../../../tools/oracle/cases/", import.meta.url)
  .pathname;
const tree = (name: string) =>
  Object.fromEntries(readTree(join(cases, name)).map((f) => [f.path, f.text]));

const MODULE = "modules/local/legacy_count/main.nf";
const migrate = (
  types = [
    { name: "meta", type: "Map" },
    { name: "reads", type: "Path" },
  ],
): EditCommand => ({
  kind: "migrateProcess",
  path: MODULE,
  name: "LEGACY_COUNT",
  types,
});

describe("F-322 MigrateProcess", () => {
  it("F-322 step 2 UX-45: the command adds the flag, the process parses as typed, directives, script and stub keep their bytes, and the inverse restores the start", async () => {
    const start = tree("f306-start");
    const state = await stateFor(start);
    const result = accepted(state, migrate());
    const before = start[MODULE] as string;
    const after = result.files.find((f) => f.path === MODULE)?.text as string;
    expect(after.startsWith("//")).toBe(true);
    expect(after).toContain(
      "nextflow.enable.types = true\n\nprocess LEGACY_COUNT {",
    );
    for (const kept of [
      '    tag "${meta.id}"\n',
      before.slice(before.indexOf("    script:")),
    ])
      expect(after).toContain(kept);
    // one patch per path, so one undo step
    expect(new Set(result.patches.map((p) => p.path)).size).toBe(
      result.patches.length,
    );
    commit(state, result);
    const typed = state.model
      .file(MODULE)
      ?.declarations.get("LEGACY_COUNT")?.declaration;
    expect(typed?.kind === "Process" && typed.typed).toBe(true);
    expect(state.model.diagnostics()).toEqual([]);
    // the inverse patches restore every file
    const back = new Map(Object.entries(texts(state)));
    for (const patch of result.inverse) {
      if (patch.kind !== "edit") continue;
      let text = back.get(patch.path) as string;
      for (const e of [...patch.edits].sort((a, b) => b.start - a.start))
        text = text.slice(0, e.start) + e.text + text.slice(e.end);
      back.set(patch.path, text);
    }
    expect(Object.fromEntries(back)).toEqual(start);
  });

  it("F-322 step 2: an empty type refuses naming the input", async () => {
    const state = await stateFor(tree("f306-start"));
    const result = refused(
      state,
      migrate([
        { name: "meta", type: " " },
        { name: "reads", type: "Path" },
      ]),
    );
    expect(result.code).toBe("invalid");
    expect(result.message).toContain("Enter a type for meta.");
    expect(result.fields?.[0]?.field.section).toBe("inputs");
  });

  it("F-322 step 2: a type that doesn't parse as typed refuses and changes nothing", async () => {
    const start = tree("f306-start");
    const state = await stateFor(start);
    const result = refused(
      state,
      migrate([
        { name: "meta", type: "Map<" },
        { name: "reads", type: "Path" },
      ]),
    );
    expect(result.message).toContain("doesn't parse");
    expect(texts(state)).toEqual(start);
  });

  it("F-322 step 1 UX-45: a blocked process refuses with the reason and a typed process is refused", async () => {
    const state = await stateFor({
      "main.nf":
        "process P {\n    input:\n    each x\n\n    script:\n    'echo'\n}\n",
    });
    const result = refused(state, {
      kind: "migrateProcess",
      path: "main.nf",
      name: "P",
      types: [],
    });
    expect(result.message).toContain("each input");
    const typed = await stateFor({
      "main.nf":
        "nextflow.enable.types = true\n\nprocess P {\n    input:\n    x: String\n\n    script:\n    'echo'\n}\n",
    });
    expect(
      applyCommand(typed, {
        kind: "migrateProcess",
        path: "main.nf",
        name: "P",
        types: [],
      }).ok,
    ).toBe(false);
  });

  it("F-322 UX-45: a sole emit output keeps its name, a doc comment stays on its process below the flag", async () => {
    const state = await stateFor({
      "main.nf": `/**\n * Doc.\n */\nprocess P {\n    input:\n    val x\n\n    output:\n    path 'a.txt', emit: a\n\n    script:\n    "touch a.txt"\n}\n\n`,
    });
    const result = accepted(state, {
      kind: "migrateProcess",
      path: "main.nf",
      name: "P",
      types: [{ name: "x", type: "String" }],
    });
    expect(result.files[0]?.text).toBe(
      `nextflow.enable.types = true\n\n/**\n * Doc.\n */\nprocess P {\n    input:\n    x: String\n\n    output:\n    a = file('a.txt')\n\n    script:\n    "touch a.txt"\n}\n\n`,
    );
  });

  it("F-322 LA-14: a sole emit output read by a legacy caller keeps .out.a, and a typed caller reads the call itself", async () => {
    const module = `process P {\n    input:\n    val x\n\n    output:\n    path 'a.txt', emit: a\n\n    script:\n    "touch a.txt"\n}\n`;
    const legacy = await stateFor({
      "mod.nf": module,
      "main.nf":
        "include { P } from './mod.nf'\n\nworkflow {\n    P(channel.of('a'))\n    P.out.a.view()\n}\n",
    });
    const command: EditCommand = {
      kind: "migrateProcess",
      path: "mod.nf",
      name: "P",
      types: [{ name: "x", type: "String" }],
    };
    const result = accepted(legacy, command);
    expect(result.files.map((f) => f.path)).toEqual(["mod.nf"]);
    expect(result.files[0]?.text).toContain("a = file('a.txt')");
    const typed = await stateFor({
      "mod.nf": module,
      "main.nf":
        "nextflow.enable.types = true\n\ninclude { P } from './mod.nf'\n\nworkflow {\n    r = P(channel.of('a'))\n    r.a.view()\n}\n",
    });
    const files = accepted(typed, command).files;
    expect(files.find((f) => f.path === "main.nf")?.text).toContain("r.view()");
  });

  it("F-322 UX-45: a glob path output is refused", async () => {
    const state = await stateFor({
      "main.nf":
        "process P {\n    input:\n    val x\n\n    output:\n    path '*.txt'\n\n    script:\n    'echo'\n}\n",
    });
    const result = refused(state, {
      kind: "migrateProcess",
      path: "main.nf",
      name: "P",
      types: [{ name: "x", type: "String" }],
    });
    expect(result.message).toContain("glob");
  });

  it("F-322 UX-45: a file that already has the types flag gets no second one", async () => {
    const state = await stateFor({
      "main.nf":
        "nextflow.enable.types = true\n\nprocess P {\n    input:\n    x: String\n\n    script:\n    'echo'\n}\n",
    });
    // such a process is typed already: the command refuses
    expect(
      refused(state, {
        kind: "migrateProcess",
        path: "main.nf",
        name: "P",
        types: [],
      }).code,
    ).toBe("invalid");
    // a flag turned off leaves the process legacy: the flag is switched on, not repeated
    const off = await stateFor({
      "main.nf":
        "nextflow.enable.types = false\n\nprocess P {\n    input:\n    val x\n\n    script:\n    'echo'\n}\n",
    });
    const text = accepted(off, {
      kind: "migrateProcess",
      path: "main.nf",
      name: "P",
      types: [{ name: "x", type: "String" }],
    }).files[0]?.text as string;
    expect(text.match(/enable\.types/g)).toHaveLength(1);
    expect(text).toContain("nextflow.enable.types = true");
  });
});
