import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { withDocsPublishing } from "../packages/lang-core/src/docs-publishing.ts";
import type { DocsPublishing } from "../packages/lang-core/src/templates.ts";
import {
  buildSteps,
  runDocsWorkflow,
  templateProject,
  writeTestRepo,
} from "../scripts/docs-workflow.ts";

const fresh = () => mkdtempSync(join(tmpdir(), "docs-workflow-"));
const json = JSON.parse(
  readFileSync(
    new URL("../packages/lang-2610/templates.json", import.meta.url),
    "utf8",
  ),
) as {
  blank: { files: { path: string; text: string }[] };
  templates: { id: string; files: { path: string; text: string }[] }[];
  docsPublishing: DocsPublishing;
};

type Spawn = NonNullable<Parameters<typeof runDocsWorkflow>[0]["spawn"]>;
const ok = { status: 0, stdout: "openjdk version 17.0.9\n", stderr: "" };

/** A repo holding a docs.yml of the given steps, and a spawn that records the bash scripts. */
function fake(yaml: string, results: Record<string, unknown> = {}) {
  const dir = fresh();
  writeTestRepo(dir, [{ path: ".github/workflows/docs.yml", text: yaml }]);
  const scripts: { script: string; cwd: unknown; env: NodeJS.ProcessEnv }[] =
    [];
  const spawn = vi.fn((cmd: string, args: readonly string[], opts: never) => {
    const o = opts as { cwd?: string; env: NodeJS.ProcessEnv };
    if (cmd === "bash") {
      const script = args.at(-1) as string;
      scripts.push({ script, cwd: o.cwd, env: o.env });
      return (results[script] ?? ok) as never;
    }
    return ok as never;
  }) as unknown as Spawn;
  return { dir, scripts, spawn };
}

const wf = (steps: string) =>
  `name: x\njobs:\n  build:\n    runs-on: ubuntu-latest\n    steps:\n${steps}`;

describe("F-606 docs workflow harness", () => {
  it("F-606 step 2: templateProject equals withDocsPublishing(template)", () => {
    const hello = json.templates.find((t) => t.id === "hello-world");
    expect(templateProject("26.10", "hello-world")).toEqual(
      withDocsPublishing(hello?.files ?? [], json.docsPublishing),
    );
    expect(templateProject("26.10", "blank")).toEqual(
      withDocsPublishing(json.blank.files, json.docsPublishing),
    );
    expect(() => templateProject("26.10", "nope")).toThrow(/nope/);
  });

  it("F-606 step 2: writeTestRepo makes a git repo with one commit", async () => {
    const dir = fresh();
    writeTestRepo(dir, templateProject("26.10", "hello-world"));
    expect(existsSync(join(dir, ".github/workflows/docs.yml"))).toBe(true);
    const { spawnSync } = await import("node:child_process");
    const log = spawnSync("git", ["log", "--oneline"], {
      cwd: dir,
      encoding: "utf8",
    });
    expect(log.stdout.trim().split("\n")).toHaveLength(1);
    const status = spawnSync("git", ["status", "--porcelain"], {
      cwd: dir,
      encoding: "utf8",
    });
    expect(status.stdout).toBe("");
  });

  it("F-606 step 2: buildSteps reads jobs.build.steps of the real docs.yml", () => {
    const docs = templateProject("26.10", "blank").find(
      (f) => f.path === ".github/workflows/docs.yml",
    );
    const steps = buildSteps(docs?.text ?? "");
    expect(steps.at(-1)?.uses).toMatch(/^actions\/upload-pages-artifact@/);
    expect(steps.filter((s) => s.run !== undefined)).toHaveLength(2);
  });

  it("F-606 step 2: runs run steps in order with GITHUB_WORKSPACE and RUNNER_TEMP (stub spawn)", () => {
    const { dir, scripts, spawn } = fake(
      wf(
        "      - run: echo one\n      - uses: actions/checkout@abc # v1\n      - run: echo two\n",
      ),
    );
    const result = runDocsWorkflow({ dir, spawn });
    expect(result).toMatchObject({ status: 0, site: null });
    expect(scripts.map((s) => s.script)).toEqual(["echo one", "echo two"]);
    expect(scripts[0]?.cwd).toBe(dir);
    expect(scripts[0]?.env.GITHUB_WORKSPACE).toBe(dir);
    expect(scripts[0]?.env.RUNNER_TEMP).toBeTruthy();
  });

  it("F-606 step 2: a failing run step fails", () => {
    const { dir, spawn } = fake(
      wf("      - run: false\n      - run: echo no\n"),
      {
        false: { status: 3, stdout: "", stderr: "boom" },
      },
    );
    const result = runDocsWorkflow({ dir, spawn });
    expect(result.status).toBe(1);
    expect(result.message).toContain("boom");
  });

  it("F-606 step 2: refuses an unknown uses:", () => {
    const { dir, spawn } = fake(wf("      - uses: evil/action@abc # v1\n"));
    const result = runDocsWorkflow({ dir, spawn });
    expect(result.status).toBe(1);
    expect(result.message).toContain("evil/action");
  });

  it("F-606 step 2: refuses when Java 17 or uvx is missing", () => {
    const old = fake(wf("      - uses: actions/setup-java@abc # v1\n"));
    const spawn = vi.fn(() => ({
      status: 0,
      stdout: "",
      stderr: 'openjdk version "11.0.1"',
    })) as unknown as Spawn;
    expect(runDocsWorkflow({ dir: old.dir, spawn }).message).toContain("Java");
    const noUv = fake(wf("      - uses: astral-sh/setup-uv@abc # v1\n"));
    const missing = vi.fn(() => ({
      status: 127,
      stdout: "",
      stderr: "",
    })) as unknown as Spawn;
    expect(
      runDocsWorkflow({ dir: noUv.dir, spawn: missing }).message,
    ).toContain("uvx");
  });

  it("F-606 step 2: stops at upload-pages-artifact and returns its path", () => {
    const { dir, scripts, spawn } = fake(
      wf(
        "      - run: echo one\n      - uses: actions/upload-pages-artifact@abc # v1\n        with:\n          path: _site\n      - run: echo after\n",
      ),
    );
    const result = runDocsWorkflow({ dir, spawn });
    expect(result).toMatchObject({ status: 0, site: join(dir, "_site") });
    expect(scripts.map((s) => s.script)).toEqual(["echo one"]);
  });
});
