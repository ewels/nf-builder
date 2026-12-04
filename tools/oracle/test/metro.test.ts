import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { main } from "../src/cli.ts";
import {
  type MetroRun,
  type MetroSpawn,
  readMetroFixtures,
  renderMetro,
  runMetroFixtures,
  validateMetro,
} from "../src/metro.ts";
import { METRO_FIXTURES_FILE } from "../src/paths.ts";

const tmp = (): string => mkdtempSync(join(tmpdir(), "oracle-metro-test-"));

/** A fixtures directory: ok.mmd (with a render), blank.mmd (nf-metro refuses it). */
function fixtures(svg = "<svg>ok</svg>\n"): string {
  const dir = tmp();
  writeFileSync(join(dir, "ok.mmd"), "graph LR\n    a[A]\n");
  writeFileSync(join(dir, "blank.mmd"), "graph LR\n");
  writeFileSync(join(dir, "ok.svg"), svg);
  const file = join(dir, "fixtures.json");
  writeFileSync(
    file,
    JSON.stringify({
      fixtures: [
        { id: "ok", mmd: "ok.mmd", svg: "ok.svg", validate: { expect: "ok" } },
        {
          id: "blank",
          mmd: "blank.mmd",
          validate: {
            expect: "error",
            message: "the map defines no stations",
          },
        },
      ],
    }),
  );
  return file;
}

/** A stand-in for nf-metro: validate fails on blank.mmd, render writes `rendered`. */
const stub =
  (calls: string[][] = [], rendered = "<svg>ok</svg>\n"): MetroSpawn =>
  (command): MetroRun => {
    calls.push(command);
    if (command[1] === "validate")
      return command.at(-1)?.endsWith("blank.mmd")
        ? {
            status: 1,
            stdout: "",
            stderr:
              "Validation errors:\n  - the map defines no stations, so there is nothing to draw",
          }
        : { status: 0, stdout: "ok", stderr: "" };
    const out = command[command.indexOf("-o") + 1] as string;
    writeFileSync(out, rendered);
    return { status: 0, stdout: "", stderr: "" };
  };

