// Samplesheet schemas in row mode (F-603, FI-13): a field added to the record offers the matching column, and a column
// type edited in the form puts a diagnostic with a fix on the record. The start tree is the Samplesheet to MultiQC
// template and the result of step 1 is oracle case f603-column-added.
import { join } from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { layoutSettled } from "./canvas.ts";
import { insertAfterLine, radio } from "./code-view.ts";
import { chooseOption } from "./controls.ts";
import { watchForCspViolations } from "./csp.ts";
import { readProject } from "./engine.ts";
import { expandPath, showFiles, treeRow } from "./files.ts";
import { engineFiles, historyStatus, openStoredFixture } from "./history.ts";
import {
  engineDiagnostics,
  problemRow,
  problemsReady,
  statusCount,
} from "./problems.ts";
import { NARROW, resize, WIDE } from "./read-only.ts";

const TEMPLATE = join(
  REPO_ROOT,
  "packages/lang-2610/templates/samplesheet-multiqc",
);
const ADDED = join(REPO_ROOT, "tools/oracle/cases/f603-column-added");
const SHEET = "assets/schema_input.json";

const textsOf = (dir: string): Record<string, string> =>
  Object.fromEntries(readProject(dir).map((f) => [f.path, f.text]));

const filesOf = (page: Page, dir: string): Promise<Record<string, string>> =>
  engineFiles(page, Object.keys(textsOf(dir)));

const codes = async (page: Page): Promise<string[]> =>
  (await engineDiagnostics(page)).map((d) => d.code);

const sheetPane = (page: Page): Locator =>
  page.getByRole("region", { name: `Schema form of ${SHEET}` });
const column = (page: Page, name: string): Locator =>
  sheetPane(page).locator(`[data-param="${name}"]`);

async function openSheetPage(page: Page): Promise<void> {
  await showFiles(page);
  await expandPath(page, SHEET);
  await treeRow(page, SHEET).click();
  await expect(page.locator('[data-schema-state="ready"]')).toBeVisible();
}

/** Applies the quick fix of the first problem with `code` in the problems panel. */
async function applyFix(page: Page, code: string): Promise<void> {
  await expect(problemsReady(page)).toBeVisible();
  await statusCount(page, "problems").click();
  const row = problemRow(page, code);
  await expect(row).toHaveCount(1);
  await row.locator(".problem-fix").click();
}

test("F-603 step 1: adding a field to the Sample record offers the matching samplesheet column; the fix writes oracle case f603-column-added in one undo step", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const watch = await watchForCspViolations(page);
  await openStoredFixture(page, "sheet-step-1", TEMPLATE);
  expect(await filesOf(page, TEMPLATE)).toEqual(textsOf(TEMPLATE));
  expect(
    (await codes(page)).filter((c) => c.startsWith("samplesheet-")),
  ).toEqual([]);

  const main = textsOf(TEMPLATE)["main.nf"] as string;
  const line = main.split("\n").indexOf("    fastq_2: Path?") + 1;
  await radio(page, "Code").click();
  await expect(page.locator(".monaco-editor")).toContainText("record Sample");
  await insertAfterLine(page, line, "strandedness: String?");
  await expect
    .poll(async () =>
      (await engineDiagnostics(page)).find(
        (d) => d.code === "samplesheet-missing-column",
      ),
    )
    .toMatchObject({
      path: "main.nf",
      severity: "warning",
      fix: { title: "Add column `strandedness` to assets/schema_input.json" },
    });
  const before = await historyStatus(page);
  await applyFix(page, "samplesheet-missing-column");
  await expect
    .poll(() => codes(page))
    .not.toContain("samplesheet-missing-column");
  expect(await filesOf(page, ADDED)).toEqual(textsOf(ADDED));
  expect(
    (await engineDiagnostics(page)).filter((d) => d.severity !== "suggestion"),
  ).toEqual([]);
  // the fix is its own undo step: one undo takes the column out and leaves the field
  expect((await historyStatus(page)).undoCount).toBe(before.undoCount + 1);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect
    .poll(async () => (await filesOf(page, TEMPLATE))[SHEET])
    .toBe(textsOf(TEMPLATE)[SHEET]);
  expect((await filesOf(page, ADDED))["main.nf"]).toBe(
    textsOf(ADDED)["main.nf"],
  );
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect
    .poll(async () => (await filesOf(page, ADDED))[SHEET])
    .toBe(textsOf(ADDED)[SHEET]);

  // back to Graph, so the next page opens in its own default (ADR-0127)
  await radio(page, "Graph").click();
  // the samplesheet schema opens in the form, in rows mode, with the new column optional
  await openSheetPage(page);
  await expect(
    page.getByRole("combobox", { name: "Checks the file given to" }),
  ).toHaveText("--input");
  await expect(sheetPane(page).locator(".sheet-status")).toHaveText(
    "Matches record Sample",
  );
  await expect(sheetPane(page).locator("[data-param]")).toHaveText([
    /id/,
    /fastq_1/,
    /fastq_2/,
    /strandedness/,
  ]);
  // the Required cell of the columns table (F-715)
  await expect(column(page, "id").locator('[data-col="required"]')).toHaveText(
    "Yes",
  );
  await expect(
    column(page, "strandedness").locator('[data-col="required"]'),
  ).toHaveText("No");
  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
});

test("F-603 FI-13: editing a column type in row mode puts samplesheet-column-type on the record field, and its fix retypes it", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const watch = await watchForCspViolations(page);
  await openStoredFixture(page, "sheet-fi-13", TEMPLATE);
  await openSheetPage(page);
  await column(page, "id").locator(".schema-row-toggle").click();
  await chooseOption(
    column(page, "id")
      .getByRole("group", { name: "Edit id" })
      .getByLabel("Type", { exact: true }),
    "integer",
  );
  await expect
    .poll(async () =>
      (await engineDiagnostics(page)).find(
        (d) => d.code === "samplesheet-column-type",
      ),
    )
    .toMatchObject({
      path: "main.nf",
      severity: "warning",
      fix: { title: "Change `id` to Integer" },
    });
  await applyFix(page, "samplesheet-column-type");
  await expect.poll(() => codes(page)).not.toContain("samplesheet-column-type");
  const files = await engineFiles(page, ["main.nf"]);
  expect(files["main.nf"]).toBe(
    (textsOf(TEMPLATE)["main.nf"] as string).replace(
      "id: String",
      "id: Integer",
    ),
  );
  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
});

test("F-603 F-703 UX-04: below 1024 px the Samplesheets page gives way to Workflow, and the form is back when the window widens", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.setViewportSize(WIDE);
  await openStoredFixture(page, "sheet-narrow", TEMPLATE);
  await layoutSettled(page);
  await openSheetPage(page);
  await expect(column(page, "id")).toBeVisible();
  await resize(page, NARROW);
  await expect(page.getByRole("main", { name: "Samplesheets" })).toHaveCount(0);
  await expect(
    page.getByRole("main", { name: "Canvas and editor" }),
  ).toBeVisible();
  await expect(page.locator(".schema-pane")).toHaveCount(0);
  await resize(page, WIDE);
  await expect(column(page, "id")).toBeVisible();
});
