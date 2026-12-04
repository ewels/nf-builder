import { join } from "node:path";
import type { LegacyProcess, ScriptSourceFile } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import {
  migrationBlock,
  migrationInputs,
  typedProcessText,
} from "../../src/form/migrate";
import { legacyProcessForm } from "../../src/form/read-legacy";
import { stateFor } from "../edit/helpers";
import { readTree } from "../model/read-tree";

const cases = new URL("../../../../tools/oracle/cases/", import.meta.url)
  .pathname;
const tree = (name: string) =>
  Object.fromEntries(readTree(join(cases, name)).map((f) => [f.path, f.text]));

const MODULE = "modules/local/legacy_count/main.nf";

/** A one-process script, `lines` inside the process, in a project with `extra` files. */
const probe = async (
  body: string,
  extra: Record<string, string> = {},
  name = "P",
) => {
  const state = await stateFor({
    "main.nf": `process ${name} {\n${body}\n}\n`,
    ...extra,
  });
  const file = state.model.file("main.nf");
  const process = file?.declarations.get(name)?.declaration as LegacyProcess;
  return {
    state,
    process,
    block: () =>
      migrationBlock(state.model, "main.nf", process, state.catalogue),
  };
};

const SCRIPT = `
    script:
    "echo"`;
const withSections = (input: string, output: string) =>
  `    input:\n    ${input}\n\n    output:\n    ${output}\n${SCRIPT}`;

