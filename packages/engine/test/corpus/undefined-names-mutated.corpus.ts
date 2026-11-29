// F-324 step 2 (LA-55, ADR 0005, ADR 0083): a differential run on mutated copies of the pinned pipelines. A seeded
// generator renames identifiers in each pin's .nf files, `nextflow lint` (the pinned dist) and our `undefined-name` rule
// both report the names that no longer resolve, and the two sets are compared by file, line and name. We must report
// nothing lint does not, and most of what lint reports; the rest is the constructs ADR 0083 leaves alone (uppercase
// names, unknown classes, declarations kept as unparsed text). Counts go to .cache/reports/undefined-names-mutated.md.
// Run by `pnpm test:corpus` after `pnpm corpus:fetch`; it needs the pinned Nextflow dist (see AGENTS.md, `pnpm nextflow`).
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { diagnoseFiles } from "../diagnostics/open";
import { readTree } from "../model/read-tree";

const ROOT = join(import.meta.dirname, "../../../..");
const CORPUS = join(ROOT, ".cache/corpus");
const WORK = join(ROOT, ".cache/undefined-names-mutated");
const REPORTS = join(ROOT, ".cache/reports");
const SEED = 20261129;
/** Mutations per file. */
const PER_FILE = 3;

const PINS = [
  ...readFileSync(join(ROOT, "tools/corpus/corpus.yaml"), "utf8").matchAll(
    /^\s*- id: (\S+)/gm,
  ),
].map((m) => m[1] as string);

const launcher = (): string => {
  if (process.env.NXF_LAUNCHER) return process.env.NXF_LAUNCHER;
  const { nextflow } = JSON.parse(
    readFileSync(join(ROOT, "packages/lang-2610/upstream.json"), "utf8"),
  ) as { nextflow: { version: string } };
  return join(
    ROOT,
    ".cache/nextflow",
    nextflow.version,
    `nextflow-${nextflow.version}-dist`,
  );
};

/** mulberry32: a small seeded generator, so the mutations are the same on every run. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SKIP = new Set(
  "def if else try catch return new in as instanceof true false null workflow process include from take main emit input output script shell exec stub when topic publish agent params throw assert record enum for while switch case import stage prompt onComplete onError class this super void it nextflow enable types".split(
    " ",
  ),
);

/** Appends `Zq` to up to `PER_FILE` lowercase identifiers on code lines of every .nf file under `dir`. */
function mutate(dir: string, rnd: () => number): number {
  let count = 0;
  const visit = (path: string) => {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const full = join(path, entry.name);
      if (entry.isDirectory()) visit(full);
      else if (entry.name.endsWith(".nf")) {
        const lines = readFileSync(full, "utf8").split("\n");
        const code = lines
          .map((l, i) => [l, i] as const)
          .filter(
            ([l]) => /[a-z_]\w+/.test(l) && !/^\s*(\/\/|\*|\/\*|#)/.test(l),
          );
        for (let k = 0; k < Math.min(PER_FILE, code.length); k++) {
          const [line, index] = code[Math.floor(rnd() * code.length)] ?? [
            "",
            0,
          ];
          const tokens = [
            ...line.matchAll(/(?<![\w.'"$@:])[a-z_]\w{2,}\b(?!\s*[:'"])/g),
          ].filter((m) => !SKIP.has(m[0]));
          const token = tokens[Math.floor(rnd() * tokens.length)];
          if (!token) continue;
          lines[index] =
            line.slice(0, token.index + token[0].length) +
            "Zq" +
            line.slice(token.index + token[0].length);
          count++;
        }
        writeFileSync(full, lines.join("\n"));
      }
    }
  };
  visit(dir);
  return count;
}

const NOT_DEFINED = /^`([^`]+)` is not defined$/;
interface Result {
  id: string;
  mutations: number;
  theirs: number;
  matched: number;
  extra: string[];
  missing: string[];
}
const results: Result[] = [];

beforeAll(async () => {
  const nextflow = launcher();
  if (!existsSync(nextflow))
    throw new Error(
      `no pinned Nextflow at ${nextflow} (run pnpm nextflow once)`,
    );
  rmSync(WORK, { recursive: true, force: true });
  for (const id of PINS) {
    const dir = join(WORK, id);
    if (!existsSync(join(CORPUS, id)))
      throw new Error(`pin ${id} is not fetched (run pnpm corpus:fetch)`);
    cpSync(join(CORPUS, id), dir, {
      recursive: true,
      filter: (src) =>
        !src.includes("/.git") &&
        (!/\.[a-z0-9]+$/i.test(src) || /\.(nf|config)$/.test(src)),
    });
    const mutations = mutate(dir, random(SEED + PINS.indexOf(id)));
    const run = spawnSync(nextflow, ["lint", "-o", "json", "."], {
      cwd: dir,
      encoding: "utf8",
      maxBuffer: 256 * 1024 * 1024,
      env: { ...process.env, NXF_OFFLINE: "true", NXF_SYNTAX_PARSER: "v2" },
    });
    const text = run.stdout;
    const json = JSON.parse(text.slice(text.indexOf("{"))) as {
      errors: { filename: string; startLine: number; message: string }[];
    };
    const key = (path: string, line: number, name: string) =>
      `${path}:${line} ${name}`;
    const theirs = new Set(
      json.errors.flatMap((e) => {
        const name = NOT_DEFINED.exec(e.message)?.[1];
        return name ? [key(e.filename, e.startLine, name)] : [];
      }),
    );
    const { diagnoser } = await diagnoseFiles(readTree(dir));
    const ours = new Set(
      diagnoser
        .all()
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
        ),
    );
    results.push({
      id,
      mutations,
      theirs: theirs.size,
      matched: [...theirs].filter((k) => ours.has(k)).length,
      extra: [...ours].filter((k) => !theirs.has(k)),
      missing: [...theirs].filter((k) => !ours.has(k)),
    });
  }
}, 900_000);

describe("F-324 mutated corpus undefined names", () => {
  it("F-324 step 2 LA-55 ADR-0005: on mutated copies of every pin we report no 'is not defined' error that nextflow lint does not", () => {
    for (const r of results) expect(r.extra, `${r.id}: extra`).toEqual([]);
  });

  it("F-324 step 2 LA-55: and we report most of those lint does, so the comparison is not empty", () => {
    const theirs = results.reduce((n, r) => n + r.theirs, 0);
    const matched = results.reduce((n, r) => n + r.matched, 0);
    expect(theirs).toBeGreaterThan(100);
    expect(matched / theirs).toBeGreaterThan(0.8);
    mkdirSync(REPORTS, { recursive: true });
    writeFileSync(
      join(REPORTS, "undefined-names-mutated.md"),
      [
        "# Undefined names on mutated pins (F-324)",
        "",
        "| pin | mutations | nf-lang errors | matched | extra | missed |",
        "|---|---|---|---|---|---|",
        ...results.map(
          (r) =>
            `| ${r.id} | ${r.mutations} | ${r.theirs} | ${r.matched} | ${r.extra.length} | ${r.missing.length} |`,
        ),
        "",
        "Missed (the constructs ADR 0083 leaves alone):",
        "",
        ...results.flatMap((r) => r.missing.map((m) => `- ${r.id}: ${m}`)),
        "",
      ].join("\n"),
    );
  });
});
