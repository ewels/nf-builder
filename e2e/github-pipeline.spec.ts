// Include pipeline from GitHub (F-414, IO-23, IO-10, IO-12, UX-12, UX-15, AR-21, AR-23, QA-10): a mocked GitHub serves the
// typed pipeline of the oracle case f414-pipeline-repo (plus a PNG); the project it is included into must equal the oracle
// case f414-import-pipeline byte for byte.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { expectNoAxeViolations } from "./a11y.ts";
import { VISUAL_TAG } from "./browsers.ts";
import { canvasReady, layoutSettled, node } from "./canvas.ts";
import { watchForCspViolations } from "./csp.ts";
import { baselineCollector, grantPersistence, SCHEMES } from "./design.ts";
import {
  type GithubLog,
  LOGO_PNG,
  legacyPipelineRepo,
  mockGithub,
  pipelineRepo,
} from "./github-mock.ts";
import { historyStatus, pressRedo, pressUndo } from "./history.ts";
import { addStatus, paletteItem } from "./palette-add.ts";
import {
  appStarted,
  createProjectInUi,
  readFile,
  readStoredDatabase,
  saveState,
} from "./projects.ts";

const CASES = join(REPO_ROOT, "tools/oracle/cases");
const REPO_CASE = join(CASES, "f414-pipeline-repo");
const RESULT_CASE = join(CASES, "f414-import-pipeline");

/** Every file under `dir`, path to bytes. */
function filesUnder(dir: string): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  const walk = (rel: string) => {
    for (const entry of readdirSync(join(dir, rel), { withFileTypes: true })) {
      const path = rel === "" ? entry.name : `${rel}/${entry.name}`;
      if (entry.isDirectory()) walk(path);
      else out.set(path, readFileSync(join(dir, path)));
    }
  };
  walk("");
  return out;
}

