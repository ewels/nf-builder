import { describe, expect, it } from "vitest";
import {
  undocumentedParam,
  undocumentedPort,
  undocumentedProcess,
  undocumentedWorkflow,
} from "../../src/lints/docs.ts";
import { at, run } from "./context.ts";

const TYPED = "nextflow.enable.types = true\n\n";

describe("F-312 LA-54 documentation suggestions", () => {
  it("F-312 LA-54: a process or workflow with no doc comment gives one suggestion and no port suggestions", () => {
    const text = [
      `${TYPED}process hello {`,
      "    input:",
      "    x: String",
      "    output:",
      "    out: String = x",
      "    exec:",
      "    println x",
      "}",
      "workflow flow {",
      "    take:",
      "    a: String",
      "    main:",
      "    hello(a)",
      "}",
      "workflow {",
      "}",
    ].join("\n");
    const process = run(undocumentedProcess, text);
    expect(at(text, process)).toEqual(["hello"]);
    expect(process[0]?.open).toEqual({
      path: "main.nf",
      declaration: "hello",
      field: { section: "description", row: null, part: null },
    });
    const workflow = run(undocumentedWorkflow, text);
    expect(at(text, workflow)).toEqual(["flow", "workflow"]);
    expect(workflow.map((f) => f.open?.declaration)).toEqual(["flow", ""]);
    expect(run(undocumentedPort, text)).toEqual([]);
  });

  it("F-312 LA-54: with a comment, each undescribed input, output, take and emit gives one suggestion", () => {
    const text = [
      `${TYPED}/**`,
      " * Greets.",
      " *",
      " * @param name who",
      " * @return text the file",
      " */",
      "process hello {",
      "    input:",
      "    name: String",
      "    other: String",
      "    output:",
      "    text: String = name",
      "    done: String = other",
      "    exec:",
      "    println name",
      "}",
      "/** Runs it. */",
      "workflow flow {",
      "    take:",
      "    a: String",
      "    main:",
      "    hello(a, a)",
      "    emit:",
      "    r = a",
      "}",
    ].join("\n");
    expect(run(undocumentedProcess, text)).toEqual([]);
    expect(run(undocumentedWorkflow, text)).toEqual([]);
    const ports = run(undocumentedPort, text);
    expect(at(text, ports)).toEqual([
      "other: String",
      "done: String = other",
      "a: String",
      "r = a",
    ]);
    // a workflow's rows are `takes` and `emits`, as F-316's form names them
    expect(ports.map((f) => f.open?.field)).toEqual([
      { section: "inputs", row: 1, part: "description" },
      { section: "outputs", row: 1, part: "description" },
      { section: "takes", row: 0, part: "description" },
      { section: "emits", row: 0, part: "description" },
    ]);
    expect(ports.map((f) => f.open?.declaration)).toEqual([
      "hello",
      "hello",
      "flow",
      "flow",
    ]);
    expect(ports.every((f) => f.fix === undefined)).toBe(true);
  });

  it("F-312 LA-54: a list-style comment describes its ports too", () => {
    const text = [
      `${TYPED}/**`,
      " * Greets.",
      " *",
      " * Inputs:",
      " *   - name: who",
      " */",
      "process hello {",
      "    input:",
      "    name: String",
      "    exec:",
      "    println name",
      "}",
    ].join("\n");
    expect(run(undocumentedPort, text)).toEqual([]);
  });

  it("F-312 LA-54: registry module files give none", () => {
    const text = `${TYPED}process hello {\n    exec:\n    println 1\n}\nworkflow {\n}\n`;
    const extra = { registry: true };
    expect(run(undocumentedProcess, text, "script", extra)).toEqual([]);
    expect(run(undocumentedWorkflow, text, "script", extra)).toEqual([]);
    expect(run(undocumentedPort, text, "script", extra)).toEqual([]);
    expect(run(undocumentedProcess, text)).toHaveLength(1);
  });

  it("F-312 LA-54: a legacy process gets the declaration suggestion only", () => {
    const text =
      "/** Counts. */\nprocess hello {\n    input:\n    val x\n    exec:\n    println x\n}\nprocess other {\n    exec:\n    println 1\n}\n";
    expect(at(text, run(undocumentedProcess, text))).toEqual(["other"]);
    expect(run(undocumentedPort, text)).toEqual([]);
  });

  it("F-312 LA-54 LA-53: a parameter with no schema description gives one suggestion that opens the schema", () => {
    const text = `${TYPED}params {\n    input: String\n    outdir: String = 'out'\n}\n`;
    const schema = {
      exists: true,
      described: new Set(["outdir"]),
      names: new Set(["input", "outdir"]),
    };
    const found = run(undocumentedParam, text, "script", {
      schema: () => schema,
    });
    expect(at(text, found)).toEqual(["input"]);
    expect(found[0]?.open).toEqual({
      path: "nextflow_schema.json",
      declaration: "input",
      field: { section: "description", row: null, part: null },
    });
    expect(found[0]?.message).toContain(" -- add ");
    // a schema that doesn't apply (not the entry file's, or invalid) raises nothing
    expect(run(undocumentedParam, text)).toEqual([]);
    expect(
      run(undocumentedParam, text, "script", {
        registry: true,
        schema: () => schema,
      }),
    ).toEqual([]);
  });

  it("F-312 LA-53 LA-54: with no schema file the suggestion stays and sets open (the engine resolves it to creating the file)", () => {
    const text = `${TYPED}params {\n    input: String\n}\n`;
    const found = run(undocumentedParam, text, "script", {
      schema: () => ({ exists: false, described: new Set(), names: new Set() }),
    });
    expect(at(text, found)).toEqual(["input"]);
    expect(found[0]?.open?.path).toBe("nextflow_schema.json");
    expect(found[0]?.message).toContain(" -- add ");
  });

  it("F-602 LA-54: undocumented-param skips params absent from the schema (schema-missing-param covers them)", () => {
    const text = `${TYPED}params {\n    input: String\n    extra: String\n}\n`;
    const found = run(undocumentedParam, text, "script", {
      schema: () => ({
        exists: true,
        described: new Set(),
        names: new Set(["input"]),
      }),
    });
    expect(at(text, found)).toEqual(["input"]);
  });
});
