// F-701: keyboard coverage and accessibility (UX-70, QA-11, ADR 0105).
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { layoutSettled, node, selectNode, viewportZoom } from "./canvas.ts";
import { editor, radio } from "./code-view.ts";
import {
  DESCRIBE,
  F302_START,
  F302_TYPED,
  mainOf,
  PARAMS,
  TOUCH,
} from "./connect.ts";
import { readProject } from "./engine.ts";
import {
  currentFiles,
  engineFiles,
  historyStatus,
  openStoredFixture,
  pressUndo,
} from "./history.ts";
import { readFile } from "./projects.ts";
import { resize, WIDE } from "./read-only.ts";

const CASES = join(REPO_ROOT, "tools/oracle/cases");
const DROP_START = join(CASES, "f320-drop-start");
const DROP_INPUT = join(CASES, "f320-drop-input");
const SOURCE = "main.nf#/greeting_file";

const main = async (page: Page) => (await readFile(page, "main.nf")) ?? "";
const treeOf = (dir: string): Record<string, string> =>
  Object.fromEntries(readProject(dir).map((f) => [f.path, f.text]));

/** Selects `id`, focuses it and opens Connect… from its menu with the keyboard. */
async function openConnect(page: Page, id: string) {
  await selectNode(page, id);
  await node(page, id).focus();
  await page.keyboard.press("Shift+F10");
  await page.getByRole("menuitem", { name: "Connect…" }).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  return dialog;
}

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await resize(page, WIDE);
});

test("F-701 QA-11 UX-25: Connect… lists the targets; a refused one is disabled with its reason", async ({
  page,
}) => {
  await openStoredFixture(page, "kb-refused", DROP_START);
  const dialog = await openConnect(page, SOURCE);
  const options = dialog.getByRole("option");
  await expect(options.first()).toContainText("output · greeting_file");
  const itself = options.filter({ hasText: "SAY_HELLO · greeting" });
  await expect(itself).toHaveAttribute("aria-disabled", "true");
  await expect(itself).toContainText("SAY_HELLO can't be connected to itself.");
  // the highlighted row is the first one that can be chosen
  await expect(dialog.getByRole("option", { selected: true })).toContainText(
    "output · greeting_file",
  );
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(node(page, SOURCE)).toBeFocused();
});

test("F-701 QA-11 UX-25: Enter connects in one undo step", async ({ page }) => {
  await openStoredFixture(page, "kb-connect", F302_START);
  const before = await historyStatus(page);
  const dialog = await openConnect(page, PARAMS);
  await expect(
    dialog.getByRole("option", { name: /DESCRIBE · sample/ }),
  ).toBeVisible();
  await page.keyboard.press("Enter");
  await expect.poll(() => main(page)).toBe(mainOf(F302_TYPED));
  await expect(dialog).toHaveCount(0);
  await expect(page.locator("[data-toast] .toast-text").last()).toHaveText(
    `Connected params to DESCRIBE`,
  );
  const after = await historyStatus(page);
  expect(after.undoCount).toBe(before.undoCount + 1);
  await pressUndo(page);
  await expect.poll(() => main(page)).toBe(mainOf(F302_START));
});

test("F-701 QA-11 UX-25 UX-51: Connect… 'New input on COUNT' on f320-drop-start gives f320-drop-input; one undo restores it", async ({
  page,
}) => {
  await openStoredFixture(page, "kb-add", DROP_START);
  const before = await currentFiles(page);
  const history = await historyStatus(page);
  const dialog = await openConnect(page, SOURCE);
  await page.keyboard.press("Tab");
  await dialog.getByRole("listbox").focus();
  await page.keyboard.press("ArrowDown");
  await expect(dialog.getByRole("option", { selected: true })).toContainText(
    "New input on COUNT",
  );
  await page.keyboard.press("Enter");
  await expect
    .poll(() => engineFiles(page, Object.keys(treeOf(DROP_INPUT))))
    .toEqual(treeOf(DROP_INPUT));
  expect((await historyStatus(page)).undoCount).toBe(history.undoCount + 1);
  await pressUndo(page);
  await expect.poll(() => currentFiles(page)).toEqual(before);
});

test("F-701 QA-11 UX-26: Shift+Enter extends the selection; the live region reads '2 nodes selected'; Escape announces 'Selection cleared'", async ({
  page,
}) => {
  await openStoredFixture(page, "kb-select", F302_START);
  const live = page.locator(".canvas-announcer");
  await node(page, TOUCH).focus();
  await page.keyboard.press("Enter");
  await expect(node(page, TOUCH)).toHaveClass(/selected/);
  await expect(live).toHaveText("TOUCH selected");
  await node(page, DESCRIBE).focus();
  await page.keyboard.press("Shift+Enter");
  await expect(node(page, TOUCH)).toHaveClass(/selected/);
  await expect(node(page, DESCRIBE)).toHaveClass(/selected/);
  await expect(live).toHaveText("2 nodes selected");
  await page.keyboard.press("Escape");
  await expect(page.locator(".react-flow__node.selected")).toHaveCount(0);
  await expect(live).toHaveText("Selection cleared");
});