const sha = (bytes: Buffer | Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex");

/** The stored files of the open project as path to bytes, once the save has landed; the layout sidecar is left out. */
async function stored(page: Page): Promise<Map<string, Buffer>> {
  await expect(saveState(page)).toHaveText("Saved in this browser");
  const db = await readStoredDatabase(page);
  const records = (db.stores.files?.records ?? []) as {
    path: string;
    text?: string;
    bytes?: Uint8Array;
  }[];
  return new Map(
    records
      .filter((r) => !r.path.startsWith(".nf-builder/"))
      .map((r) => [
        r.path,
        r.bytes === undefined
          ? Buffer.from(r.text ?? "", "utf8")
          : Buffer.from(r.bytes),
      ]),
  );
}

/** A comparable form of a project: path to digest. */
const digests = (files: Map<string, Buffer>): Record<string, string> =>
  Object.fromEntries(
    [...files].map(([path, bytes]) => [path, sha(bytes)]).sort(),
  );

/** A blank typed project, its canvas drawn and settled, with the palette category of Include pipeline open. */
async function start(page: Page, name: string): Promise<void> {
  await page.goto("./");
  await appStarted(page);
  await createProjectInUi(page, name);
  await canvasReady(page);
  await layoutSettled(page);
  const category = page
    .getByRole("tabpanel", { name: "Components" })
    .getByRole("button", { name: "Types, functions & includes", exact: true });
  if ((await category.getAttribute("aria-expanded")) !== "true")
    await category.click();
}

const dialogOf = (page: Page): Locator =>
  page.getByRole("dialog", { name: "Include pipeline", exact: true });

/** Opens Include pipeline on its GitHub route and fills step 1; Review isn't pressed. */
async function openGithub(
  page: Page,
  repo: string,
  ref = "",
): Promise<Locator> {
  await paletteItem(page, "Include pipeline").focus();
  await page.keyboard.press("Enter");
  const dialog = dialogOf(page);
  await expect(dialog).toBeVisible();
  const route = dialog.getByRole("radiogroup", { name: "Include from" });
  await route.getByRole("radio", { name: "GitHub" }).check();
  await dialog.getByLabel("Repository").fill(repo);
  if (ref !== "") await dialog.getByLabel("Branch, tag or commit").fill(ref);
  return dialog;
}

/** Step 1 to the review (step 2), or to a refusal. */
async function review(page: Page, repo: string, ref = ""): Promise<Locator> {
  const dialog = await openGithub(page, repo, ref);
  await dialog.getByRole("button", { name: "Review", exact: true }).click();
  await dialog
    .getByRole("heading", { name: "Params", exact: true })
    .or(dialog.getByRole("alert"))
    .waitFor({ timeout: 30_000 });
  return dialog;
}

async function include(dialog: Locator): Promise<void> {
  await dialog
    .getByRole("button", { name: "Include pipeline", exact: true })
    .click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
}

const configBox = (dialog: Locator, path: string): Locator =>
  dialog
    .getByRole("group", { name: "Config files" })
    .getByRole("checkbox", { name: path, exact: true });

const declareBox = (dialog: Locator, name = "outdir"): Locator =>
  dialog
    .getByRole("group", { name: "Params the config files read" })
    .getByRole("checkbox", {
      name: new RegExp(`^Declare ${name} in this project's params`),
    });

/** What the default choices write, by path. */
const expectedFiles = (): Map<string, Buffer> => {
  const out = new Map<string, Buffer>();
  for (const [path, bytes] of filesUnder(REPO_CASE))
    out.set(`pipelines/greetings/${path}`, bytes);
  out.set("pipelines/greetings/assets/logo.png", LOGO_PNG);
  return out;
};

const OFFERED = "tools/oracle/cases/f414-import-pipeline";

test.describe("F-414", () => {
  test.beforeEach(({ browserName: _b }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  });

  test("F-414 step 1 IO-23 UX-12 UX-15: with example/greetings, Review shows pipelines/greetings, the params with defaults and the --greetings hint, the base and modules configs ticked, the test config and nextflow.config unticked with their warnings, and Declare outdir ticked", async ({
    page,
  }) => {
    const csp = await watchForCspViolations(page);
    await mockGithub(page, [pipelineRepo()]);
    await start(page, "Step one");
    const dialog = await review(page, "example/greetings");
    await expect(dialog.getByRole("alert")).toHaveCount(0);
    await expect(dialog).toContainText("pipelines/greetings");
    await expect(dialog).toContainText("called GREETINGS");
    await expect(dialog).toContainText("9 files");
    const table = dialog.locator("table.include-params");
    await expect(
      table.getByRole("row", { name: /^names String/ }),
    ).toContainText("'a,b'");
    await expect(
      table.getByRole("row", { name: /^greeting String/ }),
    ).toContainText("'hello'");
    await expect(dialog).toContainText("--greetings.<name>");
    await expect(configBox(dialog, "conf/base.config")).toBeChecked();
    await expect(configBox(dialog, "conf/modules.config")).toBeChecked();
    for (const path of ["conf/test.config", "nextflow.config"]) {
      const box = configBox(dialog, path);
      await expect(box).not.toBeChecked();
      // the warning is the checkbox's description
      const described = await box.getAttribute("aria-describedby");
      expect(described, `${path} has a warning`).not.toBeNull();
    }
    await expect(declareBox(dialog)).toBeChecked();
    await expect(dialog.getByRole("button", { name: "Back" })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeVisible();
    // nothing is written before Include pipeline
    expect(await readFile(page, "pipelines/greetings/main.nf")).toBeNull();
    expect(await csp.violations()).toEqual([]);
    expect(csp.consoleErrors).toEqual([]);
  });

  test("F-414 step 2 IO-23 IO-12 AR-21: Include pipeline with the defaults writes the repository under pipelines/greetings byte for byte, main.nf, nextflow.config and nextflow_schema.json equal f414-import-pipeline, selects GREETINGS and toasts", async ({
    page,
  }) => {
    const csp = await watchForCspViolations(page);
    await mockGithub(page, [pipelineRepo()]);
    await start(page, "Step two");
    const dialog = await review(page, "example/greetings");
    await include(dialog);
    await expect(paletteItem(page, "Include pipeline")).toBeFocused();
    await expect(node(page, "main.nf#/GREETINGS@1")).toBeVisible();
    await expect(node(page, "main.nf#/GREETINGS@1")).toHaveClass(/selected/);
    await expect(addStatus(page)).toContainText("pipelines/greetings");
    await expect(addStatus(page)).toContainText("--greetings");
    const files = await stored(page);
    for (const [path, bytes] of expectedFiles())
      expect(sha(files.get(path) ?? Buffer.alloc(0)), path).toBe(sha(bytes));
    expect(files.get("pipelines/greetings/assets/logo.png")).toEqual(LOGO_PNG);
    const result = filesUnder(RESULT_CASE);
    for (const path of ["main.nf", "nextflow.config", "nextflow_schema.json"])
      expect(files.get(path)?.toString("utf8"), `${path} vs ${OFFERED}`).toBe(
        result.get(path)?.toString("utf8"),
      );
    expect(csp.consoleErrors).toEqual([]);
    expect(await csp.violations()).toEqual([]);
  });

  test("F-414 step 2 IO-23: unticking conf/modules.config writes only the base.config includeConfig and declares no outdir", async ({
    page,
  }) => {
    await mockGithub(page, [pipelineRepo()]);
    await start(page, "Unticked");
    const dialog = await review(page, "example/greetings");
    await configBox(dialog, "conf/modules.config").uncheck();
    // outdir is read by modules.config only, so its declaration is no longer offered
    await expect(declareBox(dialog)).toHaveCount(0);
    await include(dialog);
    const config = (await readFile(page, "nextflow.config")) ?? "";
    expect(config).toContain(
      "includeConfig 'pipelines/greetings/conf/base.config'",
    );
    expect(config).not.toContain("modules.config");
    const main = (await readFile(page, "main.nf")) ?? "";
    expect(main).toContain("greetings: GreetingsParams");
    expect(main).not.toContain("outdir");
    // every file of the repository is still written
    const files = await stored(page);
    expect(files.has("pipelines/greetings/conf/modules.config")).toBe(true);
  });

  test("F-414 step 3 IO-10 IO-23: two api.github.com requests; raw requests are nextflow.config and main.nf, then the other configs, then the rest, one per written file; nothing unexpected", async ({
    page,
  }) => {
    const repo = pipelineRepo();
    const log: GithubLog = await mockGithub(page, [repo]);
    await start(page, "Network");
    const dialog = await review(page, "example/greetings");
    // review reads only what it needs: the entry script, the root config and the other configs
    expect(log.raw.slice(0, 2).sort()).toEqual(["main.nf", "nextflow.config"]);
    expect(log.raw.slice(2).sort()).toEqual([
      "conf/base.config",
      "conf/modules.config",
      "conf/test.config",
    ]);
    await include(dialog);
    expect(log.api).toEqual([
      "/repos/example/greetings/commits/HEAD",
      `/repos/example/greetings/git/trees/${repo.sha}?recursive=1`,
    ]);
    expect(log.raw.slice(0, 2).sort()).toEqual(["main.nf", "nextflow.config"]);
    expect(log.raw.slice(2, 5).sort()).toEqual([
      "conf/base.config",
      "conf/modules.config",
      "conf/test.config",
    ]);
    const written = [...expectedFiles().keys()]
      .map((p) => p.replace(/^pipelines\/greetings\//, ""))
      .sort();
    expect(log.raw).toHaveLength(written.length);
    expect([...log.raw].sort()).toEqual(written);
    expect(new Set(log.raw).size).toBe(written.length);
    expect(log.unexpected).toEqual([]);
  });

  test("F-414 step 4 AR-23 IO-23: one undo removes the folder, include, params rows, call and includeConfig lines; redo restores them byte for byte", async ({
    page,
  }) => {
    await mockGithub(page, [pipelineRepo()]);
    await start(page, "History");
    const before = digests(await stored(page));
    const dialog = await review(page, "example/greetings");
    await include(dialog);
    const after = digests(await stored(page));
    expect(Object.keys(after).length).toBeGreaterThan(
      Object.keys(before).length,
    );
    await expect
      .poll(async () => (await historyStatus(page)).undo)
      .toBe("Include pipeline GREETINGS");
    expect((await historyStatus(page)).undoCount).toBe(1);
    await pressUndo(page);
    await expect
      .poll(async () => (await historyStatus(page)).undoCount)
      .toBe(0);
    expect(digests(await stored(page))).toEqual(before);
    expect(await readFile(page, "pipelines/greetings/main.nf")).toBeNull();
    await expect(node(page, "main.nf#/GREETINGS@1")).toHaveCount(0);
    await pressRedo(page);
    await expect
      .poll(async () => (await historyStatus(page)).undoCount)
      .toBe(1);
    expect(digests(await stored(page))).toEqual(after);
    await expect(node(page, "main.nf#/GREETINGS@1")).toBeVisible();
  });

  test("F-414 step 5 IO-23 IO-12: a legacy repository is refused at step 1 with the static typing reason after reading only nextflow.config and main.nf; nothing is written and Undo stays disabled", async ({
    page,
  }) => {
    const log = await mockGithub(page, [legacyPipelineRepo()]);
    await start(page, "Legacy");
    const before = digests(await stored(page));
    const dialog = await review(page, "example/legacy");
    const alert = dialog.getByRole("alert");
    await expect(alert).toContainText("example/legacy");
    await expect(alert).toContainText("static typing");
    await expect(alert).toContainText("Nothing was changed.");
    // still step 1
    await expect(dialog.getByLabel("Repository")).toBeVisible();
    expect([...log.raw].sort()).toEqual(["main.nf", "nextflow.config"]);
    expect(log.unexpected).toEqual([]);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    expect(digests(await stored(page))).toEqual(before);
    const status = await historyStatus(page);
    expect(status.undoCount).toBe(0);
    expect(status.undo).toBeNull();
    await expect(page.getByRole("button", { name: /^Undo/ })).toBeDisabled();
  });

  test("F-414 step 6 IO-23 UX-15: including example/greetings again writes pipelines/greetings_2, includes Greetings2Params and GREETINGS_2, and declares greetings_2", async ({
    page,
  }) => {
    await mockGithub(page, [pipelineRepo()]);
    await start(page, "Twice");
    await include(await review(page, "example/greetings"));
    await expect(node(page, "main.nf#/GREETINGS@1")).toBeVisible();
    await include(await review(page, "example/greetings"));
    const files = await stored(page);
    expect(files.has("pipelines/greetings/main.nf")).toBe(true);
    expect(files.has("pipelines/greetings_2/main.nf")).toBe(true);
    expect(files.get("pipelines/greetings_2/assets/logo.png")).toEqual(
      LOGO_PNG,
    );
    const main = (await readFile(page, "main.nf")) ?? "";
    expect(main).toContain(
      "include { params as Greetings2Params ; workflow as GREETINGS_2 } from './pipelines/greetings_2/main.nf'",
    );
    expect(main).toContain("greetings_2: Greetings2Params");
    expect(main).toContain("GREETINGS_2(params.greetings_2)");
    // the first import is untouched
    expect(main).toContain("greetings: GreetingsParams");
    expect(main).toContain("GREETINGS(params.greetings)");
    await expect(node(page, "main.nf#/GREETINGS_2@1")).toBeVisible();
  });

  test("F-414 step 4 UX-23: the params node shows greetings connected to the GREETINGS node's params port", async ({
    page,
  }) => {
    await mockGithub(page, [pipelineRepo()]);
    await start(page, "Wired");
    await include(await review(page, "example/greetings"));
    const projection = await page.evaluate(async () => {
      const engine = (
        window as unknown as {
          nfBuilderEngine: {
            project(
              path: string,
              workflow: string | null,
            ): Promise<{
              projection: {
                nodes: { id: string; ports?: { id: string }[] }[];
                edges: {
                  from: { node: string; port: string };
                  to: { node: string; port: string };
                }[];
              };
            }>;
          };
        }
      ).nfBuilderEngine;
      return (await engine.project("main.nf", null)).projection;
    });
    const call = projection.nodes.find((n) => n.id.endsWith("/GREETINGS@1"));
    expect(call).toBeDefined();
    const wired = projection.edges.filter(
      (e) => e.to.node === call?.id && e.from.port.includes("greetings"),
    );
    expect(wired).toHaveLength(1);
  });

  test("F-414 IO-10: example/greetings@v1.0 resolves v1.0", async ({
    page,
  }) => {
    const log = await mockGithub(page, [pipelineRepo()]);
    await start(page, "Tagged");
    const dialog = await review(page, "example/greetings@v1.0");
    await expect(dialog.getByRole("alert")).toHaveCount(0);
    expect(log.api[0]).toBe("/repos/example/greetings/commits/v1.0");
    expect(log.unexpected).toEqual([]);
  });

  test("F-414 QA-10: axe finds no violations in both steps", async ({
    page,
  }) => {
    await mockGithub(page, [pipelineRepo()]);
    await start(page, "Axe");
    const dialog = await openGithub(page, "example/greetings");
    await expectNoAxeViolations(page, "Include pipeline step 1", {
      include: "dialog.include-dialog",
    });
    await dialog.getByRole("button", { name: "Review", exact: true }).click();
    await dialog
      .getByRole("heading", { name: "Params", exact: true })
      .waitFor();
    await expectNoAxeViolations(page, "Include pipeline step 2", {
      include: "dialog.include-dialog",
    });
  });

  test(
    "F-414 step 1 @visual: the Include pipeline dialog's GitHub route, step 1 and Review, light and dark",
    { tag: VISUAL_TAG },
    async ({ page }, testInfo) => {
      await grantPersistence(page);
      await mockGithub(page, [pipelineRepo()]);
      const { baseline, assertNone } = baselineCollector();
      for (const scheme of SCHEMES) {
        await page.emulateMedia({ colorScheme: scheme });
        await start(page, `Visual ${scheme}`);
        const dialog = await openGithub(page, "example/greetings");
        await baseline(page, testInfo, `include-pipeline-1-${scheme}.png`, {
          target: dialog,
        });
        await dialog
          .getByRole("button", { name: "Review", exact: true })
          .click();
        await dialog
          .getByRole("heading", { name: "Params", exact: true })
          .waitFor();
        await baseline(page, testInfo, `include-pipeline-2-${scheme}.png`, {
          target: dialog,
        });
        await dialog.getByRole("button", { name: "Cancel" }).click();
      }
      assertNone();
    },
  );
});
