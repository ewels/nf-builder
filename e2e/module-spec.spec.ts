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
  await expect(diff.locator(".unified-diff")).toBeVisible();
  await expect(diff.locator(".unified-diff-path")).toHaveText(META);
  await expect(
    diff.locator(".diff-add").filter({ hasText: "name: fastq" }).first(),
  ).toBeVisible();
  await expect(
    diff.locator(".diff-add").filter({ hasText: "name: args" }).first(),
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
  for (const section of ["Module", "Tools", "Inputs", "Outputs", "Topics"])
    await expect(ed.getByRole("region", { name: section })).toBeVisible();
  for (const group of ["Keywords", "Authors", "Maintainers"])
    await expect(ed.getByRole("group", { name: group })).toBeVisible();
  await expect(ed.getByRole("group", { name: "Keywords" })).toContainText(
    "count",
  );
  await expect(
    ed.getByRole("button", { name: "Remove count", exact: true }),
  ).toBeVisible();
  await expect(ed.getByRole("group", { name: "Authors" })).toContainText(
    "@nf-builder",
  );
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

test("F-716 step 1 FI-20 ADR-0103: in f604-inputs the meta.yml form shows the update banner with Review update, which opens the Update dialog; in f604-start there is no banner", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.setViewportSize(WIDE);
  await page.goto("./");
  await openProject(page, readProject(INPUTS));
  await canvasReady(page);
  await openMeta(page);
  const banner = form(page).locator(".notice");
  await expect(banner).toContainText(
    "Inputs and outputs differ from the process. Update them from main.nf?",
  );
  await banner.getByRole("button", { name: "Review update" }).click();
  await expect(updateDialog(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(updateDialog(page)).toHaveCount(0);

  await page.goto("./");
  await openProject(page, readProject(START));
  await canvasReady(page);
  await openMeta(page);
  await expect(form(page).locator(".notice")).toHaveCount(0);
});

test("F-716 step 1 FI-20: typing 'qc,' and 'reads' Enter adds two keywords and Backspace removes the last, each one undo step, and the YAML keywords list matches", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.setViewportSize(WIDE);
  await page.goto("./");
  await openProject(page, readProject(START));
  await canvasReady(page);
  await openMeta(page);
  const keywords = form(page).getByRole("group", { name: "Keywords" });
  const input = keywords.getByPlaceholder("Add keyword");
  const before = await historyStatus(page);
  await input.click();
  await input.pressSequentially("qc,");
  await expect(keywords).toContainText("qc");
  await input.pressSequentially("reads");
  await input.press("Enter");
  await expect(keywords).toContainText("reads");
  await expect
    .poll(async () =>
      ((await projectFile(page, META)) ?? "").includes("- reads"),
    )
    .toBe(true);
  expect((await historyStatus(page)).undoCount).toBe(before.undoCount + 2);
  await input.press("Backspace");
  await expect(keywords).not.toContainText("reads");
  await expect
    .poll(async () =>
      ((await projectFile(page, META)) ?? "").includes("- reads"),
    )
    .toBe(false);
  expect(((await projectFile(page, META)) ?? "").includes("- qc")).toBe(true);
  expect((await historyStatus(page)).undoCount).toBe(before.undoCount + 3);
});

test("F-716 step 1 FI-20: + Add tool then a name and Enter adds a tool; Remove tool removes it", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.setViewportSize(WIDE);
  await page.goto("./");
  await openProject(page, readProject(START));
  await canvasReady(page);
  await openMeta(page);
  const tools = form(page).getByRole("region", { name: "Tools" });
  await tools.getByRole("button", { name: "Add tool" }).click();
  const name = tools.getByLabel("New tool name");
  await expect(name).toBeFocused();
  await name.fill("seqkit");
  await name.press("Enter");
  await expect(tools.getByLabel("Description of seqkit")).toBeVisible();
  await expect
    .poll(async () =>
      ((await projectFile(page, META)) ?? "").includes("seqkit:"),
    )
    .toBe(true);
  await tools.getByRole("button", { name: "Remove tool seqkit" }).click();
  await expect(tools.getByLabel("Description of seqkit")).toHaveCount(0);
  await expect
    .poll(async () =>
      ((await projectFile(page, META)) ?? "").includes("seqkit:"),
    )
    .toBe(false);
});
