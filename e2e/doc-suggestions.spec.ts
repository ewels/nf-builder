import { expect, type Page, test } from "@playwright/test";
import { canvasReady, layoutSettled, node } from "./canvas.ts";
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
