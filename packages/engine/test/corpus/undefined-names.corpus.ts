// F-324 step 2 (LA-55, ADR 0005, ADR 0083): `undefined-name` against every "is not defined" error `nextflow lint`
// recorded for the pinned pipelines and the malformed fixtures: reported by us at the same file and line, with the same
// name, and nothing reported that lint did not. The one allowed gap: lint keeps analysing a declaration with a builder
// error, which our parser keeps as unparsed text, so an error inside an `Unparsed` item is not ours to report.
// Counts go to .cache/reports/undefined-names-corpus.md. Run by `pnpm test:corpus` after `pnpm corpus:fetch` and
// `pnpm corpus:lint`.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Diagnostic, Range } from "@nf-builder/lang-core";
import { beforeAll, describe, expect, it } from "vitest";
import { diagnoseFiles } from "../diagnostics/open";
import { readTree } from "../model/read-tree";

const ROOT = join(import.meta.dirname, "../../../..");
const CORPUS = join(ROOT, ".cache/corpus");
const LINT = join(ROOT, ".cache/corpus-lint");
const REPORTS = join(ROOT, ".cache/reports");

const PINS = [
  ...readFileSync(join(ROOT, "tools/corpus/corpus.yaml"), "utf8").matchAll(
    /^\s*- id: (\S+)/gm,
  ),
].map((m) => m[1] as string);
const SOURCES = [
  ...PINS.map((id) => ({ id, dir: join(CORPUS, id) })),
  { id: "fixtures", dir: join(ROOT, "tools/corpus/fixtures") },
];

interface Entry {
  filename: string;
  startLine: number;
  message: string;
}
const NOT_DEFINED = /^`([^`]+)` is not defined$/;

interface Result {
  id: string;
  theirs: string[];
  ours: string[];
  matched: string[];
  missing: string[];
  extra: string[];
  unparsedGaps: string[];
}
const results: Result[] = [];

const within = (range: Range, line: number): boolean =>
  line >= range.line && line <= range.endLine;

beforeAll(async () => {
  for (const { id, dir } of SOURCES) {
    const lintFile = join(LINT, `${id}.json`);
    if (!existsSync(dir) || !existsSync(lintFile))
      throw new Error(
        `${id} is not fetched or linted (run pnpm corpus:fetch && pnpm corpus:lint)`,
      );
    const recorded = JSON.parse(readFileSync(lintFile, "utf8")) as {
      errors: Entry[];
    };
    const { model, diagnoser } = await diagnoseFiles(readTree(dir));
    const all: Diagnostic[] = [...diagnoser.all()];
    const key = (path: string, line: number, name: string) =>
      `${path}:${line} ${name}`;
    // agent outputs report `eval` and `env` themselves (agent-output), as one error each
    const ours = all
      .filter(
        (d) =>
          d.code === "undefined-name" ||
          (d.code === "agent-output" && /is not defined/.test(d.message)),
      )
      .map((d) =>
        key(
          d.path,
          d.range.line,
          NOT_DEFINED.exec(d.message.split(" -- ")[0] as string)?.[1] ?? "?",
        ),
      );
    const theirsEntries = recorded.errors.filter((e) =>
      NOT_DEFINED.test(e.message),
    );
    const theirs = theirsEntries.map((e) =>
      key(e.filename, e.startLine, NOT_DEFINED.exec(e.message)?.[1] ?? "?"),
    );
    const oursSet = new Set(ours);
    const theirsSet = new Set(theirs);
    const inUnparsed = (e: Entry): boolean => {
      const ast = model.file(e.filename)?.source.ast;
      return (
        ast?.kind === "Script" &&
        ast.body.some(
          (i) => i.kind === "Unparsed" && within(i.range, e.startLine),
        )
      );
    };
    const missing = theirsEntries
      .filter(
        (e) =>
          !oursSet.has(
            key(
              e.filename,
              e.startLine,
              NOT_DEFINED.exec(e.message)?.[1] ?? "?",
            ),
          ),
      )
      .filter((e) => !inUnparsed(e));
    results.push({
      id,
      theirs,
      ours,
      matched: theirs.filter((k) => oursSet.has(k)),
      missing: missing.map((e) => `${e.filename}:${e.startLine} ${e.message}`),
      extra: ours.filter((k) => !theirsSet.has(k)),
      unparsedGaps: theirsEntries
        .filter((e) => inUnparsed(e))
        .map((e) => `${e.filename}:${e.startLine} ${e.message}`),
    });
  }
}, 600_000);

describe("F-324 corpus undefined names", () => {
  it("F-324 step 2 LA-55 ADR-0005: every nf-lang 'is not defined' error is reported by us at the same file and line, except inside unparsed items", () => {
    expect(results.length).toBe(SOURCES.length);
    for (const r of results) expect(r.missing, `${r.id}: missing`).toEqual([]);
  });

  it("F-324 step 2 LA-55 ADR-0005: we report no 'is not defined' error that nextflow lint does not", () => {
    for (const r of results) expect(r.extra, `${r.id}: extra`).toEqual([]);
  });

  it("F-324 step 2: the fixtures hold the errors lint reports and we cannot, and the counts are reported", () => {
    const fixtures = results.find((r) => r.id === "fixtures");
    expect(fixtures?.theirs.length).toBeGreaterThan(0);
    // the three errors inside declarations our parser keeps as text (builder errors)
    expect(fixtures?.unparsedGaps.length).toBe(3);
    // the errors outside unparsed items (undefined-names.nf) are matched, so the comparison fails if the rule is off
    expect(fixtures?.matched.length).toBeGreaterThanOrEqual(4);
    const lines = [
      "# Undefined names (F-324)",
      "",
      "| source | nf-lang errors | matched | ours | in unparsed items |",
      "|---|---|---|---|---|",
      ...results.map(
        (r) =>
          `| ${r.id} | ${r.theirs.length} | ${r.matched.length} | ${r.ours.length} | ${r.unparsedGaps.length} |`,
      ),
      "",
    ];
    mkdirSync(REPORTS, { recursive: true });
    writeFileSync(join(REPORTS, "undefined-names-corpus.md"), lines.join("\n"));
  });
});
