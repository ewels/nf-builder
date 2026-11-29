import { describe, expect, it } from "vitest";
import { applyPatches } from "../../src/edit/patches";
import { accepted, commit, refused, stateFor, texts } from "./helpers";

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

describe("F-314 AddFactory", () => {
  it("F-314 AR-21: AddFactory appends a bare channel.of() to main and reprints once", async () => {
    const state = await stateFor({ "main.nf": typed });
    const r = accepted(state, { kind: "addFactory", target, factory: "of" });
    expect(r.patches).toHaveLength(1);
    expect(r.files[0]?.text).toBe(
      [
        "nextflow.enable.types = true",
        "",
        "workflow {",
        "    ch = channel.of(1, 2)",
        "    channel.of()",
        "}",
        "",
      ].join("\n"),
    );
    commit(state, r);
    const undone = applyPatches(
      new Map(Object.entries(texts(state))),
      r.inverse,
    );
    expect(undone.files.get("main.nf")).toBe(typed);
  });

  it("F-314 UX-15: each palette factory writes its insert text", async () => {
    for (const [factory, call] of [
      ["fromPath", "channel.fromPath('*.txt')"],
      ["value", "channel.value(null)"],
      ["topic", "channel.topic('new_topic')"],
      ["fromLineage", "channel.fromLineage(label: 'new_label')"],
    ] as const) {
      const state = await stateFor({ "main.nf": typed });
      const r = accepted(state, { kind: "addFactory", target, factory });
      expect(r.files[0]?.text, factory).toContain(`    ${call}\n}`);
    }
  });

  it("F-314 AR-24: an unknown factory is refused and nothing changes", async () => {
    const state = await stateFor({ "main.nf": typed });
    const before = texts(state);
    for (const factory of ["nope", "fromFilePairs", "of(1)", ""])
      expect(
        refused(state, { kind: "addFactory", target, factory }).code,
        factory,
      ).toBe("invalid");
    expect(texts(state)).toEqual(before);
  });
});
