import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { node } from "./canvas.ts";
import { watchForCspViolations } from "./csp.ts";
import { historyStatus, openStoredFixture, storedFiles } from "./history.ts";
import {
  CONFIGURE_START,
  declarationOf,
  GREET_NODE,
  openCodeTab,
  openPopupByDoubleClick,
  popup,
  typeInPopupEditor,
} from "./popup.ts";

const MODULE = "modules/local/greet/main.nf";
const original = declarationOf(
  readFileSync(join(CONFIGURE_START, MODULE), "utf8"),
);

async function start(page: Page, name: string): Promise<void> {
  await openStoredFixture(page, name, CONFIGURE_START);
  await expect(node(page, GREET_NODE)).toBeVisible();
  await openPopupByDoubleClick(page, GREET_NODE);
  await openCodeTab(page);
}

const line = (page: Page) => popup(page).locator(".code-tab-problem");
const squiggles = (page: Page) =>
  popup(page).locator(
    ".monaco-editor .squiggly-error, .monaco-editor .squiggly-warning",
  );

test("F-321 step 1 UX-43: an unknown name in the Code tab shows a marker and the problem line without touching the project", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const watch = await watchForCspViolations(page);
  await start(page, "popup-lints-unknown");
  const files = await storedFiles(page);
  const history = await historyStatus(page);
  await typeInPopupEditor(page, original.replace("${name}", "${nam}"));
  await expect(line(page)).toHaveText(/^Line \d+: `nam` is not defined/);
  await expect(squiggles(page).first()).toBeVisible();
  await expect(
    popup(page).getByRole("button", { name: "Apply" }),
  ).toBeEnabled();
  expect(await storedFiles(page)).toEqual(files);
  expect(await historyStatus(page)).toEqual(history);
  // F-321 step 3 ADR-0043: back to valid code, the markers and the line clear
  await page.keyboard.press("ControlOrMeta+z");
  await expect(line(page)).toHaveText("");
  await expect(squiggles(page)).toHaveCount(0);
  // F-321 QA-30
  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
});

test("F-321 step 2 UX-43 ADR-0069: a type change names the call site it would break, and Apply applies it as written in one step", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await start(page, "popup-lints-call");
  const before = await historyStatus(page);
  const changed = original.replace("name: String", "name: Integer");
  await typeInPopupEditor(page, changed);
  await expect(line(page)).toHaveText(
    /^Apply would break the call in main\.nf, line 6: /,
  );
  const apply = popup(page).getByRole("button", { name: "Apply" });
  await expect(apply).toBeEnabled();
  await apply.click();
  await expect(popup(page)).toHaveCount(0);
  const after = await historyStatus(page);
  expect(after.undoCount).toBe(before.undoCount + 1);
  expect((await storedFiles(page))[MODULE]).toContain("name: Integer");
});
