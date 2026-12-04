import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { canvasReady, layoutSettled, node, openProject } from "./canvas.ts";
import { projectFile } from "./config.ts";
import { watchForCspViolations } from "./csp.ts";
import { readProject } from "./engine.ts";
import { historyStatus, openStoredFixture } from "./history.ts";
import { openPathInUi } from "./markdown.ts";
import { openPopupByDoubleClick } from "./popup.ts";
import { NARROW, resize, WIDE } from "./read-only.ts";

const CASES = join(REPO_ROOT, "tools/oracle/cases");
const START = join(CASES, "f604-start");
const INPUTS = join(CASES, "f604-inputs");
const UPDATED = join(CASES, "f604-updated");
const META = "modules/local/legacy_count/meta.yml";
const COUNT_NODE = "main.nf#/legacy_out";

const fileOf = (dir: string, path: string): string =>
  readProject(dir).find((f) => f.path === path)?.text as string;

const form = (page: Page) => page.locator('[data-spec-state="ready"]');
const updateDialog = (page: Page) =>
  page.getByRole("dialog", { name: "Update meta.yml from process" });

async function openMeta(page: Page): Promise<void> {
  expect(await openPathInUi(page, META)).toBe("file");
  await expect(form(page)).toBeVisible();
}

test("F-604 step 1 FI-21 AR-21: change LEGACY_COUNT's inputs in the popup, open its meta.yml, Update from process: the YAML diff shows `name: fastq` and `name: args` added, Confirm writes f604-updated's meta.yml byte for byte, one undo restores f604-inputs", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const watch = await watchForCspViolations(page);
  await openStoredFixture(page, "module-spec-update", START);
  await expect(node(page, COUNT_NODE)).toBeVisible();
  // the F-306 step 1 edit: reads becomes fastq and an input args is added
  await openPopupByDoubleClick(page, COUNT_NODE);
  const popup = page.getByRole("dialog", { name: "Edit process LEGACY_COUNT" });
  await popup.locator('[data-field="inputs.0.components.1.arg"]').fill("fastq");
  await popup.getByRole("button", { name: "Add input", exact: true }).click();
  await popup.locator('[data-field="inputs.1.arg"]').fill("args");
  await popup.getByRole("button", { name: "Apply" }).click();
  await expect(popup).toHaveCount(0);
  await layoutSettled(page);
  expect(await projectFile(page, META)).toBe(fileOf(INPUTS, META));
  const before = await historyStatus(page);

  await openMeta(page);
  await page.getByRole("button", { name: "Update from process" }).click();
  const dialog = updateDialog(page);
  await expect(dialog).toBeVisible();
  const diff = dialog.getByTestId("spec-diff");
  await expect(diff.locator(".monaco-diff-editor")).toBeVisible();
  await expect(diff).toContainText("name: fastq");
  // Monaco draws the lines in view only: move the cursor of the changed side down to the added input
  await diff.locator(".editor.modified .view-lines").click();
  for (let i = 0; i < 12; i++) await page.keyboard.press("PageDown");
  await expect(diff.locator(".editor.modified")).toContainText("name: args");
  await expect(
    diff.locator(".editor.modified .line-insert").first(),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Confirm" }).click();
  await expect(dialog).toHaveCount(0);
  expect(await projectFile(page, META)).toBe(fileOf(UPDATED, META));
  const status = await historyStatus(page);
  expect(status.undoCount).toBe(before.undoCount + 1);
  expect(status.undo).toBe("Update meta.yml from process");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(() => projectFile(page, META)).toBe(fileOf(INPUTS, META));
  expect((await historyStatus(page)).undoCount).toBe(before.undoCount);
  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
});

test("F-604 FI-21: Update from process on an up-to-date meta.yml says so and Confirm is disabled", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.setViewportSize(WIDE);
  await page.goto("./");
  await openProject(page, readProject(START));
  await canvasReady(page);
  await openMeta(page);
  await page.getByRole("button", { name: "Update from process" }).click();
  const dialog = updateDialog(page);
  await expect(dialog).toContainText("meta.yml already matches main.nf.");
  await expect(dialog.getByRole("button", { name: "Confirm" })).toBeDisabled();
});

