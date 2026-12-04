// The metro map check (F-607, ADR 0097): every committed `.mmd` fixture goes through `nf-metro validate --with-layout
// --strict` (or must fail with the recorded message), and `nf-metro render` must give the committed `.svg` golden.
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { isRecord, type Outcome } from "./cases.ts";
import type { Evaluation } from "./check.ts";
import { METRO_FIXTURES_FILE } from "./paths.ts";
import type { CheckResult } from "./run.ts";

export type MetroValidate =
  /** `strict: false` runs `validate` without `--strict`: an upstream example whose layout warns (the browser check, F-010). */
  { expect: "ok"; strict?: false } | { expect: "error"; message: string };
export type MetroFixture = {
  id: string;
  /** Paths relative to fixtures.json. */
  mmd: string;
  svg: string | null;
  validate: MetroValidate;
};
export type MetroManifest = { file: string; fixtures: MetroFixture[] };

/** `case` ids of the metro fixtures are `metro-<id>`. */
export const metroCaseId = (f: MetroFixture): string => `metro-${f.id}`;

/** Reads fixtures.json beside the engine's metro tests. Throws one Error listing every problem. */
export function readMetroFixtures(
  file: string = METRO_FIXTURES_FILE,
): MetroManifest {
  const root: unknown = JSON.parse(readFileSync(file, "utf8"));
  const list = isRecord(root) ? root.fixtures : undefined;
  if (!Array.isArray(list))
    throw new Error(`${file}: "fixtures" must be a list`);
  const problems: string[] = [];
  const fixtures: MetroFixture[] = [];
  const seen = new Set<string>();
  for (const entry of list) {
    const raw = isRecord(entry) ? entry : {};
    const id = typeof raw.id === "string" ? raw.id : "";
    const label = `${file}: fixture ${id || "?"}`;
    if (id === "" || seen.has(id)) problems.push(`${label}: needs a unique id`);
    seen.add(id);
    if (
      typeof raw.mmd !== "string" ||
      !existsSync(join(dirname(file), raw.mmd))
    )
      problems.push(`${label}: mmd is missing`);
    const v = isRecord(raw.validate) ? raw.validate : {};
    if (v.expect !== "ok" && v.expect !== "error")
      problems.push(`${label}: validate.expect must be ok or error`);
    else if (v.expect === "error" && typeof v.message !== "string")
      problems.push(
        `${label}: validate.message is required with expect: error`,
      );
    if (raw.svg !== undefined && typeof raw.svg !== "string")
      problems.push(`${label}: svg must be a path`);
    if (typeof raw.svg === "string" && v.expect !== "ok")
      problems.push(`${label}: only a map that validates has an svg`);
    if (problems.length === 0)
      fixtures.push({
        id,
        mmd: raw.mmd as string,
        svg: typeof raw.svg === "string" ? raw.svg : null,
        validate:
          v.expect === "ok"
            ? v.strict === false
              ? { expect: "ok", strict: false }
              : { expect: "ok" }
            : { expect: "error", message: v.message as string },
      });
  }
  if (problems.length > 0) throw new Error(problems.join("\n"));
  return { file, fixtures };
}

export type MetroRun = {
  status: number | null;
  stdout: string;
  stderr: string;
};
/** Runs the nf-metro executable (first item) with the arguments; default: spawn it. */
export type MetroSpawn = (command: string[]) => MetroRun;

export const spawnMetro: MetroSpawn = (command) => {
  const r = spawnSync(command[0] as string, command.slice(1), {
    encoding: "utf8",
    timeout: 120_000,
    maxBuffer: 64 * 1024 * 1024,
  });
  return {
    status: r.status,
    stdout: r.stdout ?? "",
    stderr: `${r.stderr ?? ""}${r.error ? r.error.message : ""}`,
  };
};

export const VALIDATE_ARGS = ["validate", "--with-layout", "--strict"];
const validateArgs = (strict: boolean): string[] =>
  strict ? VALIDATE_ARGS : VALIDATE_ARGS.filter((a) => a !== "--strict");

export function validateMetro(
  nfMetro: string,
  file: string,
  spawn: MetroSpawn = spawnMetro,
  strict = true,
): { ok: boolean; output: string } {
  const r = spawn([nfMetro, ...validateArgs(strict), file]);
  return { ok: r.status === 0, output: `${r.stdout}${r.stderr}`.trim() };
}

