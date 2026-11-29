import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { canvasReady, layoutSettled, node } from "./canvas.ts";
import { openStoredFixture } from "./history.ts";
import { addStatus, paletteItem } from "./palette-add.ts";
import { popup } from "./popup.ts";
import {
  problemRow,
  problemsPanel,
  problemsReady,
  statusCount,
} from "./problems.ts";
import { createProjectInUi, switcher } from "./projects.ts";

const PROCESS = "main.nf#/NEW_PROCESS@1";

/** A new stored project from the blank template, its canvas drawn and settled. */
async function blank(page: Page, name: string): Promise<void> {
  await page.goto("./");
  await expect(switcher(page)).toBeEnabled();
  await createProjectInUi(page, name);
  await canvasReady(page);
  await layoutSettled(page);
}

test("F-312 step 1 LA-54 UX-46: a fresh palette process shows a documentation suggestion; Describe… opens its description field, and filling it clears the suggestion", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await blank(page, "doc-suggestions");
  await expect(statusCount(page, "suggestions")).toHaveAccessibleName(
    "No suggestions",
  );
  await paletteItem(page, "Process").focus();
  await page.keyboard.press("Enter");
  await expect(node(page, PROCESS)).toBeVisible();
  await expect(addStatus(page)).toBeVisible();
  await layoutSettled(page);
  await expect(problemsReady(page)).toBeVisible();
  await expect(statusCount(page, "suggestions")).toHaveAccessibleName(
    "1 suggestion",
  );
  await statusCount(page, "suggestions").click();
  const row = problemRow(page, "undocumented-process");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("NEW_PROCESS");
  await row.getByRole("button", { name: "Describe…" }).click();
  const dialog = popup(page);
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('[data-field="description"]')).toBeFocused();
  await dialog
    .locator('[data-field="description"]')
    .fill("Does what this process is for.");
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(problemRow(page, "undocumented-process")).toHaveCount(0);
  await expect(problemsPanel(page)).toContainText("No suggestions");
});

test("F-312 F-316 LA-54 UX-46: a named workflow's suggestions open its popup, first on the description and then on the take row's description", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openStoredFixture(
    page,
    "doc-workflow",
    join(REPO_ROOT, "tools/oracle/cases/f316-start"),
  );
  await expect(problemsReady(page)).toBeVisible();
  await statusCount(page, "suggestions").click();
  const dialog = page.getByRole("dialog", { name: "Edit workflow ALIGN" });
  const workflow = problemRow(page, "undocumented-workflow").filter({
    hasText: "ALIGN",
  });
  await workflow.getByRole("button", { name: "Describe…" }).click();
  await expect(dialog.locator('[data-field="description"]')).toBeFocused();
  await dialog.locator('[data-field="description"]').fill("Aligns reads.");
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(dialog).toHaveCount(0);
  const take = problemRow(page, "undocumented-port").filter({
    hasText: "of workflow `ALIGN`",
  });
  await expect(take.first()).toBeVisible();
  await take.first().getByRole("button", { name: "Describe…" }).click();
  await expect(
    dialog.locator('[data-field="takes.0.description"]'),
  ).toBeFocused();
});
