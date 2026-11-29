import type { ScriptSourceFile } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { createEditState } from "../../src/edit/apply";
import {
  outputBlockOf,
  outputRowsOf,
  outputsForm,
  paramRowsOf,
  paramsBlockOf,
  paramsForm,
} from "../../src/form/read-blocks";
import { formAt } from "../../src/form/read-form";
import { version } from "../edit/helpers";

const MAIN = [
  "nextflow.enable.types = true",
  "",
  "params {",
  "    greeting: String = 'Hello'",
  "    times: Integer = 1 + 1",
  "    extra: String?",
  "    quoted: String = 'it\\'s'",
  "}",
  "",
  "workflow {",
  "    main:",
  "    a = channel.of(params.greeting)",
  "    b = channel.of(params.times)",
  "",
  "    publish:",
  "    one = a",
  "}",
  "",
  "output {",
  "    one: Channel<String> {",
  "        path 'ones'",
  "    }",
  "    two: Channel<String> {",
  "        path 'twos'",
  "        index {",
  "            path 'twos.csv'",
  "        }",
  "    }",
  "    three {",
  '        path "3-${1}"',
  "    }",
  "}",
  "",
].join("\n");

const file = async (): Promise<ScriptSourceFile> => {
  const state = await createEditState(version, [
    { path: "main.nf", text: MAIN },
  ]);
  return state.model.file("main.nf")?.source as ScriptSourceFile;
};

describe("F-305 read the params and output blocks", () => {
  it("F-305 UX-41 LA-26: a param reads with its type, a default in Text mode, in Expression mode or none", async () => {
    const f = await file();
    const form = paramsForm(f, paramsBlockOf(f) as never);
    expect(form.params).toEqual([
      {
        origin: "greeting",
        name: "greeting",
        type: "String",
        mode: "string",
        value: "Hello",
      },
      {
        origin: "times",
        name: "times",
        type: "Integer",
        mode: "expression",
        value: "1 + 1",
      },
      {
        origin: "extra",
        name: "extra",
        type: "String?",
        mode: "expression",
        value: null,
      },
      {
        origin: "quoted",
        name: "quoted",
        type: "String",
        mode: "string",
        value: "it's",
      },
    ]);
  });

  it("F-305 UX-41 LA-26: the rows an UpdateParams takes write a Text default with its quotes and an empty Expression as none", async () => {
    const f = await file();
    const form = paramsForm(f, paramsBlockOf(f) as never);
    expect(paramRowsOf(form).map((r) => r.value)).toEqual([
      "'Hello'",
      "1 + 1",
      null,
      "'it\\'s'",
    ]);
    expect(
      paramRowsOf({
        kind: "params",
        params: [
          {
            origin: null,
            name: "a",
            type: "String",
            mode: "expression",
            value: "  ",
          },
          {
            origin: null,
            name: "b",
            type: "String",
            mode: "string",
            value: "",
          },
        ],
      }).map((r) => r.value),
    ).toEqual([null, "''"]);
  });

  it("F-305 UX-41 LA-26: an output reads with its path, what publishes it and whether its body is kept as written", async () => {
    const f = await file();
    const form = outputsForm(f, outputBlockOf(f) as never);
    expect(form.outputs).toEqual([
      {
        origin: "one",
        name: "one",
        type: "Channel<String>",
        path: "ones",
        custom: false,
        source: "a",
      },
      {
        origin: "two",
        name: "two",
        type: "Channel<String>",
        path: "",
        custom: true,
        source: null,
      },
      {
        origin: "three",
        name: "three",
        type: "",
        path: "",
        custom: true,
        source: null,
      },
    ]);
    expect(outputRowsOf(form).map((r) => [r.type, r.path])).toEqual([
      ["Channel<String>", "ones"],
      ["Channel<String>", ""],
      [null, ""],
    ]);
  });

  it("F-305: formAt refuses a script with no params block, no output block or legacy params, saying what to do", async () => {
    const bare = await createEditState(version, [
      {
        path: "main.nf",
        text: "nextflow.enable.types = true\n\nworkflow {\n}\n",
      },
      {
        path: "legacy.nf",
        text: "params.x = 1\n\nworkflow {\n    println(params.x)\n}\n",
      },
    ]);
    for (const [at, message] of [
      [{ kind: "params", path: "main.nf" }, /no params block yet/],
      [{ kind: "outputs", path: "main.nf" }, /no output block yet/],
      [
        { kind: "params", path: "legacy.nf" },
        /Legacy params are edited in the Code tab/,
      ],
    ] as const) {
      const read = formAt(bare, at);
      expect("form" in read).toBe(false);
      expect((read as Error).message).toMatch(message);
    }
  });
});
