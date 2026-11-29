import { describe, expect, it } from "vitest";
import { applyPatches } from "../../src/edit/patches";
import { accepted, commit, refused, stateFor, texts } from "./helpers";

const legacy = [
  "workflow {",
  "    main:",
  "    ch = channel.of(1, 2)",
  "}",
  "",
].join("\n");
const typed = [
  "nextflow.enable.types = true",
  "",
  "workflow {",
  "    main:",
  "    ch = channel.of(1, 2)",
  "}",
  "",
].join("\n");
const target = { path: "main.nf", workflow: null };

describe("F-315 AddStatements", () => {
  it("F-315 AR-21: appends statements to main and reprints once", async () => {
    const state = await stateFor({ "main.nf": legacy });
    const r = accepted(state, {
      kind: "addStatements",
      target,
      text: "doubled = ch.map { n -> n * 2 }\ndoubled.view()",
    });
    expect(r.patches).toHaveLength(1);
    expect(r.files[0]?.text).toBe(
      [
        "workflow {",
        "    ch = channel.of(1, 2)",
        "    doubled = ch.map { n -> n * 2 }",
        "    doubled.view()",
        "}",
        "",
      ].join("\n"),
    );
    commit(state, r);
    const undone = applyPatches(
      new Map(Object.entries(texts(state))),
      r.inverse,
    );
    expect(undone.files.get("main.nf")).toBe(legacy);
  });

  it("F-315 AR-24: text that doesn't parse, or holds a declaration, is refused and nothing changes", async () => {
    const state = await stateFor({ "main.nf": legacy });
    const before = texts(state);
    for (const text of [
      "x = (",
      "x = 1\n}\nworkflow Other {\n    y = 2",
      "emit:\n    x",
      "include { X } from './x.nf'",
      "",
    ]) {
      const r = refused(state, { kind: "addStatements", target, text });
      expect(r.code, text).toBe("invalid");
    }
    expect(texts(state)).toEqual(before);
  });

  it("F-315: typed and legacy files parse the text under their own flags", async () => {
    const typedState = await stateFor({ "main.nf": typed });
    const ok = accepted(typedState, {
      kind: "addStatements",
      target,
      text: "n = ch.count()",
    });
    const text = ok.files[0]?.text ?? "";
    expect(text.startsWith("nextflow.enable.types = true\n")).toBe(true);
    expect(text).toContain("    n = ch.count()");
    commit(typedState, ok);
    const file = typedState.model.file("main.nf");
    expect(file?.source.problems).toEqual([]);
    const legacyState = await stateFor({ "main.nf": legacy });
    const old = accepted(legacyState, {
      kind: "addStatements",
      target,
      text: "n = ch.count()",
    });
    expect(old.files[0]?.text).not.toContain("enable.types");
  });
});
