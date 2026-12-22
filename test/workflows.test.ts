import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { REPO_ROOT } from "../scripts/check-common.ts";

const WORKFLOWS = join(REPO_ROOT, ".github/workflows");
const ACTIONS = join(REPO_ROOT, ".github/actions");

function read(path: string): string {
  return readFileSync(path, "utf8");
}

function yamlFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((f) => /\.ya?ml$/.test(f))
    .map((f) => join(dir, f));
}

/** The text of one job of ci.yml, up to the next job. */
function jobOf(name: string): string {
  return (
    read(join(WORKFLOWS, "ci.yml"))
      .split(new RegExp(`^ {2}${name}:\\s*$`, "m"))[1]
      ?.split(/^ {2}[\w-]+:\s*$/m)[0] ?? ""
  );
}

/** A function giving the position of a step in `job`; fails the test when it is missing. */
function stepIndex(job: string): (needle: string | RegExp) => number {
  return (needle) => {
    const index =
      typeof needle === "string" ? job.indexOf(needle) : job.search(needle);
    expect(index, String(needle)).toBeGreaterThanOrEqual(0);
    return index;
  };
}

describe("CI workflows", () => {
  it("F-109 step 2 ADR-0005: ci.yml can be dispatched by hand, so the catalogue job regenerates and fails on a diff", () => {
    const ci = read(join(WORKFLOWS, "ci.yml"));
    expect(ci).toMatch(/^on:\n(?:[ #].*\n)*? {2}workflow_dispatch:/m);
    expect(ci).toMatch(/^permissions:\n {2}contents: read$/m);
    expect(ci).not.toMatch(/contents: write/);
    expect(jobOf("catalogue")).toContain("pnpm gen:catalogue 26.10 --check");
  });

  it("F-003 step 1 ADR-0011: ci.yml runs on pull requests and pushes to main and defines every check job", () => {
    const ci = read(join(WORKFLOWS, "ci.yml"));
    expect(ci).toMatch(/^\s*pull_request:/m);
    expect(ci).toMatch(/^\s*push:\s*\n\s*branches: \[main\]/m);
    for (const job of [
      "check",
      "e2e",
      "e2e-artifact",
      "budget",
      "hosts",
      "site",
      "adr-lint",
      "features",
      "audit",
      "corpus",
      "oracle",
      "corpus-parse",
      "bench",
      "registry-budget",
      "budget-report",
      "catalogue",
      "docs-workflow",
      "docs-workflow-artifact",
    ]) {
      expect(ci, job).toMatch(new RegExp(`^  ${job}:`, "m"));
    }
    for (const browser of ["chromium", "firefox", "webkit"]) {
      expect(ci, browser).toMatch(new RegExp(`browser: ${browser}`));
    }
    const jobs = ci.split(/^jobs:/m)[1] ?? "";
    const blocks = jobs.split(/^ {2}(?=[\w-]+:\s*$)/m).slice(1);
    expect(blocks.length).toBe(18);
    for (const block of blocks) expect(block).toContain("timeout-minutes:");
    for (const command of [
      "pnpm check",
      "pnpm test:e2e",
      "pnpm check:budget",
      "pnpm check:hosts",
      "pnpm check:site",
      "node scripts/check-adrs.ts",
      "node scripts/check-features.ts",
      "pnpm audit --audit-level high",
      "pnpm corpus:fetch --check",
      "pnpm oracle",
      "pnpm test:corpus",
      "pnpm bench",
      "pnpm gen:catalogue 26.10 --check",
    ]) {
      expect(ci, command).toContain(`run: ${command}`);
    }
  });

  it("F-011 step 2 ADR-0040 ADR-0129: the site job builds the app with BASE_PATH=/nf-builder/app/, runs pnpm check:site after pnpm build, then builds the docs at /nf-builder/; budget and hosts use the app's base", () => {
    const ci = read(join(WORKFLOWS, "ci.yml"));
    const job = (name: string) =>
      (ci.split(new RegExp(`^ {2}${name}:\\s*$`, "m"))[1] ?? "").split(
        /^ {2}[\w-]+:\s*$/m,
      )[0] ?? "";
    const site = job("site");
    expect(site).toContain("name: Site build for GitHub Pages (QA-30)");
    expect(site).toMatch(
      /^ {4}env:\n {6}(?:#.*\n {6})?BASE_PATH: \/nf-builder\/app\/$/m,
    );
    expect(site.indexOf("run: pnpm build")).toBeGreaterThan(-1);
    expect(site.indexOf("run: pnpm check:site")).toBeGreaterThan(
      site.indexOf("run: pnpm build"),
    );
    expect(site.split("run: pnpm check:site")[1]).toMatch(
      /run: pnpm build:docs\n {8}env:\n {10}BASE_PATH: \/nf-builder\/$/m,
    );
    for (const name of ["budget", "hosts"])
      expect(job(name), name).toMatch(
        /^ {4}env:\n {6}BASE_PATH: \/nf-builder\/app\/$/m,
      );
  });

  it("F-005 ADR-0019: the oracle job sets up Temurin 21, caches .cache/nextflow keyed on upstream.json, prints the Nextflow version, runs pnpm oracle and uploads .cache/oracle even on failure", () => {
    const ci = read(join(WORKFLOWS, "ci.yml"));
    const job = ci.split(/^ {2}oracle:\s*$/m)[1] ?? "";
    expect(job).toContain("distribution: temurin");
    expect(job).toContain('java-version: "21"');
    expect(job).toContain("path: .cache/nextflow");
    expect(job).toContain("hashFiles('packages/lang-2610/upstream.json')");
    expect(job).toContain("run: pnpm nextflow -- -version");
    expect(job).toContain("run: pnpm oracle");
    expect(job).toMatch(
      /if: always\(\)\n\s+uses: actions\/upload-artifact@[0-9a-f]{40}[^\n]*\n(?:[^\n]*\n)*?\s+path: \.cache\/oracle\//,
    );
    expect(job).not.toContain("GITHUB_STEP_SUMMARY");
  });

  it("F-003: every action in .github/workflows and .github/actions is pinned to a full commit SHA with a version comment", () => {
    const files = [...yamlFiles(WORKFLOWS), ...yamlFiles(ACTIONS)];
    expect(files.length).toBeGreaterThan(2);
    let count = 0;
    for (const file of files) {
      for (const line of read(file).split("\n")) {
        const m = line.match(/^\s*(?:-\s+)?uses:\s*(\S+)(.*)$/);
        if (!m) continue;
        count++;
        const [, value = "", rest = ""] = m;
        if (value.startsWith("./")) continue;
        expect(value, `${file}: ${line}`).toMatch(
          /^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/,
        );
        expect(rest, `${file}: ${line}`).toMatch(/^\s+# v\d+(\.\d+)*\s*$/);
      }
    }
    expect(count).toBeGreaterThan(0);
  });

  it("F-003: every workflow sets top-level permissions", () => {
    for (const file of yamlFiles(WORKFLOWS)) {
      expect(read(file), file).toMatch(/^permissions:/m);
    }
  });

  it("F-009 ADR-0011: the corpus job restores .cache/corpus from the Actions cache keyed on corpus.yaml, fetches, then checks the cache is complete", () => {
    const action = read(join(ACTIONS, "corpus/action.yml"));
    expect(action).toMatch(/uses: actions\/cache@[0-9a-f]{40}/);
    expect(action).toContain("path: .cache/corpus");
    expect(action).toMatch(/key: .*hashFiles\('tools\/corpus\/corpus\.yaml'\)/);
    expect(action).toContain("run: pnpm corpus:fetch");
    const ci = read(join(WORKFLOWS, "ci.yml"));
    const job = ci.split(/^ {2}corpus:\s*$/m)[1] ?? "";
    const setup = job.indexOf("uses: ./.github/actions/setup");
    expect(setup).toBeGreaterThanOrEqual(0);
    expect(job.indexOf("uses: ./.github/actions/corpus")).toBeGreaterThan(
      setup,
    );
    expect(job).toContain("run: pnpm corpus:fetch --check");
  });

  it("F-006 step 2 ADR-0005: the corpus-parse job sets up Java and the pinned Nextflow (pnpm nextflow, ADR 0019), runs corpus:lint then test:corpus, and uploads the report", () => {
    const job = jobOf("corpus-parse");
    expect(job).toMatch(/name: Corpus parse vs nextflow lint/);
    const at = stepIndex(job);
    const order = [
      at("uses: ./.github/actions/setup"),
      at("uses: ./.github/actions/corpus"),
      at(/uses: actions\/setup-java@[0-9a-f]{40}/),
      at("distribution: temurin"),
      at(/java-version: "?21"?/),
      at("path: .cache/nextflow"),
      at("run: pnpm nextflow -- -version"),
      at("run: pnpm corpus:lint"),
      at("run: pnpm test:corpus"),
      at(/uses: actions\/upload-artifact@[0-9a-f]{40}/),
    ];
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(job).toMatch(/hashFiles\('packages\/lang-2610\/upstream\.json'\)/);
    expect(job).toContain("path: .cache/reports/");
    expect(job).toMatch(/if: always\(\)/);
    expect(job).toContain("timeout-minutes: 20");
  });

  it("F-006 ADR-0005: the corpus-parse job runs test:corpus in four shards that together cover every test file, uploads one report per shard and restores the lint results from a cache keyed on the pins and the lint tool", () => {
    const job = jobOf("corpus-parse");
    expect(job).toContain("shard: [1, 2, 3, 4]");
    expect(job).toContain(
      "run: pnpm test:corpus --shard=${{ matrix.shard }}/4",
    );
    expect(job).toContain(
      "name: parse-corpus-report-shard-${{ matrix.shard }}",
    );
    expect(job).toMatch(
      /path: \.cache\/corpus-lint\n\s+key: corpus-lint-v1-\$\{\{ hashFiles\([^)]*corpus\.yaml[^)]*upstream\.json[^)]*lint\.ts/,
    );
  });

  it("F-005 ADR-0019: the oracle job runs pnpm oracle in four shards and uploads one report per shard", () => {
    const job = jobOf("oracle");
    expect(job).toContain("shard: [1, 2, 3, 4]");
    expect(job).toContain("run: pnpm oracle --shard ${{ matrix.shard }}/4 ");
    expect(job).toContain("name: nextflow-oracle-shard-${{ matrix.shard }}");
  });

  it("F-607 ADR-0097: every job that builds the site restores .cache/metro-runtime keyed on scripts/metro-runtime.json", () => {
    const pages = read(join(WORKFLOWS, "pages.yml"));
    for (const job of [
      jobOf("e2e"),
      jobOf("budget"),
      jobOf("hosts"),
      jobOf("site"),
      jobOf("bench"),
      pages,
      read(join(WORKFLOWS, "studio-image.yml")),
    ]) {
      expect(job).toContain("path: .cache/metro-runtime");
      expect(job).toContain("hashFiles('scripts/metro-runtime.json')");
    }
  });

  it("F-607 step 4: the oracle job installs nf-metro with --require-hashes and passes --nf-metro", () => {
    const job = jobOf("oracle");
    expect(job).toMatch(
      /pip install --require-hashes --only-binary :all: -r tools\/oracle\/nf-metro-requirements\.txt/,
    );
    expect(job).toContain(
      '--nf-metro "$PWD/.cache/nf-metro-venv/bin/nf-metro"',
    );
  });

  it("F-201 ADR-0021: Chromium runs in four shards that cover the quarters 1/4 to 4/4, and the playwright-chromium artifact merges every shard's results even when one fails", () => {
    const ci = read(join(WORKFLOWS, "ci.yml"));
    const e2e = jobOf("e2e");
    for (const n of [1, 2, 3, 4]) {
      expect(e2e).toContain(`shard: --shard=${n}/4`);
      expect(e2e).toContain(`artifact: chromium-shard-${n}`);
    }
    expect(e2e).toContain("run: pnpm test:e2e -- ${{ matrix.shard }}");
    expect(e2e).toContain("name: playwright-${{ matrix.artifact }}");
    // pnpm smoke runs in exactly one leg
    expect(e2e.match(/smoke: true/g)).toHaveLength(1);
    const merge = jobOf("e2e-artifact");
    expect(merge).toContain("needs: e2e");
    expect(merge).toContain("if: always()");
    expect(merge).toContain("pattern: playwright-chromium-shard-*");
    expect(merge).toContain("merge-multiple: true");
    expect(merge).toContain("name: playwright-chromium\n");
    expect(ci).toMatch(/uses: actions\/download-artifact@[0-9a-f]{40}/);
  });

  it("F-205 step 1 ADR-0011: the Chromium e2e leg restores the corpus before the tests", () => {
    const job = jobOf("e2e");
    const at = stepIndex(job);
    const corpus = at("uses: ./.github/actions/corpus");
    expect(corpus).toBeGreaterThanOrEqual(0);
    expect(corpus).toBeLessThan(at("run: pnpm test:e2e"));
    expect(corpus).toBeLessThan(at("run: pnpm smoke"));
    expect(job.slice(job.indexOf("uses: ./.github/actions/corpus"))).toMatch(
      /^[^\n]*\n\s+if: matrix\.browser == 'chromium'/,
    );
  });

  it("F-113 step 1 ADR-0015 ADR-0030: ci.yml has a bench job that restores the corpus, installs Chromium, runs pnpm bench and uploads the report", () => {
    const job = jobOf("bench");
    const at = stepIndex(job);
    const order = [
      at("uses: ./.github/actions/setup"),
      at("uses: ./.github/actions/corpus"),
      at("run: pnpm exec playwright install --with-deps chromium"),
      at("run: pnpm bench"),
      at(/uses: actions\/upload-artifact@[0-9a-f]{40}/),
    ];
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order[0]).toBeGreaterThanOrEqual(0);
    expect(job).toContain("runs-on: ubuntu-24.04");
    expect(job).toContain("timeout-minutes: 30");
    expect(job).toContain(
      "name: Performance budgets (QA-02 to QA-05; QA-03 gated)",
    );
    expect(job).toContain("name: engine-bench");
    expect(job).toContain("path: .cache/reports/bench.*");
    expect(job).toContain("name: budget-bench");
    expect(job).toContain("path: .cache/reports/budget-*.json");
    expect(job).toMatch(/if: always\(\)/);
    // the gate is the budget-report job's, which reads the uploaded rows; the bench job itself only fails on a failed measurement
    expect(job).not.toMatch(/check:budget|exit 1/);
  });

  it("F-702 ADR-0104: budget uploads budget-QA-01.json even when over", () => {
    const job = jobOf("budget");
    expect(job).toContain("name: budget-QA-01");
    expect(job).toContain("path: .cache/reports/budget-QA-01.json");
    expect(job.indexOf("run: pnpm check:budget")).toBeLessThan(
      job.indexOf("name: budget-QA-01"),
    );
    expect(job).toMatch(
      /if: always\(\)\n\s+uses: actions\/upload-artifact@[0-9a-f]{40}/,
    );
  });

  it("F-702 QA-06: registry-budget checks out registry-snapshot with persist-credentials: false and runs check:registry", () => {
    const job = jobOf("registry-budget");
    const at = stepIndex(job);
    const order = [
      at("uses: ./.github/actions/setup"),
      at("git ls-remote --exit-code --heads"),
      at("ref: registry-snapshot"),
      at(
        "run: pnpm check:registry .cache/registry-snapshot --measurement .cache/reports/budget-QA-06.json",
      ),
      at("name: budget-QA-06"),
    ];
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // a missing branch fails with a message that says so
    expect(job).toContain("There is no registry-snapshot branch");
    // only the QA-06 size gates: the check step may not fail the job, budget-report decides on the row
    expect(job).toMatch(
      /continue-on-error: true\n\s+run: pnpm check:registry /,
    );
    // read-only: every checkout drops the token, and nothing in the job can write
    const checkouts =
      job.match(
        /uses: actions\/checkout@[0-9a-f]{40}[^\n]*\n(?: {8,}[^\n]*\n)*/g,
      ) ?? [];
    expect(checkouts).toHaveLength(2);
    for (const checkout of checkouts)
      expect(checkout).toContain("persist-credentials: false");
    expect(job).not.toMatch(/contents: write|git push/);
  });

  it("F-702 ADR-0104: budget-report needs budget, bench and registry-budget, runs always, and runs budget:report", () => {
    const job = jobOf("budget-report");
    expect(job).toContain("needs: [budget, bench, registry-budget]");
    expect(job).toContain("if: ${{ !cancelled() }}");
    const at = stepIndex(job);
    const order = [
      at(/uses: actions\/download-artifact@[0-9a-f]{40}/),
      at("run: pnpm budget:report .cache/reports"),
    ];
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(job).toContain("pattern: budget-*");
    expect(job).toContain("merge-multiple: true");
    // the verdict is budget:report's exit status; nothing masks it
    expect(job).not.toMatch(/continue-on-error|\|\| true/);
    expect(job).toContain("timeout-minutes:");
  });

  it("F-006 ADR-0005: the catalogue job sets up Java, caches the language server jar and fails on a catalogue diff", () => {
    const job = jobOf("catalogue");
    expect(job).toMatch(/name: Catalogue regenerates without a diff/);
    const at = stepIndex(job);
    const order = [
      at("uses: ./.github/actions/setup"),
      at(/uses: actions\/setup-java@[0-9a-f]{40}/),
      at("distribution: temurin"),
      at(/java-version: "?21"?/),
      at(/uses: actions\/cache@[0-9a-f]{40}/),
      at("path: .cache/language-server"),
      at("run: pnpm gen:catalogue 26.10 --check"),
    ];
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(job).toMatch(/hashFiles\('packages\/lang-\*\/upstream\.json'\)/);
    expect(job).toContain("timeout-minutes: 10");
    // On a diff, the generated files are uploaded so the log and the artifact show what differs.
    expect(job).toContain(
      "run: pnpm gen:catalogue 26.10 --out .cache/catalogue-actual",
    );
    expect(job).toMatch(
      /if: failure\(\)\n\s+uses: actions\/upload-artifact@[0-9a-f]{40}/,
    );
    expect(job).toContain("path: .cache/catalogue-actual/");
  });

  it("F-009: the setup action only enables the pnpm cache when it installs", () => {
    const action = read(join(ACTIONS, "setup/action.yml"));
    expect(action).toMatch(
      /cache: \$\{\{ inputs\.install == 'true' && 'pnpm' \|\| '' \}\}/,
    );
    expect(action).not.toMatch(/cache: pnpm\s*$/m);
  });

  it("F-003 QA-34: renovate.json pins GitHub Actions by digest and groups updates", () => {
    const config = JSON.parse(read(join(REPO_ROOT, "renovate.json"))) as {
      extends: string[];
      packageRules: { matchManagers?: string[]; groupName?: string }[];
    };
    expect(config.extends).toContain("config:recommended");
    expect(config.extends).toContain("helpers:pinGitHubActionDigests");
    expect(
      config.packageRules.some(
        (r) => r.matchManagers?.includes("github-actions") && r.groupName,
      ),
    ).toBe(true);
  });
  it("F-201 ADR-0021: the e2e job runs on a pinned runner image and uploads the report and test-results (with the actual screenshots) when it fails", () => {
    const ci = read(join(WORKFLOWS, "ci.yml"));
    const job = /^ {2}e2e:\s*$([\s\S]*?)^ {2}budget:/m.exec(ci)?.[1] ?? "";
    expect(job).toMatch(/runs-on: ubuntu-24\.04\s*$/m);
    expect(job).not.toContain("ubuntu-latest");
    const upload =
      /- name: Upload the Playwright report and traces\n([\s\S]*?)(?=\n {6}- |\n\S|$)/.exec(
        job,
      )?.[1] ?? "";
    expect(upload).toMatch(/if: failure\(\)/);
    expect(upload).toContain("uses: actions/upload-artifact@");
    expect(upload).toContain("playwright-report/");
    expect(upload).toContain("test-results/");
  });

  it("F-606 step 2: docs-workflow job matrix equals templates.yaml ids; its setup-java and setup-uv steps deep-equal docs.yml's; it runs pnpm docs:workflow, uploads with upload-pages-artifact at docs.yml's commit and docs-workflow-artifact downloads it and checks ./index.html in the artifact", () => {
    interface Step {
      uses?: string;
      with?: Record<string, string>;
      run?: string;
      id?: string;
    }
    const ci = parse(read(join(WORKFLOWS, "ci.yml"))) as {
      jobs: Record<
        string,
        {
          needs?: string;
          strategy: { matrix: { template: string[] } };
          steps: Step[];
        }
      >;
    };
    const job = ci.jobs["docs-workflow"];
    const templates = parse(
      read(join(REPO_ROOT, "packages/lang-2610/templates/templates.yaml")),
    ) as { blank: { id: string }; templates: { id: string }[] };
    expect(job?.strategy.matrix.template).toEqual([
      templates.blank.id,
      ...templates.templates.map((t) => t.id),
    ]);
    const docs = parse(
      read(
        join(
          REPO_ROOT,
          "packages/lang-2610/docs-publishing/files/.github/workflows/docs.yml",
        ),
      ),
    ) as { jobs: { build: { steps: Step[] } } };
    const named = (steps: Step[] | undefined, action: string) =>
      steps?.find((s) => s.uses?.startsWith(`${action}@`));
    for (const action of ["actions/setup-java", "astral-sh/setup-uv"])
      expect(named(job?.steps, action), action).toEqual(
        named(docs.jobs.build.steps, action),
      );
    const steps = job?.steps ?? [];
    const prep = steps.find((s) => s.id === "prep");
    expect(prep?.run).toBe(
      "pnpm docs:workflow --template ${{ matrix.template }} --dir .cache/docs-workflow/${{ matrix.template }}",
    );
    const upload = named(steps, "actions/upload-pages-artifact");
    expect(upload?.uses).toBe(
      named(docs.jobs.build.steps, "actions/upload-pages-artifact")?.uses,
    );
    expect(upload?.with).toEqual({
      path: "${{ steps.prep.outputs.site }}",
      name: "docs-site-${{ matrix.template }}",
    });
    expect(steps.map((s) => s.uses?.split("@")[0])).not.toContain(
      "actions/download-artifact",
    );
    const check = ci.jobs["docs-workflow-artifact"];
    expect(check?.needs).toBe("docs-workflow");
    expect(check?.strategy.matrix.template).toEqual(
      job?.strategy.matrix.template,
    );
    const download = named(check?.steps, "actions/download-artifact");
    expect(download?.uses).toContain(
      "actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333",
    );
    expect(download?.with?.name).toBe("docs-site-${{ matrix.template }}");
    expect(check?.steps.at(-1)?.run).toContain("grep -qx './index.html'");
    expect(steps.map((s) => s.uses?.split("@")[0])).not.toContain(
      "actions/deploy-pages",
    );
  });

  describe("Registry snapshot workflow", () => {
    const workflow = (): string =>
      read(join(WORKFLOWS, "registry-snapshot.yml"));
    /** The text of one job, up to the next job. */
    const job = (name: string): string =>
      workflow()
        .split(new RegExp(`^ {2}${name}:\\s*$`, "m"))[1]
        ?.split(/^ {2}[\w-]+:\s*$/m)[0] ?? "";

    it("F-501 step 1 IO-31: Registry snapshot runs on a daily schedule, on dispatch, and as a dry run on pull requests touching the tool", () => {
      const text = workflow();
      expect(text).toMatch(/^name: Registry snapshot$/m);
      expect(text).toMatch(/schedule:\n\s+- cron: "23 3 \* \* \*"/);
      expect(text).toMatch(/^ {2}workflow_dispatch:/m);
      expect(text).toMatch(
        /pull_request:\n\s+paths:\n\s+- tools\/registry-snapshot\/\*\*\n\s+- scripts\/check-registry-snapshot\.ts\n\s+- \.github\/workflows\/registry-snapshot\.yml/,
      );
      expect(text).toMatch(/^permissions:\n {2}contents: read$/m);
      expect(text).toMatch(
        /cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}/,
      );
      expect(job("build")).toContain("timeout-minutes: 120");
      expect(job("build")).not.toMatch(/contents: write/);
    });

    it("F-501 step 1 ADR-0035: only the publish job may write, only off pull requests on main, and it pushes only to registry-snapshot", () => {
      const text = workflow();
      expect([...text.matchAll(/contents: write/g)]).toHaveLength(1);
      const publish = job("publish");
      expect(publish).toContain("contents: write");
      expect(publish).toContain("needs: build");
      expect(publish).toContain(
        "if: github.event_name != 'pull_request' && github.ref == 'refs/heads/main'",
      );
      const pushes = [...text.matchAll(/^\s*(?:git .*)?push .*$/gm)].map(
        (m) => m[0],
      );
      expect(pushes).toHaveLength(1);
      expect(pushes[0]).toContain("--force");
      expect(pushes[0]).toContain("HEAD:refs/heads/registry-snapshot");
      expect(pushes[0]).not.toMatch(/main/);
      // ADR 0041: it commits only registry/**.
      expect(publish).toContain("git add registry\n");
      expect(publish).not.toMatch(/netlify|git add (?!registry\n)/);
      // The job that can write checks out nothing and installs nothing.
      expect(publish).not.toMatch(
        /actions\/checkout|\.\/\.github\/actions\/setup|pnpm install/,
      );
      // ADR 0041: the deployed-site check moved to the Pages workflow.
      expect(workflow()).not.toMatch(/^ {2}verify:/m);
    });

    it("F-501 step 1: every git read or write of the repository carries the job token as an http.extraheader and never prompts", () => {
      const text = workflow();
      const gitCalls = [
        ...text.matchAll(
          /^\s*(?:status=.*)?git .*\b(ls-remote|clone|fetch|push|pull)\b.*$/gm,
        ),
      ].map((m) => m[0]);
      expect(gitCalls.length).toBeGreaterThanOrEqual(3);
      for (const call of gitCalls)
        expect(call, call).toContain(
          '-c "http.extraheader=Authorization: Basic $auth"',
        );
      // Each step that runs such a git call sets the token and GIT_TERMINAL_PROMPT=0.
      for (const name of ["build", "publish"]) {
        expect(job(name), name).toMatch(
          /GITHUB_TOKEN: \$\{\{ github\.token \}\}/,
        );
        expect(job(name), name).toContain('GIT_TERMINAL_PROMPT: "0"');
      }
      expect(job("build")).not.toContain("contents: write");
    });

    it("F-501 step 2 QA-06: the build job runs pnpm check:registry before uploading", () => {
      const build = job("build");
      const run = build.indexOf("pnpm registry:snapshot");
      const check = build.indexOf(
        "run: pnpm check:registry .cache/registry/out",
      );
      const upload = build.indexOf("actions/upload-artifact@");
      expect(run).toBeGreaterThanOrEqual(0);
      expect(check).toBeGreaterThan(run);
      expect(upload).toBeGreaterThan(check);
      expect(build).toContain("GITHUB_STEP_SUMMARY");
      expect(build).toContain("name: registry-snapshot");
      expect(build).toContain("retention-days: 7");
    });
  });
});

describe("Pages workflow", () => {
  // The GitHub Actions expression delimiters, built so they aren't a template-string lookalike in the source.
  const OPEN = ["$", "{{"].join("");
  const expr = (body: string): string => `${OPEN} ${body} }}`;
  const text = read(join(WORKFLOWS, "pages.yml"));
  type Step = {
    id?: string;
    if?: string;
    uses?: string;
    run?: string;
    env?: Record<string, string>;
    with?: Record<string, string>;
  };
  type Job = {
    needs?: string | string[];
    if?: string;
    permissions?: Record<string, string>;
    environment?: { name: string; url: string };
    "timeout-minutes"?: number;
    outputs?: Record<string, string>;
    steps: Step[];
  };
  const workflow = parse(text) as {
    on: Record<string, unknown>;
    concurrency: Record<string, unknown>;
    permissions: Record<string, string>;
    jobs: Record<string, Job>;
  };
  const { build, deploy, verify } = workflow.jobs as Record<string, Job>;
  const step = (job: Job | undefined, needle: string): Step => {
    const found = job?.steps.find(
      (s) =>
        s.run?.includes(needle) || s.uses?.includes(needle) || s.id === needle,
    );
    expect(found, needle).toBeDefined();
    return found as Step;
  };
  const index = (job: Job | undefined, needle: string): number =>
    (job?.steps ?? []).indexOf(step(job, needle));

  it("F-011 step 1 ADR-0040: Pages runs on pushes to main, on dispatch, and on completed Registry snapshot runs on main", () => {
    expect(workflow.on.push).toEqual({ branches: ["main"] });
    expect(workflow.on).toHaveProperty("workflow_dispatch");
    expect(workflow.on.workflow_run).toEqual({
      workflows: ["Registry snapshot"],
      types: ["completed"],
      branches: ["main"],
    });
    expect(text).toMatch(/^name: Pages$/m);
  });

  it("F-011 step 5 ADR-0041: the build job runs for a workflow_run only when the snapshot run succeeded and wasn't a pull request", () => {
    expect(build?.if).toBe(
      "github.event_name != 'workflow_run' || (github.event.workflow_run.conclusion == 'success' && github.event.workflow_run.event != 'pull_request')",
    );
  });

  it("F-011 ADR-0040: concurrency group pages on main (a separate group per dry-run branch) with cancel-in-progress false", () => {
    expect(workflow.concurrency).toEqual({
      group: expr(
        "github.ref == 'refs/heads/main' && 'pages' || format('pages-dry-run-{0}', github.ref)",
      ),
      "cancel-in-progress": false,
    });
  });

  it("F-011 ADR-0040: top-level permissions are contents: read; only deploy has pages: write and id-token: write, in environment github-pages; no job has contents: write", () => {
    expect(workflow.permissions).toEqual({ contents: "read" });
    expect(deploy?.permissions).toEqual({
      pages: "write",
      "id-token": "write",
    });
    expect(deploy?.environment?.name).toBe("github-pages");
    expect(deploy?.environment?.url).toBe(
      expr("steps.deployment.outputs.page_url"),
    );
    for (const [name, job] of Object.entries(workflow.jobs)) {
      expect(job.permissions?.contents, name).not.toBe("write");
      if (name !== "deploy") {
        expect(job.permissions?.pages ?? "read", name).not.toBe("write");
        expect(job.permissions?.["id-token"], name).toBeUndefined();
      }
    }
    expect(text).not.toContain("contents: write");
  });

  it("F-011 ADR-0040: configure-pages v6.0.0, upload-pages-artifact v5.0.1 and deploy-pages v5.0.1 are pinned to the recorded SHAs", () => {
    expect(text).toContain(
      "actions/configure-pages@45bfe0192ca1faeb007ade9deae92b16b8254a0d # v6.0.0",
    );
    expect(text).toContain(
      "actions/upload-pages-artifact@184611a949513b20f61dfa428290541c8711cfdf # v5.0.1",
    );
    expect(text).toContain(
      "actions/deploy-pages@368f82528645a54fb793d4d04e342629a3f51346 # v5.0.1",
    );
  });

  it("F-011 step 2 ADR-0040 ADR-0129: the app builds under app/ of configure-pages' base_path and passes pnpm check:site, then pnpm build:docs builds the docs at base_path, before uploading apps/docs/dist", () => {
    const pages = step(build, "pages");
    expect(pages.uses).toContain("actions/configure-pages@");
    for (const needle of ["pnpm build", "pnpm check:site"])
      expect(step(build, needle).env?.BASE_PATH, needle).toBe(
        `${expr("steps.pages.outputs.base_path")}/app`,
      );
    expect(step(build, "pnpm build:docs").env?.BASE_PATH).toBe(
      expr("steps.pages.outputs.base_path"),
    );
    expect(step(build, "pnpm build").env?.SITE_CONTEXT).toBe("production");
    expect(index(build, "pages")).toBeLessThan(index(build, "pnpm build"));
    expect(index(build, "pnpm build")).toBeLessThan(
      index(build, "pnpm check:site"),
    );
    expect(index(build, "pnpm check:site")).toBeLessThan(
      index(build, "pnpm build:docs"),
    );
    expect(index(build, "pnpm build:docs")).toBeLessThan(
      index(build, "actions/upload-pages-artifact@"),
    );
    expect(step(build, "actions/upload-pages-artifact@").with?.path).toBe(
      "apps/docs/dist",
    );
    expect(build?.steps.some((s) => s.uses === "./.github/actions/setup")).toBe(
      true,
    );
  });

  it("F-011 step 5 ADR-0041: the snapshot branch is checked out without credentials only when ls-remote finds it, its absolute path goes to REGISTRY_SNAPSHOT_DIR, and pnpm check:registry apps/web/dist runs before the upload", () => {
    const lsRemote = step(build, "git ls-remote");
    expect(lsRemote.id).toBe("snapshot");
    expect(lsRemote.run).toContain("--exit-code --heads");
    expect(lsRemote.run).toContain('elif [ "$status" -eq 2 ]');
    expect(lsRemote.run).toContain('exit "$status"');
    const checkout = build?.steps.find(
      (s) => s.with?.ref === "registry-snapshot",
    );
    expect(checkout?.if).toBe("steps.snapshot.outputs.present == 'true'");
    expect(checkout?.with).toMatchObject({
      path: ".cache/registry-snapshot",
      "persist-credentials": false,
    });
    expect(step(build, "pnpm build").env?.REGISTRY_SNAPSHOT_DIR).toBe(
      expr(
        "steps.snapshot.outputs.present == 'true' && format('{0}/.cache/registry-snapshot', github.workspace) || ''",
      ),
    );
    const check = step(build, "pnpm check:registry apps/web/dist");
    expect(check.if).toBe("steps.snapshot.outputs.present == 'true'");
    expect(index(build, "pnpm check:registry apps/web/dist")).toBeLessThan(
      index(build, "actions/upload-pages-artifact@"),
    );
    expect(build?.outputs?.["generated-at"]).toBe(
      expr("steps.stamp.outputs.generated-at"),
    );
  });

  it("F-011 step 1 ADR-0040: deploy and verify run only on main; verify needs deploy and runs pnpm check:site --url with GITHUB_SHA", () => {
    expect(deploy?.needs).toBe("build");
    expect(deploy?.if).toBe("github.ref == 'refs/heads/main'");
    expect(verify?.if).toBe("github.ref == 'refs/heads/main'");
    expect(verify?.needs).toEqual(["build", "deploy"]);
    expect(verify?.["timeout-minutes"]).toBe(30);
    const setup = verify?.steps.find(
      (s) => s.uses === "./.github/actions/setup",
    );
    expect(setup?.with).toEqual({ install: "false" });
    const site = step(verify, "pnpm check:site --url");
    expect(site.run).toContain('--url "${PAGE_URL}app/"');
    expect(site.run).toContain('--commit "$GITHUB_SHA"');
    expect(site.run).toContain("--context production");
    expect(site.env?.PAGE_URL).toBe(expr("needs.deploy.outputs.page-url"));
    expect(deploy?.outputs?.["page-url"]).toBe(
      expr("steps.deployment.outputs.page_url"),
    );
  });

  it("F-011 step 5 ADR-0041: verify runs pnpm check:registry --url only on workflow_run, with generated-at from the build", () => {
    const registry = step(verify, "pnpm check:registry --url");
    expect(registry.if).toBe(
      "github.event_name == 'workflow_run' && needs.build.outputs.generated-at != ''",
    );
    expect(registry.run).toContain('--url "${PAGE_URL}app/"');
    expect(registry.run).toContain('--generated-at "$GENERATED_AT"');
    expect(registry.env?.GENERATED_AT).toBe(
      expr("needs.build.outputs.generated-at"),
    );
  });

  it("F-011: no expression appears in a run: line of pages.yml, and every job sets timeout-minutes", () => {
    for (const job of Object.values(workflow.jobs)) {
      expect(job["timeout-minutes"]).toBeGreaterThan(0);
      for (const s of job.steps) expect(s.run ?? "").not.toContain(OPEN);
    }
    for (const line of text.split("\n"))
      if (/^\s*(- )?run:/.test(line)) expect(line).not.toContain(OPEN);
  });

  it("F-011 ADR-0041: no workflow names netlify.app, NETLIFY_BUILD_HOOK or REGISTRY_SNAPSHOT_TOKEN, and deploy-check.yml is gone", () => {
    const files = readdirSync(WORKFLOWS);
    expect(files).not.toContain("deploy-check.yml");
    for (const file of files) {
      const content = read(join(WORKFLOWS, file));
      expect(content, file).not.toContain("netlify.app");
      expect(content, file).not.toContain("NETLIFY_BUILD_HOOK");
      expect(content, file).not.toContain("REGISTRY_SNAPSHOT_TOKEN");
    }
  });
});

describe("Studio image workflow (F-412)", () => {
  const file = join(WORKFLOWS, "studio-image.yml");
  const text = read(file);
  type Step = {
    name?: string;
    run?: string;
    uses?: string;
    with?: Record<string, unknown>;
  };
  type Job = {
    if?: string;
    needs?: string;
    "timeout-minutes"?: number;
    permissions?: Record<string, string>;
    steps: Step[];
  };
  const workflow = parse(text) as {
    on: Record<string, { paths?: string[]; branches?: string[] } | null>;
    permissions: Record<string, string>;
    jobs: Record<string, Job>;
  };

  it("F-412 ADR-0115: studio-image.yml runs on pull requests and main pushes with the studio, web app, packages, scripts and lockfile paths, not the docs site's (ADR 0129), and on dispatch", () => {
    expect(Object.keys(workflow.on).sort()).toEqual([
      "pull_request",
      "push",
      "workflow_dispatch",
    ]);
    expect(workflow.on.push?.branches).toEqual(["main"]);
    for (const trigger of ["pull_request", "push"]) {
      const paths = workflow.on[trigger]?.paths ?? [];
      for (const path of [
        "studio/**",
        ".seqera/**",
        "apps/web/**",
        "packages/**",
        "scripts/**",
        "package.json",
        "pnpm-lock.yaml",
        ".github/workflows/studio-image.yml",
      ])
        expect(paths, `${trigger} ${path}`).toContain(path);
      expect(paths, trigger).not.toContain("apps/**");
    }
  });

  it("F-412 ADR-0115: top-level permissions are contents: read; only publish has packages: write and runs only on push to main; no job has contents: write", () => {
    expect(workflow.permissions).toEqual({ contents: "read" });
    expect(Object.keys(workflow.jobs).sort()).toEqual(["image", "publish"]);
    expect(text).not.toMatch(/contents: write/);
    expect(workflow.jobs.image?.permissions?.["packages"]).toBeUndefined();
    expect(workflow.jobs.publish?.permissions).toEqual({
      contents: "read",
      packages: "write",
    });
    expect(workflow.jobs.publish?.needs).toBe("image");
    expect(workflow.jobs.publish?.if).toBe(
      "github.event_name == 'push' && github.ref == 'refs/heads/main'",
    );
  });

  it("F-412 ADR-0040 ADR-0097: the image job restores .cache/metro-runtime, builds with BASE_PATH: / and runs pnpm check:site before docker build -f studio/Dockerfile, then pnpm studio:smoke", () => {
    const job =
      text.split(/^ {2}image:\s*$/m)[1]?.split(/^ {2}publish:\s*$/m)[0] ?? "";
    const at = stepIndex(job);
    const order = [
      at("uses: ./.github/actions/setup"),
      at("path: .cache/metro-runtime"),
      at("ref: registry-snapshot"),
      at("run: pnpm build"),
      at("run: pnpm check:site"),
      at("docker build -f studio/Dockerfile"),
      at("run: pnpm studio:smoke --image nf-builder-studio:ci"),
    ];
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(job).toContain("hashFiles('scripts/metro-runtime.json')");
    expect(job.match(/BASE_PATH: \/$/gm)).toHaveLength(2);
    expect(job).toContain("SITE_CONTEXT: studio");
    expect(job).toContain("runs-on: ubuntu-24.04");
  });

  it("F-412 ADR-0115: publish pushes ghcr.io/ewels/nf-builder-studio tagged with $GITHUB_SHA and latest, logging in with --password-stdin", () => {
    expect(text).toContain("IMAGE: ghcr.io/ewels/nf-builder-studio");
    const run = (workflow.jobs.publish?.steps ?? [])
      .map((step) => step.run ?? "")
      .join("\n");
    expect(run).toContain("--password-stdin");
    expect(run).toContain('docker push "$IMAGE:$GITHUB_SHA"');
    expect(run).toContain('docker push "$IMAGE:latest"');
    expect(run).toContain("docker logout ghcr.io");
    expect(run).toContain("docker load");
  });

  it("F-412: no expression appears in a run: line of studio-image.yml, and every job sets timeout-minutes and persist-credentials: false", () => {
    for (const [name, job] of Object.entries(workflow.jobs)) {
      expect(job["timeout-minutes"], name).toBeGreaterThan(0);
      for (const step of job.steps) {
        if (step.run !== undefined) expect(step.run, name).not.toContain("${{");
        if (step.uses?.startsWith("actions/checkout@"))
          expect(step.with?.["persist-credentials"], name).toBe(false);
      }
    }
    expect(text).not.toMatch(/uses: docker\//);
  });
});
