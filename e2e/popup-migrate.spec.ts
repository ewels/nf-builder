import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { layoutSettled, node } from "./canvas.ts";
import { watchForCspViolations } from "./csp.ts";
import { readProject } from "./engine.ts";
import {
  currentFiles,
  historyStatus,
  openStoredFixture,
  pressUndo,
} from "./history.ts";
import { openPopupByDoubleClick } from "./popup.ts";
import { engineDiagnostics } from "./problems.ts";
import { NARROW, resize, WIDE } from "./read-only.ts";

const CASES = join(REPO_ROOT, "tools/oracle/cases");
const START = join(CASES, "f306-start");
const MIGRATED = join(CASES, "f322-migrated");
const MODULE = "modules/local/legacy_count/main.nf";
/** The call's node (`legacy_out = LEGACY_COUNT(ch_reads)`, ADR 0036). */
const COUNT_NODE = "main.nf#/legacy_out";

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

const dialog = (page: Page) =>
  page.getByRole("dialog", { name: "Edit process LEGACY_COUNT" });
const migrate = (page: Page) =>
  page.getByRole("dialog", { name: "Migrate LEGACY_COUNT to typed" });

async function start(page: Page, name: string): Promise<void> {
  await openStoredFixture(page, name, START);
  await expect(node(page, COUNT_NODE)).toBeVisible();
}

test("F-322 step 2 UX-45 LA-14: Migrate to typed on LEGACY_COUNT shows the diff, Confirm applies it as one undo step to f322-migrated, and one undo restores f306-start", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const watch = await watchForCspViolations(page);
  await start(page, "popup-migrate");
  expect(await scripts(page)).toEqual(scriptsOf(START));
  const before = await historyStatus(page);
  await openPopupByDoubleClick(page, COUNT_NODE);
  await expect(dialog(page)).toBeVisible();
  await dialog(page).getByRole("button", { name: "Migrate to typed" }).click();
  const form = migrate(page);
  await expect(form).toBeVisible();
  // the types: reads is a path and starts as Path; meta is a val and has none yet
  await expect(form.getByLabel("Type of reads")).toHaveValue("Path");
  const confirm = form.getByRole("button", { name: "Confirm" });
  await expect(confirm).toBeDisabled();
  await form.getByLabel("Type of meta").fill("Map");
  await expect(confirm).toBeEnabled();
  // the diff shows both texts
  const diff = form.getByTestId("migrate-diff");
  await expect(diff).toContainText("tuple val(meta), path(reads)");
  await expect(diff).toContainText("tuple(meta: Map, reads: Path)");
  await expect(form).toContainText("main.nf (2 reads)");
  // each side's input keeps its name when the diff turns inline and back at 900 px (QA-10)
  const label = "Legacy and typed code of LEGACY_COUNT";
  for (const width of [700, 920, 700, 920]) {
    await diff.evaluate((el, w) => {
      (el as HTMLElement).style.width = `${w}px`;
    }, width);
    await expect(diff.locator(".monaco-diff-editor.side-by-side")).toHaveCount(
      width > 900 ? 1 : 0,
    );
    for (const [side, name] of [
      ["original", `${label}, before`],
      ["modified", `${label}, after`],
    ])
      await expect(
        diff.locator(`.${side}-in-monaco-diff-editor .native-edit-context`),
      ).toHaveAttribute("aria-label", new RegExp(`^${name}`));
  }
  await diff.evaluate((el) => {
    (el as HTMLElement).style.width = "";
  });
  await confirm.click();
  await expect(form).toHaveCount(0);
  await expect(dialog(page)).toHaveCount(0);
  await layoutSettled(page);
  const status = await historyStatus(page);
  expect(status.undoCount).toBe(before.undoCount + 1);
  expect(status.undo).toBe("Migrate LEGACY_COUNT to typed");
  expect(await scripts(page)).toEqual(scriptsOf(MIGRATED));
  const problems = (await engineDiagnostics(page)).filter(
    (d) =>
      (d.path === MODULE || d.path === "main.nf") &&
      (d.severity === "error" || d.severity === "warning"),
  );
  expect(problems.map((d) => `${d.severity}:${d.code}`)).toEqual([]);
  await pressUndo(page);
  await expect.poll(() => scripts(page)).toEqual(scriptsOf(START));
  expect((await historyStatus(page)).undoCount).toBe(before.undoCount);
  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
});

test("F-322 step 3 UX-45: Cancel in the dialog leaves the stored files and the history as they were, and in read-only mode the button is not rendered", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.setViewportSize(WIDE);
  await start(page, "popup-migrate-cancel");
  const files = await scripts(page);
  const before = await historyStatus(page);
  await openPopupByDoubleClick(page, COUNT_NODE);
  await dialog(page).getByRole("button", { name: "Migrate to typed" }).click();
  await migrate(page).getByLabel("Type of meta").fill("Map");
  await migrate(page).getByRole("button", { name: "Cancel" }).click();
  await expect(migrate(page)).toHaveCount(0);
  // the popup is still there, untouched
  await expect(dialog(page)).toBeVisible();
  expect(await scripts(page)).toEqual(files);
  expect(await historyStatus(page)).toEqual(before);
  expect((await scripts(page))[MODULE]).not.toContain("enable.types");
  // read-only mode: the popup closes and no migration is offered
  await resize(page, NARROW);
  await expect(
    page.getByRole("button", { name: "Migrate to typed" }),
  ).toHaveCount(0);
  await node(page, COUNT_NODE).locator(".canvas-node-title").first().dblclick();
  await expect(dialog(page)).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Migrate to typed" }),
  ).toHaveCount(0);
  expect(await scripts(page)).toEqual(files);
});

test("F-322 QA-30: the migration dialog raises no CSP violation or console error", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const watch = await watchForCspViolations(page);
  await start(page, "popup-migrate-csp");
  await openPopupByDoubleClick(page, COUNT_NODE);
  await dialog(page).getByRole("button", { name: "Migrate to typed" }).click();
  await expect(
    migrate(page).getByTestId("migrate-diff").locator(".monaco-diff-editor"),
  ).toBeVisible();
  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
});