/** The SVG `nf-metro render` writes for the file; throws with its output when it fails. */
export function renderMetro(
  nfMetro: string,
  file: string,
  spawn: MetroSpawn = spawnMetro,
): string {
  const dir = mkdtempSync(join(tmpdir(), "oracle-metro-"));
  try {
    const out = join(dir, "map.svg");
    const r = spawn([nfMetro, "render", file, "-o", out]);
    if (r.status !== 0 || !existsSync(out))
      throw new Error(
        `nf-metro render failed (${r.status}): ${`${r.stdout}${r.stderr}`.trim()}`,
      );
    return readFileSync(out, "utf8");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export type MetroOptions = {
  nfMetro: string;
  runsDir: string;
  spawn?: MetroSpawn;
  /** Write the `.svg` goldens instead of comparing them. */
  write?: boolean;
  log?: (line: string) => void;
};

const result = (
  fixture: MetroFixture,
  kind: "metro" | "metro-render",
  command: string[],
  expected: Outcome,
  evaluation: Evaluation,
  logFile: string,
  started: number,
  exitCode: number | null,
): CheckResult => ({
  ...evaluation,
  caseId: metroCaseId(fixture),
  kind,
  command,
  expected,
  exitCode,
  durationMs: Date.now() - started,
  logFile,
});

/** Validates every fixture and compares its render with the golden; with `write`, renders the goldens and checks nothing else. */
export function runMetroFixtures(
  manifest: MetroManifest,
  options: MetroOptions,
): CheckResult[] {
  const { nfMetro, runsDir, spawn = spawnMetro, write = false } = options;
  const log = options.log ?? (() => {});
  mkdirSync(runsDir, { recursive: true });
  const base = dirname(manifest.file);
  const out: CheckResult[] = [];
  for (const fixture of manifest.fixtures) {
    const mmd = join(base, fixture.mmd);
    const logFile = join(runsDir, `${metroCaseId(fixture)}.log`);
    if (write) {
      if (fixture.svg === null) continue;
      log(`${metroCaseId(fixture)}: nf-metro render`);
      const started = Date.now();
      const problems: string[] = [];
      try {
        writeFileSync(
          join(base, fixture.svg),
          renderMetro(nfMetro, mmd, spawn),
        );
      } catch (error) {
        problems.push((error as Error).message);
      }
      out.push(
        result(
          fixture,
          "metro-render",
          ["render", fixture.mmd],
          "ok",
          {
            actual: problems.length === 0 ? "ok" : "error",
            matched: problems.length === 0,
            problems,
            errors: [],
            warnings: [],
          },
          logFile,
          started,
          problems.length === 0 ? 0 : 1,
        ),
      );
      continue;
    }
    log(`${metroCaseId(fixture)}: nf-metro validate`);
    let started = Date.now();
    const { validate } = fixture;
    const strict = !(validate.expect === "ok" && validate.strict === false);
    const checked = validateMetro(nfMetro, mmd, spawn, strict);
    const problems: string[] = [];
    if (validate.expect === "ok" && !checked.ok)
      problems.push(`nf-metro rejected the map: ${checked.output}`);
    if (validate.expect === "error") {
      if (checked.ok) problems.push("nf-metro accepted a map that must fail");
      else if (!checked.output.includes(validate.message))
        problems.push(
          `expected an error containing ${JSON.stringify(validate.message)}, got: ${checked.output}`,
        );
    }
    writeFileSync(
      logFile,
      `$ nf-metro ${[...validateArgs(strict), fixture.mmd].join(" ")}\n${checked.output}\n`,
    );
    out.push(
      result(
        fixture,
        "metro",
        [...validateArgs(strict), fixture.mmd],
        validate.expect,
        {
          actual: checked.ok ? "ok" : "error",
          matched: problems.length === 0,
          problems,
          errors: [],
          warnings: [],
        },
        logFile,
        started,
        checked.ok ? 0 : 1,
      ),
    );
    if (fixture.svg === null) continue;
    log(`${metroCaseId(fixture)}: nf-metro render`);
    started = Date.now();
    const renderProblems: string[] = [];
    try {
      const golden = join(base, fixture.svg);
      const actual = renderMetro(nfMetro, mmd, spawn);
      if (!existsSync(golden))
        renderProblems.push(
          `${fixture.svg} is missing; run pnpm oracle --write-metro`,
        );
      else if (readFileSync(golden, "utf8") !== actual)
        renderProblems.push(
          `${fixture.svg} differs from nf-metro's render; run pnpm oracle --write-metro`,
        );
    } catch (error) {
      renderProblems.push((error as Error).message);
    }
    out.push(
      result(
        fixture,
        "metro-render",
        ["render", fixture.mmd],
        "ok",
        {
          actual: renderProblems.length === 0 ? "ok" : "error",
          matched: renderProblems.length === 0,
          problems: renderProblems,
          errors: [],
          warnings: [],
        },
        logFile,
        started,
        renderProblems.length === 0 ? 0 : 1,
      ),
    );
  }
  return out;
}
