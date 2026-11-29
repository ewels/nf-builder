import { describe, expect, it } from "vitest";
import { undefinedName } from "../../src/lints/undefined.ts";
import { at, run } from "./context.ts";

// Each case is a probe checked against `nextflow lint` 26.10.7 (F-324): the names it reports as "is not defined".
const names = (text: string): string[] => at(text, run(undefinedName, text));

describe("F-324 LA-55 undefined names", () => {
  it("F-324 LA-55: a free read in a workflow, a closure, a GString and a ternary is reported", () => {
    const text = [
      "workflow {",
      "    println(zz1)",
      "    channel.of(1).map { v -> v + zz2 }",
      // biome-ignore lint/suspicious/noTemplateCurlyInString: Nextflow source, not a template
      '    println("${zz3} and ${zz4.size()}")',
      "    println(zz5 ? zz6 : zz7)",
      "    m = [k: zz8, (zz9): 1]",
      "}",
    ].join("\n");
    expect(names(text)).toEqual([
      "zz1",
      "zz2",
      "zz3",
      "zz4",
      "zz5",
      "zz6",
      "zz7",
      "zz8",
      "zz9",
    ]);
  });

  it("F-324 LA-55: constants, functions, params, args, the implicit it and uppercase class names are defined", () => {
    const text = [
      "workflow {",
      "    println(workflow.runName + projectDir + params.x + args)",
      "    channel.of(1).map { it + 1 }",
      "    channel.of(1).map { -> it }",
      "    println(file('x') + Math.max(1, 2))",
      "}",
    ].join("\n");
    expect(names(text)).toEqual([]);
  });

  it("F-324 LA-55: def scoping follows blocks, catch clauses and the initializer", () => {
    const text = [
      "workflow {",
      "    if (true) { def inner = 1 }",
      "    println(inner)",
      "    try { println(1) } catch (Exception e) { println(e) }",
      "    println(e)",
      "    def q = q",
      "    x = 1",
      "    println(x)",
      "    y += 1",
      "    println(y)",
      "}",
    ].join("\n");
    expect(names(text)).toEqual(["inner", "e", "q"]);
  });

  it("F-324 LA-55: set and tap declare their variable, and a closure parameter default is not read", () => {
    const text = [
      "workflow {",
      "    channel.of(1).set { sv }",
      "    println(sv)",
      "    channel.of(1).map { v = zz1 -> v }",
      "    channel.of(1).set { a + b }",
      "}",
    ].join("\n");
    expect(names(text)).toEqual(["a", "b"]);
  });

  it("F-324 LA-55: a call to a name that is not a function or declaration is reported, a local closure call too", () => {
    const text = [
      "def fn(a) { return a }",
      "workflow {",
      "    fn(1)",
      "    zzcall(1)",
      "    def cl = { x -> x }",
      "    cl(1)",
      "    println(fn)",
      "}",
    ].join("\n");
    expect(names(text)).toEqual(["zzcall", "cl", "fn"]);
  });

  it("F-324 LA-55: process inputs, directives, script, outputs and the task variable", () => {
    const text = [
      "process P {",
      "    cpus zz1",
      "    memory { task.cpus * zz2 }",
      "    input:",
      "    val a",
      "    tuple val(b), path(c)",
      "    output:",
      "    val zz3, emit: zzemit",
      "    val a",
      "    stdout",
      "    script:",
      "    z = 1",
      // biome-ignore lint/suspicious/noTemplateCurlyInString: Nextflow source, not a template
      '    "${a} ${b} ${c} ${z} ${task.cpus} ${zz4} ${args}"',
      "}",
    ].join("\n");
    expect(names(text)).toEqual(["zz1", "zz2", "zz3", "zz4"]);
  });

  it("F-324 LA-55: typed process outputs need a variable for a bare name or a typed name", () => {
    const text = [
      "nextflow.enable.types = true",
      "process P {",
      "    input:",
      "    a: String",
      "    exec:",
      "    r = 1",
      "    def hidden = 2",
      "    output:",
      "    r",
      "    a",
      "    hidden",
      "    o1: Integer",
      "    o2 = file('x')",
      "}",
    ].join("\n");
    expect(names(text)).toEqual(["hidden", "o1"]);
  });

  it("F-324 LA-55: workflow takes, main-block defs in emit, and operators only in legacy workflows", () => {
    const legacy = [
      "workflow W {",
      "    take:",
      "    xin",
      "    main:",
      "    def d = xin",
      "    xin | map { it } | view",
      "    emit:",
      "    out = d",
      "    zz1",
      "}",
    ].join("\n");
    expect(names(legacy)).toEqual(["zz1"]);
    const typed = [
      "nextflow.enable.types = true",
      "workflow W {",
      "    take:",
      "    xin: Channel<String>",
      "    main:",
      "    println(map)",
      "    emit:",
      "    out = xin",
      "}",
    ].join("\n");
    expect(names(typed)).toEqual(["map"]);
  });

  it("F-324 LA-55: declared processes and workflows are defined as values and calls (includes are covered by the fixture)", () => {
    const text = [
      "process P { script: 'x' }",
      "workflow {",
      "    println(P)",
      "    P()",
      "}",
    ].join("\n");
    expect(names(text)).toEqual([]);
  });

  it("F-324 LA-55: nothing is reported when the file has a syntax error, and quoted method names are ignored", () => {
    expect(names("workflow {\n    println(zz1\n}\n")).toEqual([]);
    expect(names("workflow {\n    channel.'zz2'()\n}\n")).toEqual([]);
  });

  it("F-324 LA-55: a bare interpolation is reported from its dollar sign, as nf-lang does", () => {
    const text = 'workflow {\n    println("$zz1 ${zz2}")\n}\n';
    expect(names(text)).toEqual(["$zz1", "zz2"]);
  });
});

