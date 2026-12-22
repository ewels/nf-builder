// The editor pages (F-720, ADR 0132): a page whose file is missing creates it, and one undo takes it away again.
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { expectNoAxeViolations } from "./a11y.ts";
import { canvasReady, layoutSettled, openProject } from "./canvas.ts";
import { watchForCspViolations } from "./csp.ts";
import { readProject } from "./engine.ts";
import { engineFiles, historyStatus } from "./history.ts";
import { openPage, railItem } from "./rail.ts";

const TEMPLATE = join(
  REPO_ROOT,
  "packages/lang-2610/templates/samplesheet-multiqc",
);
const SCHEMA = "nextflow_schema.json";
const LONG_NAME = "reference_genome_assembly_name";

const title = (page: Page) => page.locator("#page-title");
const badge = (page: Page) => page.locator(".page-bar .badge");
const create = (page: Page) =>
  page.getByRole("button", { name: "Create schema" });
const schemaFile = async (page: Page): Promise<string | undefined> =>
  (await engineFiles(page, [SCHEMA]))[SCHEMA];

async function start(
  page: Page,
  files: { path: string; text: string }[],
): Promise<void> {
  await page.goto("./");
  await openProject(page, files);
  await canvasReady(page);
  await layoutSettled(page);
}

test("F-720 step 2 FI-10 AR-23: Create schema writes the script's params; one undo removes the file and the + returns", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const watch = await watchForCspViolations(page);
  await start(
    page,
    readProject(TEMPLATE).filter((f) => f.path !== SCHEMA),
  );
  await openPage(page, "Params, not created yet");
  await expect(title(page)).toHaveText("Parameters");
  await expect(title(page)).toBeFocused();
  await expect(badge(page)).toHaveText("Not created yet");
  await expect(page.locator(".params-card-head")).toHaveText(
    "Starts with the 1 parameter in main.nf",
  );
  await expect(page.locator(".params-card li")).toHaveText(
    "inputChannel<Sample>required",
  );
  await expect(page.getByRole("radiogroup", { name: "View mode" })).toHaveCount(
    0,
  );
  const before = await historyStatus(page);
  await create(page).click();
  await expect(page.getByRole("radio", { name: "Form" })).toBeChecked();
  await expect(badge(page)).toHaveText("Valid 2020-12");
  await expect(page.locator('[data-param="input"]')).toBeVisible();
  await expect(railItem(page, "Params")).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(JSON.parse((await schemaFile(page)) ?? "{}")).toMatchObject({
    $defs: { parameters: { required: ["input"] } },
  });
  expect((await historyStatus(page)).undoCount).toBe(before.undoCount + 1);

  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(create(page)).toBeVisible();
  await expect(badge(page)).toHaveText("Not created yet");
  await expect(railItem(page, "Params, not created yet")).toBeVisible();
  await expect(title(page)).toBeFocused();
  expect(await schemaFile(page)).toBeUndefined();
  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
});

test("F-720 step 2 FI-10: with no params the page says so and still creates the schema", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  // an empty entry workflow draws nothing to wait for
  await page.goto("./");
  await openProject(page, [{ path: "main.nf", text: "workflow {\n}\n" }]);
  await openPage(page, "Params, not created yet");
  await expect(page.locator(".params-card")).toHaveText(
    "main.nf declares no parameters yet. The schema starts empty.",
  );
  await create(page).click();
  await expect(page.locator(".schema-count")).toHaveText(
    "0 parameters in 0 groups. Drag rows to reorder them.",
  );
  expect(await schemaFile(page)).toBeDefined();
});

