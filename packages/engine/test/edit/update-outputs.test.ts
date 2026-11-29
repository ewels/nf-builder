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

  it("F-314: a named workflow's file, a taken name, a bad path, an empty list with no block and an unknown origin are refused", async () => {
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

const published = [
  "nextflow.enable.types = true",
  "",
  "workflow {",
  "    main:",
  "    greeting = channel.of('x')",
  "    names = channel.of('y')",
  "",
  "    publish:",
  "    // the greeting",
  "    greeting_file = greeting",
  "    names_file = names",
  "}",
  "",
  "output {",
  "    // the greeting file",
  "    greeting_file: Channel<String> {",
  "        path 'greetings'",
  "    }",
  "    names_file: Channel<String> {",
  "        path 'names'",
  "        index {",
  "            path 'names.csv'",
  "        }",
  "    }",
  "}",
  "",
].join("\n");
const greetingRow = {
  origin: "greeting_file",
  name: "greeting_file",
  type: "Channel<String>",
  path: "greetings",
};
const namesRow = {
  origin: "names_file",
  name: "names_file",
  type: "Channel<String>",
  path: "",
};

describe("F-305 UpdateOutputs", () => {
  it("F-305 step 1 UX-41: renaming an output renames its publish entry, keeping both comments", async () => {
    const state = await stateFor({ "main.nf": published });
    const r = accepted(state, {
      kind: "updateOutputs",
      path: "main.nf",
      outputs: [{ ...greetingRow, name: "salutation_file" }, namesRow],
    });
    const text = r.files[0]?.text ?? "";
    expect(text).toContain(
      "    // the greeting\n    salutation_file = greeting\n",
    );
    expect(text).toContain(
      "    // the greeting file\n    salutation_file: Channel<String> {\n        path 'greetings'\n    }\n",
    );
    // the other output, with a body the form doesn't model, keeps its bytes
    expect(text).toContain(
      "    names_file: Channel<String> {\n        path 'names'\n        index {\n            path 'names.csv'\n        }\n    }\n",
    );
    commit(state, r);
    expect(state.model.file("main.nf")?.source.problems).toEqual([]);
    expect(
      applyPatches(new Map(Object.entries(texts(state))), r.inverse).files.get(
        "main.nf",
      ),
    ).toBe(published);
  });

  it("F-305 step 1: a changed path and type are written in place", async () => {
    const state = await stateFor({ "main.nf": published });
    const r = accepted(state, {
      kind: "updateOutputs",
      path: "main.nf",
      outputs: [
        { ...greetingRow, path: "hello", type: "Channel<Path>" },
        namesRow,
      ],
    });
    expect(r.files[0]?.text).toBe(
      published
        .replace(
          "greeting_file: Channel<String> {",
          "greeting_file: Channel<Path> {",
        )
        .replace("path 'greetings'", "path 'hello'"),
    );
  });

  it("F-305 step 1: removing one output removes its declaration and publish entry with their comments", async () => {
    const state = await stateFor({ "main.nf": published });
    const r = accepted(state, {
      kind: "updateOutputs",
      path: "main.nf",
      outputs: [namesRow],
    });
    const text = r.files[0]?.text ?? "";
    expect(text).not.toContain("greeting_file");
    expect(text).not.toContain("the greeting");
    expect(text).toContain("    publish:\n    names_file = names\n}");
    commit(state, r);
    expect(state.model.file("main.nf")?.source.problems).toEqual([]);
  });

  it("F-305 step 1 UX-41: removing the last output removes the output block and publish: together", async () => {
    const one = published
      .replace("    names = channel.of('y')\n", "")
      .replace("    names_file = names\n", "")
      .replace(
        "    names_file: Channel<String> {\n        path 'names'\n        index {\n            path 'names.csv'\n        }\n    }\n",
        "",
      );
    const state = await stateFor({ "main.nf": one });
    const r = accepted(state, {
      kind: "updateOutputs",
      path: "main.nf",
      outputs: [],
    });
    expect(r.files[0]?.text).toBe(
      [
        "nextflow.enable.types = true",
        "",
        "workflow {",
        // the printer leaves out `main:` when no other section follows
        "    greeting = channel.of('x')",
        "}",
        "",
      ].join("\n"),
    );
    commit(state, r);
    expect(state.model.file("main.nf")?.source.problems).toEqual([]);
  });

  it("F-305: a rename to a name the workflow uses is refused, and so is an origin that isn't there", async () => {
    const state = await stateFor({ "main.nf": published });
    const before = texts(state);
    for (const outputs of [
      [{ ...greetingRow, name: "greeting" }, namesRow],
      [{ ...greetingRow, name: "names_file" }, namesRow],
      [greetingRow, namesRow, { ...greetingRow, origin: "gone", name: "z" }],
    ])
      expect(
        refused(state, { kind: "updateOutputs", path: "main.nf", outputs })
          .code,
      ).toBe("invalid");
    expect(texts(state)).toEqual(before);
  });
});