describe("F-324 LA-55 undefined names, edge rules", () => {
  it("F-324 LA-55: stdin and stdout are values in the process input and output sections only", () => {
    const text = [
      "process P {",
      "    input:",
      "    tuple val(x), stdin",
      "    output:",
      "    tuple val(x), stdout",
      "    script:",
      // biome-ignore lint/suspicious/noTemplateCurlyInString: Nextflow source, not a template
      '    "${stdin} ${stdout}"',
      "}",
    ].join("\n");
    expect(names(text)).toEqual(["stdin", "stdout"]);
  });

  it("F-324 LA-55: calls inside an output block are not checked, its values are", () => {
    const text = [
      "workflow {",
      "    main:",
      "    println(1)",
      "}",
      "output {",
      "    foo {",
      "        path zzcall()",
      "        index {",
      "            path 'x'",
      "            header zz1",
      "        }",
      "    }",
      "}",
    ].join("\n");
    expect(names(text)).toEqual(["zz1"]);
  });

  it("F-324 LA-55: eval and env in an agent output are left to the agent-output rule, other unknown calls are not", () => {
    const text = [
      "nextflow.enable.types = true",
      "agent A {",
      "    input:",
      "    q: String",
      "    output:",
      "    thing = env('X')",
      "    prompt:",
      '    "x"',
      "}",
      "agent B {",
      "    input:",
      "    q: String",
      "    output:",
      "    thing = zzcall()",
      "    prompt:",
      '    "x"',
      "}",
    ].join("\n");
    expect(names(text)).toEqual(["zzcall"]);
  });

  it("F-324 LA-55: a builder error in one declaration does not stop the others being checked", () => {
    const text = [
      "process P {",
      "    input:",
      "    x: String",
      "    script:",
      '    "x"',
      "}",
      "workflow {",
      "    println(zz1)",
      "}",
    ].join("\n");
    expect(names(text)).toEqual(["zz1"]);
  });

  it("F-324 LA-55: in a function an assignment declares nothing, so the read is reported", () => {
    const text = "def f(a) {\n    x = 1\n    return x + a\n}\n";
    expect(names(text)).toEqual(["x"]);
  });

  it("F-324 LA-55: reading the results of a name nothing declares is reported even in uppercase, a bare uppercase name is not", () => {
    const text = [
      "workflow {",
      "    x = FASTQC.out.zip",
      "    println(UUID.randomUUID())",
      "    println(Math.max(1, 2))",
      "}",
    ].join("\n");
    expect(names(text)).toEqual(["FASTQC"]);
  });

  it("F-324 LA-55: the advice says to include or define a call or an uppercase name, and to declare a lowercase variable", () => {
    const text =
      "workflow {\n    zzcall(1)\n    x = FASTQC.out\n    println(zzvar)\n}\n";
    expect(
      run(undefinedName, text).map((f) => f.message.split(" -- ")[1]),
    ).toEqual([
      "check the spelling, or include or define it",
      "check the spelling, or include or define it",
      "check the spelling, or declare it with `def`",
    ]);
  });
});