test("F-720 QA-10: in Split at 1024 px a parameter row is narrow and nothing in it is cut off", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.setViewportSize({ width: 1024, height: 700 });
  await start(page, readProject(TEMPLATE));
  await openPage(page, "Params");
  await page.getByRole("radio", { name: "Split" }).click();
  const form = page.locator('[data-schema-state="ready"]');
  await form.getByRole("button", { name: "Add parameter" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill(LONG_NAME);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const row = form.locator(`[data-param="${LONG_NAME}"]`);
  await expect(row).toBeVisible();
  // a new parameter's row is open
  await row.getByLabel("Default").fill("GRCh38-with-alternate-contigs");
  await row.getByLabel("Default").press("Enter");
  await row.getByRole("button", { name: `Details of ${LONG_NAME}` }).click();
  await expect(row.locator(".schema-row-default")).toHaveText(
    "GRCh38-with-alternate-contigs",
  );
  const clipped = await form.evaluate((el) =>
    [
      ...el.querySelectorAll<HTMLElement>(
        ".schema-row-head, .schema-row-head *",
      ),
    ]
      .filter((e) => !e.closest(".visually-hidden, .tooltip-anchor, button"))
      .filter((e) => {
        const box = e.getBoundingClientRect();
        const card = e.closest(".schema-group") as Element;
        return (
          (e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0) ||
          box.right > card.getBoundingClientRect().right + 1
        );
      })
      .map((e) => `${e.className}: ${e.textContent}`),
  );
  expect(clipped).toEqual([]);
});

const CONFIG_CASE = join(REPO_ROOT, "tools/oracle/cases/f601-unknown");

const configFiles = (page: Page) =>
  page.getByRole("navigation", { name: "Config files" });

test("F-720 FI-01 FI-05: several config files are listed root first; an include opens on the page; a missing root offers Create, one undo step", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const watch = await watchForCspViolations(page);
  await start(page, readProject(CONFIG_CASE));
  await openPage(page, "Config");
  await expect(title(page)).toHaveText("Configuration");
  await expect(configFiles(page).getByRole("button")).toHaveText([
    "nextflow.config",
    "conf/extra.config",
  ]);
  await page.getByRole("button", { name: "Open conf/extra.config" }).click();
  await expect(page.locator(".page-path")).toHaveText("conf/extra.config");
  await expect(page.locator('[data-config-state="ready"]')).toBeVisible();
  await expect(
    page.getByRole("complementary", { name: "Details" }),
  ).toHaveCount(1);
  await expectNoAxeViolations(page, "the Configuration page with a list");

  await start(
    page,
    readProject(CONFIG_CASE).filter((f) => f.path !== "nextflow.config"),
  );
  await openPage(page, "Config");
  await expect(badge(page)).toHaveText("Not created yet");
  const createRoot = page.getByRole("button", {
    name: "Create nextflow.config",
  });
  await expectNoAxeViolations(page, "the Configuration page without a root");
  const before = await historyStatus(page);
  await createRoot.click();
  await expect(page.getByRole("radio", { name: "Form" })).toBeChecked();
  await expect(title(page)).toBeFocused();
  expect(
    (await engineFiles(page, ["nextflow.config"]))["nextflow.config"],
  ).toBe("");
  expect((await historyStatus(page)).undoCount).toBe(before.undoCount + 1);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(createRoot).toBeVisible();
  expect(await engineFiles(page, ["nextflow.config"])).toEqual({});
  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
});

test("F-720 QA-10: in Split at 1024 px with a list of config files, the form's fields stay usable and nothing is cut off", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.setViewportSize({ width: 1024, height: 700 });
  await start(
    page,
    readProject(join(REPO_ROOT, "tools/oracle/cases/f601-forms-after")).concat({
      path: "conf/base.config",
      text: "process {\n    cpus = 2\n}\n",
    }),
  );
  await openPage(page, "Config");
  await page.getByRole("radio", { name: "Split" }).click();
  const form = page.locator('[data-config-state="ready"]');
  await expect(form.locator('[data-option="description"] input')).toBeVisible();
  const problems = await form.evaluate((el) => {
    const right = el.getBoundingClientRect().left + el.clientWidth;
    const narrow = [...el.querySelectorAll("input")]
      .filter((i) => i.type === "text" && i.getBoundingClientRect().width < 80)
      .map((i) => `narrow: ${i.value}`);
    const past = [...el.querySelectorAll("button, input, label")]
      .filter((e) => e.getBoundingClientRect().right > right + 1)
      .map((e) => `past the edge: ${e.textContent}`);
    return [...narrow, ...past];
  });
  expect(problems).toEqual([]);
});