describe("F-607 pnpm oracle metro check", () => {
  it("F-607 step 4: the committed fixtures.json is valid and lists blank as the expected error", () => {
    const manifest = readMetroFixtures(METRO_FIXTURES_FILE);
    const blank = manifest.fixtures.find((f) => f.id === "blank");
    expect(blank?.validate).toEqual({
      expect: "error",
      message: "the map defines no stations",
    });
    expect(
      manifest.fixtures.filter((f) => f.svg !== null).length,
    ).toBeGreaterThan(0);
  });

  it("F-607 step 4: validates every fixture (stub spawn); expect: error matches the message", () => {
    const calls: string[][] = [];
    const rows = runMetroFixtures(readMetroFixtures(fixtures()), {
      nfMetro: "nf-metro",
      runsDir: join(tmp(), "runs"),
      spawn: stub(calls),
    });
    expect(rows.map((r) => `${r.caseId} ${r.kind} ${r.matched}`)).toEqual([
      "metro-ok metro true",
      "metro-ok metro-render true",
      "metro-blank metro true",
    ]);
    expect(calls[0]?.slice(0, 4)).toEqual([
      "nf-metro",
      "validate",
      "--with-layout",
      "--strict",
    ]);
    // a different message is a mismatch
    const dir = fixtures();
    const wrong = readMetroFixtures(dir);
    wrong.fixtures[1] = {
      ...(wrong.fixtures[1] as (typeof wrong.fixtures)[number]),
      validate: { expect: "error", message: "something else" },
    };
    const bad = runMetroFixtures(wrong, {
      nfMetro: "nf-metro",
      runsDir: join(tmp(), "runs"),
      spawn: stub(),
    });
    expect(bad.find((r) => r.caseId === "metro-blank")?.matched).toBe(false);
  });

  it("F-607 step 4: a render that differs from the golden is a mismatch; --write-metro writes the svg", () => {
    const file = fixtures("<svg>old</svg>\n");
    const manifest = readMetroFixtures(file);
    const opts = {
      nfMetro: "nf-metro",
      runsDir: join(tmp(), "runs"),
      spawn: stub(),
    };
    const rows = runMetroFixtures(manifest, opts);
    expect(rows.find((r) => r.kind === "metro-render")?.matched).toBe(false);
    runMetroFixtures(manifest, { ...opts, write: true });
    expect(readFileSync(join(file, "..", "ok.svg"), "utf8")).toBe(
      "<svg>ok</svg>\n",
    );
    expect(runMetroFixtures(manifest, opts).every((r) => r.matched)).toBe(true);
  });

  it("F-607 step 4: validateMetro and renderMetro report nf-metro's output", () => {
    const dir = tmp();
    const blank = join(dir, "blank.mmd");
    writeFileSync(blank, "graph LR\n");
    expect(validateMetro("nf-metro", blank, stub())).toMatchObject({
      ok: false,
      output: expect.stringContaining("no stations"),
    });
    expect(renderMetro("nf-metro", blank, stub())).toBe("<svg>ok</svg>\n");
    expect(() =>
      renderMetro("nf-metro", blank, () => ({
        status: 1,
        stdout: "",
        stderr: "boom",
      })),
    ).toThrow(/boom/);
  });

  it("F-607 F-010: validate: {strict: false} runs validate without --strict", () => {
    const seen: string[][] = [];
    const spawn: MetroSpawn = (command) => {
      seen.push(command);
      return { status: 0, stdout: "", stderr: "" };
    };
    validateMetro("nf-metro", "x.mmd", spawn);
    validateMetro("nf-metro", "x.mmd", spawn, false);
    expect(seen[0]).toContain("--strict");
    expect(seen[1]).not.toContain("--strict");
    expect(seen[1]).toContain("--with-layout");
  });

  it("F-607 step 4: --case metro-<id> selects one fixture, --shard splits fixtures round-robin, no --nf-metro skips with a note", () => {
    const file = fixtures();
    const rows = (argv: string[], extra: Record<string, unknown> = {}) => {
      const cache = mkdtempSync(join(tmpdir(), "oracle-metro-cli-"));
      const lines: string[] = [];
      mkdirSync(cache, { recursive: true });
      const code = main(argv, {
        pin: { version: "1.2.3", sha256: "a".repeat(64) },
        exec: (args) =>
          args[0] === "-version"
            ? {
                status: 0,
                signal: null,
                stdout: "version 1.2.3 build 1",
                stderr: "",
                durationMs: 1,
              }
            : {
                status: 0,
                signal: null,
                stdout: "",
                stderr: "",
                durationMs: 1,
              },
        env: {},
        oracleCache: cache,
        write: (l) => lines.push(l),
        metro: { fixtures: readMetroFixtures(file), spawn: stub() },
        ...extra,
      });
      return { code, lines };
    };
    const one = rows(["--case", "metro-blank", "--nf-metro", "nf-metro"]);
    expect(one.code).toBe(0);
    expect(one.lines.filter((l) => l.startsWith("ok ")).join("\n")).toContain(
      "metro-blank metro",
    );
    expect(one.lines.join("\n")).not.toContain("metro-ok");
    const first = rows([
      "--case",
      "metro-ok",
      "--case",
      "metro-blank",
      "--shard",
      "1/2",
      "--nf-metro",
      "nf-metro",
    ]);
    const second = rows([
      "--case",
      "metro-ok",
      "--case",
      "metro-blank",
      "--shard",
      "2/2",
      "--nf-metro",
      "nf-metro",
    ]);
    expect(first.lines.join("\n")).toContain("metro-ok metro");
    expect(first.lines.join("\n")).not.toContain("metro-blank metro");
    expect(second.lines.join("\n")).toContain("metro-blank metro");
    const skipped = rows(["--case", "metro-ok"]);
    expect(skipped.lines.join("\n")).toContain("skipping the metro check");
    expect(rows(["--write-metro"]).code).toBe(2);
    const written = rows(["--write-metro", "--nf-metro", "nf-metro"]);
    expect(written.code).toBe(0);
    expect(written.lines.join("\n")).toContain(
      "wrote    metro-ok metro-render",
    );
  });
});
