// The editor pages (F-720, ADR 0132): a page whose file is missing creates it, and one undo takes it away again.
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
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