describe("F-322 migration rule", () => {
  it('F-322 step 1 UX-45: LEGACY_COUNT of f306-start is available; its inputs are meta (val, "") and reads (path, Path)', async () => {
    const state = await stateFor(tree("f306-start"));
    const file = state.model.file(MODULE);
    const process = file?.declarations.get("LEGACY_COUNT")
      ?.declaration as LegacyProcess;
    expect(
      migrationBlock(state.model, MODULE, process, state.catalogue),
    ).toBeNull();
    const form = legacyProcessForm(
      file?.source as ScriptSourceFile,
      process,
      state.catalogue,
    );
    expect(migrationInputs(form)).toEqual([
      { name: "meta", qualifier: "val", type: "" },
      { name: "reads", qualifier: "path", type: "Path" },
    ]);
  });

  const blocked: [string, string, string][] = [
    ["each input", withSections("each x", "val 1"), "input-qualifier"],
    ["env input", withSections("env 'FOO'", "val 1"), "input-qualifier"],
    ["stdin input", withSections("stdin", "val 1"), "input-qualifier"],
    [
      "unnamed path input",
      withSections("path 'a.txt'", "val 1"),
      "input-unnamed",
    ],
    ["deprecated file input", withSections("file x", "val 1"), "code-row"],
    ["stdout output", withSections("val x", "stdout"), "output-qualifier"],
    ["env output", withSections("val x", "env 'X'"), "output-qualifier"],
    ["eval output", withSections("val x", "eval('cmd')"), "output-qualifier"],
    [
      "topic option",
      withSections("val x", "path 'a', topic: t"),
      "output-options",
    ],
    [
      "optional option",
      withSections("val x", "path 'a', emit: a, optional: true"),
      "output-options",
    ],
    [
      "two outputs, one unnamed",
      withSections("val x", "path 'a', emit: a\n    path 'b'"),
      "output-unnamed",
    ],
    [
      "input option",
      withSections("path(x, stageAs: 'y')", "val 1"),
      "input-options",
    ],
    [
      "a when: section",
      `    input:\n    val x\n\n    when:\n    x\n${SCRIPT}`,
      "when",
    ],
    ["a code row", withSections("val x", "path { x }"), "code-row"],
    [
      "a shell: section",
      `    input:\n    val x\n\n    shell:\n    'echo'`,
      "code-row",
    ],
    [
      "a comment inside a tuple line",
      withSections("tuple val(a), /* c */ path(b)", "val 1"),
      "code-row",
    ],
    [
      "an item-level output option",
      withSections("val x", "path('a', arity: '1')"),
      "output-options",
    ],
    [
      "env inside an output tuple",
      withSections("val x", "tuple val(x), env(y)"),
      "output-qualifier",
    ],
    ["a deprecated file output", withSections("val x", "file 'a'"), "code-row"],
    [
      "a glob path output",
      withSections("val x", "path '*.txt'"),
      "output-glob",
    ],
    [
      "a glob path output with a brace",
      withSections("val x", "path 'a.{txt,log}'"),
      "output-glob",
    ],
  ];
  for (const [label, body, reason] of blocked)
    it(`F-322 step 1 UX-45: one process per reason shows no action: ${label} is ${reason}`, async () => {
      expect((await probe(body)).block()?.reason).toBe(reason);
    });

  it("F-322 step 1: an interpolated path output is not a glob, and a sole unnamed path output is available", async () => {
    expect(
      (await probe(withSections("val x", 'path "${x}.txt"'))).block(),
    ).toBeNull();
    expect(
      (await probe(withSections("val x", "path 'a.txt'"))).block(),
    ).toBeNull();
  });

  it("F-322 LA-13: a file with a second legacy process is blocked (file-mixed)", async () => {
    const state = await stateFor({
      "main.nf": `process A {\n${withSections("val x", "val 1")}\n}\n\nprocess B {\n${withSections("val x", "val 1")}\n}\n`,
    });
    const process = state.model.file("main.nf")?.declarations.get("A")
      ?.declaration as LegacyProcess;
    expect(
      migrationBlock(state.model, "main.nf", process, state.catalogue)?.reason,
    ).toBe("file-mixed");
  });

  it("F-322 LA-13: a legacy workflow in the same file blocks (file-mixed)", async () => {
    const state = await stateFor({
      "main.nf": `process P {\n${withSections("val x", "val 1")}\n}\n\nworkflow {\n    P(channel.of(1))\n}\n`,
    });
    const process = state.model.file("main.nf")?.declarations.get("P")
      ?.declaration as LegacyProcess;
    expect(
      migrationBlock(state.model, "main.nf", process, state.catalogue)?.reason,
    ).toBe("file-mixed");
  });

  const modulePath = "modules/p/main.nf";
  const caller = (body: string) =>
    `include { P } from './${modulePath}'\n\nworkflow {\n${body}\n}\n`;
  const proc = `process P {\n${withSections("val x", "path 'a', emit: a\n    path 'b', emit: b")}\n}\n`;
  const blockText = async (text: string) => {
    const state = await stateFor({ [modulePath]: proc, "main.nf": text });
    const process = state.model.file(modulePath)?.declarations.get("P")
      ?.declaration as LegacyProcess;
    return migrationBlock(state.model, modulePath, process, state.catalogue);
  };
  const blockOf = (body: string) => blockText(caller(body));

  it("F-322 LA-14: a process called by a legacy workflow is available; a pipe-fed call is blocked", async () => {
    expect(
      await blockOf("    P(channel.of(1))\n    P.out.a.view()"),
    ).toBeNull();
    expect(
      await blockOf("    r = P(channel.of(1))\n    r.a.view()\n    r.b.view()"),
    ).toBeNull();
    expect((await blockOf("    channel.of(1) | P"))?.reason).toBe("piped-call");
  });

  const wholeReads: [string, string][] = [
    ["a .out[0] read", "    P(channel.of(1))\n    P.out[0].view()"],
    ["a whole .out", "    P(channel.of(1))\n    P.out.view()"],
    ["a whole .out passed on", "    P(channel.of(1))\n    Q(P.out)"],
    ["a destructured result", "    (u, v) = P(channel.of(1))\n    v.view()"],
    ["a whole call result", "    P(channel.of(1)).view()"],
    [
      "a holder used whole",
      "    r = P(channel.of(1))\n    r.a.view()\n    r.view()",
    ],
  ];
  for (const [label, body] of wholeReads)
    it(`F-322 LA-14: with several outputs ${label} blocks (whole-read)`, async () => {
      expect((await blockOf(body))?.reason).toBe("whole-read");
    });

  it("F-322 LA-14: with several outputs a workflow emit of .out blocks (whole-read)", async () => {
    expect(
      (
        await blockText(
          `include { P } from './${modulePath}'\n\nworkflow W {\n    main:\n    P(channel.of(1))\n\n    emit:\n    x = P.out\n}\n`,
        )
      )?.reason,
    ).toBe("whole-read");
  });

  it("F-322 step 2 UX-45: the typed text keeps the doc comment, directives, script and stub and writes the record", async () => {
    const state = await stateFor(tree("f306-start"));
    const file = state.model.file(MODULE);
    const process = file?.declarations.get("LEGACY_COUNT")
      ?.declaration as LegacyProcess;
    const source = file?.source as ScriptSourceFile;
    const form = legacyProcessForm(source, process, state.catalogue);
    const text = typedProcessText(
      source,
      process,
      form,
      new Map([
        ["meta", "Map"],
        ["reads", "Path"],
      ]),
    );
    expect(text).toContain("    tuple(meta: Map, reads: Path)");
    expect(text).toContain(
      "    record(\n        txt: tuple(meta, file(\"${meta.id}.count.txt\")),\n        versions: file('versions.txt')\n    )",
    );
    expect(text).toContain('    tag "${meta.id}"');
    expect(text).toContain("wc -l < ${reads} > ${meta.id}.count.txt");
    expect(text).toContain("touch versions.txt");
  });
});
