import { describe, expect, it } from "vitest";
import { applyPatches } from "../../src/edit/patches";
import { accepted, commit, refused, stateFor, texts } from "./helpers";

const blank = [
  "nextflow.enable.types = true",
  "",
  "/**",
  " * The pipeline's parameters.",
  " */",
  "params {",
  "}",
  "",
  "/**",
  " * The pipeline's entry workflow.",
  " */",
  "workflow {",
  "}",
  "",
].join("\n");
const row = {
  origin: null,
  name: "new_output",
  type: "Channel<Path>",
  path: "new_output",
};

const withStatements = [
  "nextflow.enable.types = true",
  "",
  "workflow {",
  "    ch = channel.of('x')",
  "    ch.view()",
  "}",
  "",
].join("\n");

describe("F-314 UpdateOutputs", () => {
  it("F-314 step 4 LA-40: in the blank template the output block, main: placeholder and publish: are written together", async () => {
    const state = await stateFor({ "main.nf": blank });
    const r = accepted(state, {
      kind: "updateOutputs",
      path: "main.nf",
      outputs: [row],
    });
    expect(r.patches).toHaveLength(1);
    const text = r.files[0]?.text ?? "";
    expect(text).toContain(" */\nworkflow {\n");
    expect(text).toContain("    main:\n    new_output = channel.empty()\n");
    expect(text).toContain("    publish:\n    new_output = new_output\n}");
    expect(text).toContain(
      "\n\noutput {\n    new_output: Channel<Path> {\n        path 'new_output'\n    }\n}\n",
    );
    commit(state, r);
    const file = state.model.file("main.nf");
    expect(file?.source.problems).toEqual([]);
    expect(
      applyPatches(new Map(Object.entries(texts(state))), r.inverse).files.get(
        "main.nf",
      ),
    ).toBe(blank);
  });

  it("F-314 step 3: with statements in main, publish: new_output = null is appended and the output declared", async () => {
    const state = await stateFor({ "main.nf": withStatements });
    const r = accepted(state, {
      kind: "updateOutputs",
      path: "main.nf",
      outputs: [row],
    });
    const text = r.files[0]?.text ?? "";
    expect(text).toContain(
      "    ch.view()\n\n    publish:\n    new_output = null\n}",
    );
    expect(text).not.toContain("channel.empty()");
    expect(text).toContain("output {\n    new_output: Channel<Path> {");
    // a second output goes into the existing block and publish section
    commit(state, r);
    const second = accepted(state, {
      kind: "updateOutputs",
      path: "main.nf",
      outputs: [
        {
          origin: "new_output",
          name: "new_output",
          type: "Channel<Path>",
          path: "new_output",
        },
        { ...row, name: "new_output_2", path: "new_output_2" },
      ],
    });
    const next = second.files[0]?.text ?? "";
    expect(next).toContain("    new_output = null\n    new_output_2 = null\n}");
    expect(next).toContain(
      "        path 'new_output'\n    }\n    new_output_2: Channel<Path> {\n        path 'new_output_2'\n    }\n}\n",
    );
    commit(state, second);
    expect(state.model.file("main.nf")?.source.problems).toEqual([]);
  });

  it("F-314: a named workflow's file, a changed row and a taken name are refused", async () => {
    const state = await stateFor({
      "main.nf": withStatements,
      "sub.nf":
        "nextflow.enable.types = true\n\nworkflow SUB {\n    main:\n    x = 1\n}\n",
    });
    const before = texts(state);
    for (const command of [
      { kind: "updateOutputs", path: "sub.nf", outputs: [row] },
      {
        kind: "updateOutputs",
        path: "main.nf",
        outputs: [{ ...row, name: "ch" }],
      },
      {
        kind: "updateOutputs",
        path: "main.nf",
        outputs: [{ ...row, path: "a'b" }],
      },
      { kind: "updateOutputs", path: "main.nf", outputs: [] },
      {
        kind: "updateOutputs",
        path: "main.nf",
        outputs: [{ ...row, origin: "gone" }],
      },
    ] as const)
      expect(refused(state, command).code, JSON.stringify(command)).toBe(
        "invalid",
      );
    expect(texts(state)).toEqual(before);
  });
});
