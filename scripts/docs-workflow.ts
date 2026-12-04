// pnpm docs:workflow --template <id> [--version 26.10] [--dir <dir>] (F-606, FI-41): writes a template project with
// docs publishing as createProject does, makes it a git repo, and runs the `build` job's `run:` steps of its docs.yml
// in order, verbatim. The `uses:` steps are provisioned by the caller (CI sets up Java and uv); the run stops at the
// Pages artifact upload and reports the site directory. Hosts: github.com (the language server jar), pypi.org and
// files.pythonhosted.org (uvx nf-docs), as ADR 0017 and 0072 record.

import { spawnSync } from "node:child_process";
import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, resolve, sep } from "node:path";
import { parse } from "yaml";
import { withDocsPublishing } from "../packages/lang-core/src/docs-publishing.ts";
import type {
  DocsPublishing,
  TemplateFile,
} from "../packages/lang-core/src/templates.ts";
import { isMain, REPO_ROOT } from "./check-common.ts";
import { templatePaths } from "./gen-templates.ts";

export interface WorkflowStep {
  readonly name?: string;
  readonly uses?: string;
  readonly run?: string;
  readonly with?: Readonly<Record<string, string>>;
}

const WORKFLOW = ".github/workflows/docs.yml";
const MIN_JAVA = 17;

/** Template files plus docs publishing, exactly as createProject writes them (withDocsPublishing). */
export function templateProject(
  version: string,
  templateId: string,
  repoRoot: string = REPO_ROOT,
): TemplateFile[] {
  const set = JSON.parse(
    readFileSync(templatePaths(version, repoRoot).json, "utf8"),
  ) as {
    blank: { id: string; files: TemplateFile[] };
    templates: { id: string; files: TemplateFile[] }[];
    docsPublishing: DocsPublishing;
  };
  const found = [set.blank, ...set.templates].find((t) => t.id === templateId);
  if (found === undefined)
    throw new Error(`No template "${templateId}" for Nextflow ${version}`);
  return withDocsPublishing(found.files, set.docsPublishing);
}

/** Writes the tree, then git init and commit: the "test repo". An existing non-empty `dir` is replaced only under .cache. */
export function writeTestRepo(
  dir: string,
  files: readonly TemplateFile[],
): void {
  const target = resolve(dir);
  let existing: string[] = [];
  try {
    existing = readdirSync(target);
  } catch {
    // not there yet
  }
  if (existing.length > 0) {
    if (!target.startsWith(join(REPO_ROOT, ".cache") + sep))
      throw new Error(`${target} is not empty`);
    rmSync(target, { recursive: true, force: true });
  }
  for (const { path, text } of files) {
    mkdirSync(dirname(join(target, path)), { recursive: true });
    writeFileSync(join(target, path), text);
  }
  const git = (...args: string[]): void => {
    const run = spawnSync(
      "git",
      [
        "-c",
        "user.name=docs-workflow",
        "-c",
        "user.email=docs-workflow@example.invalid",
        "-c",
        "commit.gpgsign=false",
        ...args,
      ],
      { cwd: target, encoding: "utf8" },
    );
    if (run.status !== 0)
      throw new Error(`git ${args[0]} failed: ${run.stderr}`);
  };
  git("init", "-q", "-b", "main");
  git("add", "-A", "-f");
  git("commit", "-q", "-m", "Test repo");
}

/** jobs.build.steps of a docs workflow. */
export function buildSteps(workflowYaml: string): WorkflowStep[] {
  const doc = parse(workflowYaml) as {
    jobs?: { build?: { steps?: WorkflowStep[] } };
  };
  const steps = doc.jobs?.build?.steps;
  if (!Array.isArray(steps))
    throw new Error("docs.yml has no jobs.build.steps");
  return steps;
}

type Spawn = typeof spawnSync;

/**
 * Runs `run:` steps in order (bash -eo pipefail, cwd dir, GITHUB_WORKSPACE and RUNNER_TEMP set). `uses:` steps:
 * checkout is a no-op; setup-java and setup-uv must already be provided by the job (Java 17 or newer, `uvx` on the
 * PATH); upload-pages-artifact stops the run and returns its `path`; any other action is refused.
 */
export function runDocsWorkflow(opts: {
  dir: string;
  env?: NodeJS.ProcessEnv;
  spawn?: Spawn;
}): { status: 0 | 1; site: string | null; message: string } {
  const spawn = opts.spawn ?? spawnSync;
  const dir = resolve(opts.dir);
  const fail = (message: string) => ({
    status: 1 as const,
    site: null,
    message,
  });
  let steps: WorkflowStep[];
  try {
    steps = buildSteps(readFileSync(join(dir, WORKFLOW), "utf8"));
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ...opts.env,
    GITHUB_WORKSPACE: dir,
    RUNNER_TEMP: mkdtempSync(join(tmpdir(), "docs-workflow-run-")),
  };
  for (const step of steps) {
    const label = step.name ?? step.uses ?? step.run ?? "step";
    if (step.run !== undefined) {
      const run = spawn("bash", ["-eo", "pipefail", "-c", step.run], {
        cwd: dir,
        env,
        encoding: "utf8",
      });
      if (run.status !== 0)
        return fail(`${label} failed (${run.status}): ${run.stderr ?? ""}`);
      continue;
    }
    const action = (step.uses ?? "").split("@")[0];
    if (action === "actions/checkout") continue;
    if (action === "actions/setup-java") {
      const java = spawn("java", ["-version"], { env, encoding: "utf8" });
      const major = /version "?(\d+)/.exec(
        `${java.stderr ?? ""}${java.stdout ?? ""}`,
      )?.[1];
      if (java.status !== 0 || Number(major) < MIN_JAVA)
        return fail(`Java ${MIN_JAVA} or newer must be on the PATH`);
      continue;
    }
    if (action === "astral-sh/setup-uv") {
      const uv = spawn("uvx", ["--version"], { env, encoding: "utf8" });
      if (uv.status !== 0) return fail("uvx must be on the PATH");
      continue;
    }
    if (action === "actions/upload-pages-artifact") {
      const path = step.with?.path ?? "";
      const site = isAbsolute(path) ? path : join(dir, path);
      return { status: 0, site, message: `site: ${site}` };
    }
    return fail(`Unsupported action ${step.uses ?? "(none)"}`);
  }
  return { status: 0, site: null, message: "no upload step reached" };
}

/** Exit codes: 0 ok, 1 failed, 2 usage. */
export function main(argv: readonly string[]): number {
  const args = argv[0] === "--" ? argv.slice(1) : argv;
  const value = (flag: string): string | undefined => {
    const at = args.indexOf(flag);
    return at === -1 ? undefined : args[at + 1];
  };
  const template = value("--template");
  if (template === undefined) {
    console.error(
      "usage: pnpm docs:workflow --template <id> [--version 26.10] [--dir <dir>]",
    );
    return 2;
  }
  const version = value("--version") ?? "26.10";
  const dir = resolve(
    value("--dir") ?? join(REPO_ROOT, ".cache/docs-workflow", template),
  );
  try {
    writeTestRepo(dir, templateProject(version, template));
    const result = runDocsWorkflow({ dir });
    if (result.status !== 0) {
      console.error(result.message);
      return 1;
    }
    console.log(result.message);
    const output = process.env.GITHUB_OUTPUT;
    if (output !== undefined && result.site !== null)
      appendFileSync(output, `site=${result.site}\n`);
    return 0;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
}

if (isMain(import.meta)) process.exitCode = main(process.argv.slice(2));