test("F-701 UX-70: / focuses the palette search; F fits; L lays out; none fire in a text field, Monaco or a dialog", async ({
  page,
}) => {
  await openStoredFixture(page, "kb-page-keys", DROP_START);
  await expect(node(page, SOURCE)).toBeVisible();
  await layoutSettled(page);
  const fitted = await viewportZoom(page);
  const home = await node(page, SOURCE).boundingBox();
  // / moves the focus to the palette search, and typing there fits and lays out nothing
  await page.locator(".react-flow__pane").focus();
  await page.keyboard.press("/");
  const search = page.getByRole("searchbox", { name: "Search components" });
  await expect(search).toBeFocused();
  await page.keyboard.type("fl");
  await expect(search).toHaveValue("fl");
  await search.fill("");
  // zoom out with the canvas control, then F fits again
  await page.getByRole("button", { name: "Zoom out" }).click();
  await page.getByRole("button", { name: "Zoom out" }).click();
  await expect.poll(() => viewportZoom(page)).toBeLessThan(fitted);
  const zoomed = await viewportZoom(page);
  await node(page, SOURCE).focus();
  // none of the keys fires in a text field
  await search.focus();
  await page.keyboard.type("f");
  expect(await viewportZoom(page)).toBe(zoomed);
  await search.fill("");
  // or in a dialog
  const dialog = await openConnect(page, SOURCE);
  await page.keyboard.press("f");
  await page.keyboard.press("l");
  expect(await viewportZoom(page)).toBe(zoomed);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  // F fits
  await node(page, SOURCE).focus();
  await page.keyboard.press("f");
  await expect.poll(() => viewportZoom(page)).toBeCloseTo(fitted, 2);
  // L lays the nodes out again: a node moved with the arrow keys goes back
  await page.keyboard.press("Enter");
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowDown");
  await layoutSettled(page);
  const moved = await node(page, SOURCE).boundingBox();
  expect(moved?.y).not.toBe(home?.y);
  await page.keyboard.press("Escape");
  await page.keyboard.press("l");
  await layoutSettled(page);
  await expect
    .poll(async () => (await node(page, SOURCE).boundingBox())?.y)
    .toBeCloseTo(home?.y ?? 0, 0);
  // Monaco keeps its letters
  await page.keyboard.press("s");
  await expect(editor(page)).toBeVisible();
  await page.getByRole("button", { name: "Zoom out" }).click();
  const again = await viewportZoom(page);
  await page.locator(".monaco-editor .view-lines").click();
  await page.keyboard.press("l");
  await page.keyboard.press("f");
  expect(await viewportZoom(page)).toBe(again);
});

test("F-701 QA-11: C from a focused node puts focus in the code editor", async ({
  page,
}) => {
  await openStoredFixture(page, "kb-mode-focus", DROP_START);
  await node(page, SOURCE).focus();
  await page.keyboard.press("c");
  await expect(editor(page)).toBeVisible();
  await expect(
    page.locator(".monaco-editor .native-edit-context"),
  ).toBeFocused();
  // the letters now go to the editor, not to a mode switch
  await page.keyboard.press("Control+m");
  await page.keyboard.press("Tab");
  await expect(
    page.locator(".monaco-editor .native-edit-context"),
  ).not.toBeFocused();
});

test("F-701 QA-11: Ctrl+M then Tab leaves the Code view's and the popup's Monaco", async ({
  page,
}) => {
  await openStoredFixture(page, "kb-monaco-exit", DROP_START);
  // the Code view
  await radio(page, "Code").focus();
  await page.keyboard.press("Space");
  await expect(editor(page)).toBeVisible();
  const area = page.locator(".monaco-editor .native-edit-context");
  await area.focus();
  await expect(area).toBeFocused();
  await page.keyboard.press("Tab");
  // without Ctrl+M, Tab is a tab character: the editor keeps the focus
  await expect(area).toBeFocused();
  await page.keyboard.press("Control+m");
  await page.keyboard.press("Tab");
  await expect(area).not.toBeFocused();
  await expect(
    page.locator(":focus").evaluate((el) => el.closest(".monaco-editor")),
  ).resolves.toBeNull();
  // Ctrl+M toggles one setting for every editor: switch it off again so the popup's editor starts as the page's did
  await area.focus();
  await page.keyboard.press("Control+m");
  // the popup's Code tab
  await radio(page, "Graph").focus();
  await page.keyboard.press("Space");
  await selectNode(page, SOURCE);
  await node(page, SOURCE).focus();
  await page.keyboard.press("Shift+F10");
  await page.getByRole("menuitem", { name: /^Edit/ }).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "Code" }).focus();
  await page.keyboard.press("Enter");
  const popupArea = dialog.locator(".monaco-editor .native-edit-context");
  await popupArea.focus();
  await page.keyboard.press("Tab");
  await expect(popupArea).toBeFocused();
  await page.keyboard.press("Control+m");
  await page.keyboard.press("Tab");
  await expect(popupArea).not.toBeFocused();
  await expect(dialog).toBeVisible();
});
