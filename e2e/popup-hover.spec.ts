import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { layoutSettled } from "./canvas.ts";
import { radio } from "./code-view.ts";
import { watchForCspViolations } from "./csp.ts";
import { openStoredFixture } from "./history.ts";
import {
  hoverWord,
  openCodeTab,
  openPopupByDoubleClick,
  popup,
  wordPoint,
} from "./popup.ts";

const TEMPLATE = join(
  REPO_ROOT,
  "packages/lang-2610/templates/samplesheet-multiqc",
);
const FASTQC_NODE = "main.nf#/fastqc";
const MULTIQC_NODE = "main.nf#/multiqc_report";

test("F-317 step 1 UX-43: hovering `tag` in FASTQC's Code tab shows its description and signature", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openStoredFixture(page, "hover-tag", TEMPLATE);
  await openPopupByDoubleClick(page, FASTQC_NODE);
  await openCodeTab(page);
  const hover = await hoverWord(page, popup(page), "tag");
  await expect(hover).toContainText("tag(");
  await expect(hover).toContainText("tag directive allows you to associate");
});

test("F-317 step 2 UX-43: `file` and `Path` in MULTIQC's Code tab, and `flatMap` in main.nf's Code view, show their entries", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openStoredFixture(page, "hover-entries", TEMPLATE);
  await openPopupByDoubleClick(page, MULTIQC_NODE);
  await openCodeTab(page);
  const dialog = popup(page);
  await expect(await hoverWord(page, dialog, "file")).toContainText("file(");
  await expect(await hoverWord(page, dialog, "Path")).toContainText(
    "A Path is a handle for hierarchical paths",
  );
  // the first Escape hides the hover, the next closes the unedited popup
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await layoutSettled(page);
  await radio(page, "Code").click();
  const editor = page.locator(".monaco-editor").first();
  await expect(await hoverWord(page, editor, "flatMap")).toContainText(
    "flatMap(",
  );
});

test("F-317 step 3 QA-11 UX-43: with the cursor on `tag`, Ctrl+K Ctrl+I shows the hover; Esc hides it and the popup stays open", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openStoredFixture(page, "hover-keys", TEMPLATE);
  await openPopupByDoubleClick(page, FASTQC_NODE);
  await openCodeTab(page);
  const dialog = popup(page);
  const { x, y } = await wordPoint(dialog, "tag");
  await page.mouse.click(x, y);
  await page.mouse.move(0, 0);
  const hover = dialog.locator(".monaco-hover:not(.hidden)").first();
  await expect(hover).toBeHidden();
  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.press("ControlOrMeta+i");
  await expect(hover).toContainText("tag(");
  // inside the modal's top layer: the widget is what sits at its own centre
  const onTop = await hover.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(
      r.left + r.width / 2,
      r.top + r.height / 2,
    );
    return hit !== null && el.contains(hit);
  });
  expect(onTop).toBe(true);
  await page.keyboard.press("Escape");
  await expect(hover).toBeHidden();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("F-317 QA-30: hover logs no CSP violation and no console error", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const watch = await watchForCspViolations(page);
  await openStoredFixture(page, "hover-csp", TEMPLATE);
  await openPopupByDoubleClick(page, FASTQC_NODE);
  await openCodeTab(page);
  await expect(await hoverWord(page, popup(page), "tag")).toContainText("tag(");
  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
});
