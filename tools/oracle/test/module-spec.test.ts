import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { OracleCase } from "../src/cases.ts";
import { evaluateModuleSpec } from "../src/module-spec.ts";
import type { Exec, ExecResult } from "../src/nextflow.ts";
import { runCase } from "../src/run.ts";

const res = (over: Partial<ExecResult> = {}): ExecResult => ({
  status: 0,
  signal: null,
  stdout: "",
  stderr: "",
  durationMs: 1,
  ...over,
});

const SPEC = {
  module: "mod",
  namespace: "local",
  expected: "",
  known: [] as string[],
};
const EXPECTED = `name: local/x
description: kept as is
input:
  - name: a
    type: file
    description: A
output:
  - name: b
    type: file
    description: B
`;

describe("F-604 oracle module spec check", () => {
  it("F-604 FI-21: the section comparison passes on equal sections, fails on a difference, honours known", () => {
    // Header, name and description are not compared; only input, output and topics are.
    const same = `# header\n$schema: x\nname: local/other\ninput:\n- name: a\n  type: file\n  description: A\noutput:\n- name: b\n  type: file\n  description: B\n`;
    expect(
      evaluateModuleSpec(SPEC, EXPECTED, res({ stdout: same })).matched,
    ).toBe(true);

    const differs = same.replace("description: B", "description: other");
    const bad = evaluateModuleSpec(SPEC, EXPECTED, res({ stdout: differs }));
    expect(bad.matched).toBe(false);
    expect(bad.problems.join("\n")).toContain("output");

    const extraTopics = `${same}topics:\n- type: string\n  description: t\n`;
    expect(
      evaluateModuleSpec(
        SPEC,
        EXPECTED,
        res({ stdout: extraTopics }),
      ).problems.join("\n"),
    ).toContain("topics");

    // A known section must differ, and then it is not a problem.
    const known = { ...SPEC, known: ["output"] };
    expect(
      evaluateModuleSpec(known, EXPECTED, res({ stdout: differs })).matched,
    ).toBe(true);
    const unneeded = evaluateModuleSpec(known, EXPECTED, res({ stdout: same }));
    expect(unneeded.matched).toBe(false);
    expect(unneeded.problems.join("\n")).toContain("known");

    // A failed command and output that is not YAML are problems.
    expect(
      evaluateModuleSpec(SPEC, EXPECTED, res({ status: 1, stdout: same }))
        .matched,
    ).toBe(false);
    expect(
      evaluateModuleSpec(SPEC, EXPECTED, res({ stdout: "a: [" })).matched,
    ).toBe(false);
  });

  it("F-604: runCase runs nextflow module spec -dry-run -namespace <ns> <module> in the copy and writes module-spec.log", () => {
    const root = mkdtempSync(join(tmpdir(), "oracle-ms-"));
    const dir = join(root, "c");
    mkdirSync(join(dir, "mod"), { recursive: true });
    writeFileSync(join(dir, "expected.yml"), EXPECTED);
    const c: OracleCase = {
      id: "c",
      dir,
      about: "a",
      spec: ["F-604"],
      sources: ["u"],
      moduleSpec: {
        module: "mod",
        namespace: "local",
        expected: join(dir, "expected.yml"),
        known: [],
      },
    };
    const calls: (readonly string[])[] = [];
    const exec: Exec = (args) => {
      calls.push(args);
      return res({ stdout: EXPECTED });
    };
    const runsDir = join(root, "runs");
    const results = runCase(c, { exec, runsDir });
    expect(calls).toEqual([
      ["module", "spec", "-dry-run", "-namespace", "local", "mod"],
    ]);
    expect(results).toHaveLength(1);
    expect(results[0]?.kind).toBe("module-spec");
    expect(results[0]?.matched).toBe(true);
    expect(
      readFileSync(join(runsDir, "c", "module-spec.log"), "utf8"),
    ).toContain("nextflow module spec -dry-run");
  });
});
