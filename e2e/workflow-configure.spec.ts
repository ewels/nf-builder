import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { canvasReady, layoutSettled, node, selectNode } from "./canvas.ts";
import { watchForCspViolations } from "./csp.ts";
import { readProject } from "./engine.ts";
import {
  currentFiles,
  historyStatus,
  openStoredFixture,
  pressUndo,
} from "./history.ts";
import { NARROW, resize, visibleControls } from "./read-only.ts";
import {
  ALIGNED,
  MAPPED,
  openAlignFixture,
  tabNamed,
} from "./workflow-tabs.ts";

const CASES = join(REPO_ROOT, "tools/oracle/cases");
const START = join(CASES, "f316-start");

/** The Nextflow files of a fixture directory. */
const scriptsOf = (dir: string): Record<string, string> =>
  Object.fromEntries(
    readProject(dir)
      .filter((f) => f.path.endsWith(".nf"))
      .map((f) => [f.path, f.text]),
  );
/** The project's Nextflow files now: opening a tab lays its workflow out, which writes the sidecar but isn't an edit. */
const scripts = async (page: Page) =>
  Object.fromEntries(
    Object.entries(await currentFiles(page)).filter(([p]) => p.endsWith(".nf")),
  );

const dialog = (page: Page, name: string) =>
  page.getByRole("dialog", { name: `Edit workflow ${name}` });
const headerEdit = (page: Page) =>
  page.locator('.details-header [data-action="edit"]');

test("F-316 step 1 UX-51 AR-23: removing take index from ALIGN in the popup drops both arguments in main.nf; the files equal f307-workflow-tabs and one undo restores f316-start", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const watch = await watchForCspViolations(page);
  await openStoredFixture(page, "wf-configure-take", START);
  const before = await historyStatus(page);
  await selectNode(page, ALIGNED);
  await headerEdit(page).click();
  const form = dialog(page, "ALIGN");
  await expect(form).toBeVisible();
  await form.getByRole("button", { name: "Remove take index" }).click();
  await form.getByRole("button", { name: "Apply" }).click();
  await expect(form).toHaveCount(0);
  await layoutSettled(page);
  expect(await scripts(page)).toEqual(
    scriptsOf(join(CASES, "f307-workflow-tabs")),
  );
  const status = await historyStatus(page);
  expect(status.undoCount).toBe(before.undoCount + 1);
  expect(status.undo).toBe("Edit workflow ALIGN");
  await pressUndo(page);
  await expect.poll(() => scripts(page)).toEqual(scriptsOf(START));
  expect((await historyStatus(page)).undoCount).toBe(before.undoCount);
  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
});

test("F-316 step 2 UX-51: renaming SORT's emit sorted to upper in the popup follows into ALIGN's read, as one undo step", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openAlignFixture(page, "wf-configure-emit");
  const start = await scripts(page);
  const before = await historyStatus(page);
  await node(page, ALIGNED).locator(".canvas-node-title").first().dblclick();
  await expect(tabNamed(page, "ALIGN")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await canvasReady(page);
  const sort = page
    .locator(".react-flow__node")
    .filter({ hasText: "SORT" })
    .first();
  await sort.locator(".canvas-node-title").first().click();
  await headerEdit(page).click();
  const form = dialog(page, "SORT");
  await expect(form).toBeVisible();
  await form.locator('[data-field="emits.0.name"]').fill("upper");
  await form.getByRole("button", { name: "Apply" }).click();
  await expect(form).toHaveCount(0);
  await layoutSettled(page);
  expect(await scripts(page)).toEqual(
    scriptsOf(join(CASES, "f316-rename-emit")),
  );
  expect((await historyStatus(page)).undoCount).toBe(before.undoCount + 1);
  await pressUndo(page);
  await expect.poll(() => scripts(page)).toEqual(start);
});

test("F-316 step 3 UX-46 UX-32: the details header's Edit on ALIGN opens 'Edit workflow ALIGN' with a row per take and emit, each with a Description field", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openAlignFixture(page, "wf-configure-open");
  await selectNode(page, ALIGNED);
  await expect(headerEdit(page)).toBeEnabled();
  await headerEdit(page).click();
  const form = dialog(page, "ALIGN");
  await expect(form).toBeVisible();
  await expect(
    form.locator('[data-field^="takes."][data-field$=".name"]'),
  ).toHaveCount(1);
  await expect(
    form.locator('[data-field^="emits."][data-field$=".name"]'),
  ).toHaveCount(1);
  await expect(
    form.locator('[data-field="takes.0.description"]'),
  ).toBeVisible();
  await expect(
    form.locator('[data-field="emits.0.description"]'),
  ).toBeVisible();
  // the emit's value is shown, not edited
  await expect(form.locator('[data-field="emits.0.value"]')).toHaveText(
    "sorted",
  );
  await page.keyboard.press("Escape");
  await expect(form).toHaveCount(0);
  // the summary of the workflow's own tab has Edit workflow… too
  await node(page, ALIGNED).locator(".canvas-node-title").first().dblclick();
  await canvasReady(page);
  await page.getByRole("button", { name: "Edit workflow…" }).click();
  await expect(dialog(page, "ALIGN")).toBeVisible();
});

test("F-316 ADR-0056: read-only renders no Edit and no Edit workflow…", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openAlignFixture(page, "wf-configure-readonly");
  await resize(page, NARROW);
  await canvasReady(page);
  await selectNode(page, ALIGNED);
  await expect(headerEdit(page)).toHaveCount(0);
  await node(page, ALIGNED).locator(".canvas-node-title").first().dblclick();
  await expect(tabNamed(page, "ALIGN")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(
    page.getByRole("button", { name: "Edit workflow…" }),
  ).toHaveCount(0);
  const controls = await visibleControls(page);
  expect(controls.filter((c) => /^Edit\b/.test(c))).toEqual([]);
});

test("F-316 UX-32: Edit on the aliased call MAP opens the form of the declared workflow ALIGN", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openAlignFixture(page, "wf-configure-alias");
  await selectNode(page, MAPPED);
  await expect(headerEdit(page)).toBeEnabled();
  await headerEdit(page).click();
  await expect(dialog(page, "ALIGN")).toBeVisible();
});
