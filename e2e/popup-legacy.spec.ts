import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { layoutSettled, node } from "./canvas.ts";
import { expectSelected } from "./controls.ts";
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

const CASES = join(REPO_ROOT, "tools/oracle/cases");
const START = join(CASES, "f306-start");
const INPUTS = join(CASES, "f306-legacy-inputs");
const OPTIONS = join(CASES, "f306-legacy-options");
/** The call's node (`legacy_out = LEGACY_COUNT(ch_reads)`, ADR 0036). */
const COUNT_NODE = "main.nf#/legacy_out";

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
const codes = async (page: Page) =>
  (await engineDiagnostics(page)).map((d) => d.code).sort();

const dialog = (page: Page) =>
  page.getByRole("dialog", { name: "Edit process LEGACY_COUNT" });

async function start(page: Page, name: string): Promise<void> {
  await openStoredFixture(page, name, START);
  await expect(node(page, COUNT_NODE)).toBeVisible();
}

test("F-306 step 1 LA-10 UX-41: editing LEGACY_COUNT's inputs in the popup keeps the file legacy and lint-clean; the files equal f306-legacy-inputs and one undo restores f306-start", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const watch = await watchForCspViolations(page);
  await start(page, "popup-legacy-inputs");
  expect(await scripts(page)).toEqual(scriptsOf(START));
  const problems = await codes(page);
  const before = await historyStatus(page);
  await openPopupByDoubleClick(page, COUNT_NODE);
  const form = dialog(page);
  await expect(form).toBeVisible();
  // the tuple is one line with a row per component; the legacy form has no Stage or Topics sections
  await expectSelected(
    form.locator('[data-field="inputs.0.qualifier"]'),
    "tuple",
  );
  await expect(
    form.getByRole("heading", { name: "Stage", exact: true }),
  ).toHaveCount(0);
  await form.locator('[data-field="inputs.0.components.1.arg"]').fill("fastq");
  await form.getByRole("button", { name: "Add input", exact: true }).click();
  await form.locator('[data-field="inputs.1.arg"]').fill("args");
  await form.getByRole("button", { name: "Apply" }).click();
  await expect(form).toHaveCount(0);
  await layoutSettled(page);
  const status = await historyStatus(page);
  expect(status.undoCount).toBe(before.undoCount + 1);
  expect(status.undo).toBe("Edit process LEGACY_COUNT");
  const files = await scripts(page);
  expect(files).toEqual(scriptsOf(INPUTS));
  expect(files["modules/local/legacy_count/main.nf"]).not.toContain(
    "enable.types",
  );
  // the call passes null for the new input, and the problems are the ones the start had
  expect(files["main.nf"]).toContain("LEGACY_COUNT(ch_reads, null)");
  expect(await codes(page)).toEqual(problems);
  await pressUndo(page);
  await expect.poll(() => scripts(page)).toEqual(scriptsOf(START));
  expect((await historyStatus(page)).undoCount).toBe(before.undoCount);
  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
});

test("F-306 step 2 UX-45 ADR-0007: after editing every section and Apply, no file gained nextflow.enable.types and no Migrate action is offered", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await start(page, "popup-legacy-sections");
  await openPopupByDoubleClick(page, COUNT_NODE);
  const form = dialog(page);
  await expect(form).toBeVisible();
  await form
    .locator('[data-field="description"]')
    .fill("Counts the lines of the reads.");
  await form
    .locator('[data-field="inputs.0.components.1.options"]')
    .fill("arity: '1', stageAs: 'reads*'");
  await form.getByRole("button", { name: "Add output", exact: true }).click();
  await form.locator('[data-field="outputs.2.arg"]').fill("'log.txt'");
  await form.locator('[data-field="outputs.2.emit"]').fill("log");
  await form.locator('[data-field="outputs.2.optional"]').check();
  await form
    .locator('[data-field="outputs.2.description"]')
    .fill("The log, when there is one.");
  await form
    .getByRole("button", { name: "Add directive", exact: true })
    .click();
  await form.getByRole("combobox", { name: "Add a directive" }).fill("cpus");
  await form
    .getByRole("option")
    .filter({ has: page.locator(".directive-name", { hasText: /^cpus$/ }) })
    .click();
  await expect(form.locator('[data-field="directives.1.args"]')).toHaveValue(
    "1",
  );
  await form.locator('[data-field="directives.1.args"]').fill("2");
  await expect(form.getByText(/migrate/i)).toHaveCount(0);
  await form.getByRole("button", { name: "Apply" }).click();
  await expect(form).toHaveCount(0);
  await layoutSettled(page);
  const files = await scripts(page);
  expect(files).toEqual(scriptsOf(OPTIONS));
  for (const text of Object.values(files)) {
    if (text.includes("process LEGACY_COUNT"))
      expect(text).not.toContain("enable.types");
  }
  // the node is still a legacy process: its popup is still the legacy form
  await openPopupByDoubleClick(page, COUNT_NODE);
  await expectSelected(
    dialog(page).locator('[data-field="inputs.0.qualifier"]'),
    "tuple",
  );
});