test("F-604 FI-20: the form shows name, description, keywords, authors, maintainers, tools, inputs and outputs; editing an input description changes one line; one undo restores", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const watch = await watchForCspViolations(page);
  await page.setViewportSize(WIDE);
  await page.goto("./");
  await openProject(page, readProject(START));
  await canvasReady(page);
  await openMeta(page);
  const ed = form(page);
  await expect(ed.getByLabel("Name", { exact: true })).toHaveValue(
    "local/legacy_count",
  );
  await expect(ed.getByLabel("Description", { exact: true })).toHaveValue(
    "Count the lines of a sample's reads",
  );
  for (const section of [
    "Keywords",
    "Authors",
    "Maintainers",
    "Tools",
    "Inputs",
    "Outputs",
    "Topics",
  ])
    await expect(ed.getByRole("region", { name: section })).toBeVisible();
  await expect(ed.getByLabel("Keywords 1")).toHaveValue("count");
  await expect(ed.getByLabel("Authors 1")).toHaveValue("@nf-builder");
  await expect(ed.getByLabel("Homepage of wc")).toHaveValue(
    "https://www.gnu.org/software/coreutils/",
  );
  const field = ed.getByLabel("Description of input 1.2 reads");
  await expect(field).toHaveValue("Reads to count");
  const original = fileOf(START, META);
  const before = await historyStatus(page);
  await field.fill("The reads to count");
  await field.blur();
  await expect
    .poll(() => projectFile(page, META))
    .toBe(
      original.replace(
        "description: Reads to count",
        "description: The reads to count",
      ),
    );
  const status = await historyStatus(page);
  expect(status.undoCount).toBe(before.undoCount + 1);
  expect(status.undo).toBe("Edit meta.yml");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(() => projectFile(page, META)).toBe(original);
  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
});

test("F-604 FI-22: a registry module's meta.yml (f504-insert-fastqc) shows the form read-only and Update from process disabled with the registry reason", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.setViewportSize(WIDE);
  await page.goto("./");
  await openProject(page, readProject(join(CASES, "f504-insert-fastqc")));
  await canvasReady(page);
  expect(await openPathInUi(page, "modules/nf-core/fastqc/meta.yml")).toBe(
    "file",
  );
  await expect(form(page)).toBeVisible();
  await expect(form(page).locator(".spec-banner")).toContainText("read-only");
  const update = page.getByRole("button", { name: "Update from process" });
  await expect(update).toBeDisabled();
  await expect(form(page)).toContainText("registry module");
  await expect(form(page).getByLabel("Name", { exact: true })).toBeDisabled();
});

test("F-604 ADR-0059: a malformed meta.yml opens; the form says it can't be edited until the YAML error is fixed; Code still edits", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.setViewportSize(WIDE);
  const files = readProject(START).map((f) =>
    f.path === META ? { ...f, text: "name: [\n" } : f,
  );
  await page.goto("./");
  await openProject(page, files);
  await canvasReady(page);
  await openMeta(page);
  await expect(form(page).locator(".spec-banner")).toContainText(
    "until you fix it in the Code tab",
  );
  await expect(
    page.getByRole("button", { name: "Update from process" }),
  ).toBeDisabled();
  await page.getByRole("radio", { name: "Code" }).click();
  await expect(page.locator(".monaco-editor").first()).toBeVisible();
});

test("F-604 F-703 UX-04: below 1024 px a meta.yml tab shows the read-only note", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.setViewportSize(WIDE);
  await page.goto("./");
  await openProject(page, readProject(START));
  await canvasReady(page);
  await openMeta(page);
  await resize(page, NARROW);
  await expect(page.locator(".read-only-file-note")).toBeVisible();
  await expect(form(page)).toHaveCount(0);
});
