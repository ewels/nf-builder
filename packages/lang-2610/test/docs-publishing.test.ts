import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { pack } from "../src/index";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..", "..");
const upstream = JSON.parse(
  readFileSync(join(here, "..", "upstream.json"), "utf8"),
) as {
  nfDocs: { version: string };
  languageServer: { url: string; sha256: string };
};

interface Step {
  uses?: string;
  run?: string;
  with?: Record<string, string>;
}
interface Workflow {
  on: Record<string, unknown>;
  permissions: Record<string, string>;
  concurrency?: unknown;
  jobs: Record<
    string,
    {
      if?: string;
      concurrency?: { group: string; "cancel-in-progress": boolean };
      permissions?: Record<string, string>;
      needs?: string;
      environment?: { name: string } | string;
      steps: Step[];
    }
  >;
}

async function docs() {
  return (await pack.loadTemplates()).docsPublishing;
}
async function workflow(): Promise<{ text: string; wf: Workflow }> {
  const file = (await docs()).files.find(
    (f) => f.path === ".github/workflows/docs.yml",
  );
  const text = file?.text ?? "";
  return { text, wf: parse(text) as Workflow };
}

describe("F-606 the docs-publishing pack content", () => {
  it("F-606 FI-41: docs.yml runs on push and workflow_dispatch, builds only on the default branch, with contents: read at the top and in build, pages: write and id-token: write only in deploy", async () => {
    const { wf } = await workflow();
    expect(Object.keys(wf.on).sort()).toEqual(["push", "workflow_dispatch"]);
    expect(wf.permissions).toEqual({ contents: "read" });
    expect(wf.jobs.build?.permissions).toEqual({ contents: "read" });
    expect(wf.jobs.deploy?.permissions).toEqual({
      pages: "write",
      "id-token": "write",
    });
    expect(wf.concurrency).toBeUndefined();
    expect(wf.jobs.deploy?.concurrency).toEqual({
      group: "pages",
      "cancel-in-progress": false,
    });
    expect(wf.jobs.build?.concurrency).toBeUndefined();
    expect(wf.jobs.build?.if).toBe(
      "github.ref_name == github.event.repository.default_branch",
    );
  });

  it("F-606 FI-41: build steps in order, then a deploy job", async () => {
    const { wf } = await workflow();
    const steps = wf.jobs.build?.steps ?? [];
    const name = (s: Step) => s.uses?.split("@")[0];
    expect(steps.map(name)).toEqual([
      "actions/checkout",
      "actions/setup-java",
      "astral-sh/setup-uv",
      undefined,
      undefined,
      "actions/upload-pages-artifact",
    ]);
    expect(steps[1]?.with).toEqual({
      distribution: "temurin",
      "java-version": "17",
    });
    const { url, sha256 } = upstream.languageServer;
    expect(steps[3]?.run).toContain(
      `curl -fsSL -o "$RUNNER_TEMP/language-server-all.jar" ${url}`,
    );
    expect(steps[3]?.run).toContain(
      `echo "${sha256}  $RUNNER_TEMP/language-server-all.jar" | sha256sum -c -`,
    );
    expect(steps[4]?.run).toBe(
      `uvx nf-docs@${upstream.nfDocs.version} generate . --format html --output _site --language-server "$RUNNER_TEMP/language-server-all.jar"`,
    );
    expect(steps[5]?.with).toEqual({ path: "_site" });
    const deploy = wf.jobs.deploy;
    expect(deploy?.needs).toBe("build");
    expect(deploy?.environment).toMatchObject({ name: "github-pages" });
    expect(deploy?.steps.map(name)).toEqual(["actions/deploy-pages"]);
  });

  it("F-606 FI-44: the nf-docs version, jar URL and SHA-256 equal upstream.json nfDocs and languageServer", async () => {
    const { text } = await workflow();
    expect(text).toContain(`nf-docs@${upstream.nfDocs.version} `);
    expect(text).toContain(upstream.languageServer.url);
    expect(text).toContain(upstream.languageServer.sha256);
  });

  it("F-606 FI-44: every uses: is pinned to a 40-hex commit with a # vX comment; an action also used in .github/workflows/ has the same commit there", async () => {
    const { text } = await workflow();
    const pins = [...text.matchAll(/uses: (\S+)@(\S+) # (\S+)/g)];
    const uses = [...text.matchAll(/uses: (\S+)/g)];
    expect(pins.length).toBe(uses.length);
    const repo = new Map<string, Set<string>>();
    for (const f of ["ci.yml", "pages.yml"]) {
      const t = readFileSync(join(root, ".github", "workflows", f), "utf8");
      for (const m of t.matchAll(/uses: ([^\s@./][^\s@]*)@([0-9a-f]{40})/g)) {
        const set = repo.get(m[1] as string) ?? new Set<string>();
        set.add(m[2] as string);
        repo.set(m[1] as string, set);
      }
    }
    for (const [, action, sha, version] of pins) {
      expect(sha, `${action}`).toMatch(/^[0-9a-f]{40}$/);
      expect(version, `${action}`).toMatch(/^v\d/);
      const same = repo.get(action as string);
      if (same !== undefined) expect([...same], `${action}`).toContain(sha);
    }
  });

  it("F-606 FI-41: no run step contains ${{", async () => {
    const { wf } = await workflow();
    for (const job of Object.values(wf.jobs)) {
      for (const step of job.steps) expect(step.run ?? "").not.toContain("${{");
    }
  });

  it("F-606 FI-42: the README section has the Settings → Pages / GitHub Actions line", async () => {
    expect((await docs()).readme).toContain(
      "One-time setup: in the repository's Settings → Pages, set Source to GitHub Actions.",
    );
  });
});
