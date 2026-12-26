// F-308: drop an operator on an edge to insert it, and expand or collapse an operator chain in place (UX-15, UX-24,
// UX-28, ADR 0008, ADR 0064).
import { join } from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { canvasReady, layoutSettled, node } from "./canvas.ts";
import { edgeInto, edgeMidpoint } from "./connect.ts";
import { readProject } from "./engine.ts";
import {
  currentFiles,
  engineFiles,
  historyStatus,
  openStoredFixture,
  pressUndo,
} from "./history.ts";
import { addStatus } from "./palette-add.ts";
import { NARROW, resize, WIDE } from "./read-only.ts";

const CASES = join(REPO_ROOT, "tools/oracle/cases");
const START = join(CASES, "f308-insert-start");
const FILTER = join(CASES, "f308-insert-filter");

const COUNT = "main.nf#/COUNT@1";
const CHAIN = "main.nf#/.filter@1";

const panel = (page: Page): Locator =>
  page.getByRole("tabpanel", { name: "Components" });
const search = (page: Page): Locator =>
  panel(page).getByRole("searchbox", { name: "Search components" });
const filterItem = (page: Page): Locator =>
  panel(page).getByRole("button", { name: "filter", exact: true });
/** The edge from `greeting_file` into COUNT. */
const feeding = (page: Page): Locator => edgeInto(page, COUNT, "greeting");
/** The drawn box of the chain: a pill collapsed, a card with a row per step expanded. */
const box = (page: Page): Locator => node(page, CHAIN).locator(".canvas-node");
const toggle = (page: Page): Locator =>
  node(page, CHAIN).locator(".canvas-chain-toggle");

/** The files of a fixture tree by path, without the layout sidecar the app adds. */
const treeOf = (dir: string): Record<string, string> =>
  Object.fromEntries(readProject(dir).map((f) => [f.path, f.text]));
const filesLike = (page: Page, dir: string) =>
  engineFiles(page, Object.keys(treeOf(dir)));

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await resize(page, WIDE);
});

/** Opens the fixture with `filter` found in the palette. */
async function open(page: Page, name: string, dir: string): Promise<void> {
  await openStoredFixture(page, name, dir);
  await search(page).fill("filter");
  await expect(filterItem(page)).toBeVisible();
}

test("F-308 step 1 UX-15 UX-24: dropping filter on the SAY_HELLO to COUNT edge shows the chain, writes f308-insert-filter, leaves the edge unselected and attached, and one undo restores", async ({
  page,
}) => {
  await open(page, "insert-drop", START);
  const before = await currentFiles(page);
  const edge = feeding(page);
  const at = await edgeMidpoint(edge);
  const canvas = await page.locator(".workflow-canvas").boundingBox();
  if (canvas === null) throw new Error("no canvas");
  await filterItem(page).dragTo(page.locator(".workflow-canvas"), {
    targetPosition: { x: at.x - canvas.x, y: at.y - canvas.y },
  });
  await expect(node(page, CHAIN)).toBeVisible();
  await expect(node(page, CHAIN)).toContainText("filter");
  await expect.poll(() => filesLike(page, FILTER)).toEqual(treeOf(FILTER));
  await layoutSettled(page);
  // COUNT is still fed, now by the chain, and nothing was selected or disconnected by the drop
  await expect(feeding(page)).toHaveCount(1);
  await expect(edgeInto(page, CHAIN, "in")).toHaveCount(1);
  await expect(page.locator(".react-flow__edge-path.is-selected")).toHaveCount(
    0,
  );
  await expect(
    page.locator(".react-flow__edge-path.is-drop-target"),
  ).toHaveCount(0);
  const after = await historyStatus(page);
  expect(after.undo).toBe("Insert filter");
  await expect(addStatus(page)).toContainText("Inserted filter");
  await pressUndo(page);
  await expect.poll(() => currentFiles(page)).toEqual(before);
  await expect(node(page, CHAIN)).toHaveCount(0);
});

test("F-308 UX-15 UX-24: an operator held over the edge draws it as the drop target without selecting it; off the edge it goes back", async ({
  page,
}) => {
  await open(page, "insert-hold", START);
  const at = await edgeMidpoint(feeding(page));
  const target = page.locator(".react-flow__edge-path.is-drop-target");
  // the drag events a held operator makes: the browser's own drag can't be paused half way
  const hold = (x: number, y: number) =>
    page.evaluate(
      ({ x, y }) => {
        const data = new DataTransfer();
        data.setData("application/x-nf-builder-palette", "operator:filter");
        data.setData("application/x-nf-builder-operator", "operator:filter");
        const el = document.elementFromPoint(x, y);
        el?.dispatchEvent(
          new DragEvent("dragover", {
            bubbles: true,
            cancelable: true,
            clientX: x,
            clientY: y,
            dataTransfer: data,
          }),
        );
      },
      { x, y },
    );
  await hold(at.x + 40, at.y + 120);
  await expect(target).toHaveCount(0);
  await hold(at.x, at.y);
  await expect(target).toHaveCount(1);
  await expect(page.locator(".react-flow__edge-path.is-selected")).toHaveCount(
    0,
  );
  await hold(at.x + 40, at.y + 120);
  await expect(target).toHaveCount(0);
});

test("F-308 UX-15: an operator dropped on empty canvas says to drop it on an edge, and changes nothing", async ({
  page,
}) => {
  await open(page, "insert-pane", START);
  const before = await currentFiles(page);
  const history = await historyStatus(page);
  // empty canvas: the floating panel bar covers the top, so the drop goes to the right edge at mid-height
  const canvas = await page.locator(".workflow-canvas").boundingBox();
  if (canvas === null) throw new Error("no canvas");
  await filterItem(page).dragTo(page.locator(".workflow-canvas"), {
    targetPosition: { x: canvas.width - 30, y: canvas.height / 2 },
  });
  await expect(addStatus(page)).toHaveText(
    "Drop an operator on an edge to insert it.",
  );
  expect(await currentFiles(page)).toEqual(before);
  expect(await historyStatus(page)).toEqual(history);
});

test("F-308 step 2 UX-28 QA-10: the chain expands by its button from the keyboard and collapses by the menu; files and history stay and the edges stay attached", async ({
  page,
}) => {
  await openStoredFixture(page, "expand-collapse", FILTER);
  const files = await currentFiles(page);
  const history = await historyStatus(page);
  const viewport = () =>
    page
      .locator(".react-flow__viewport")
      .evaluate((el) => getComputedStyle(el).transform);
  const transform = await viewport();
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
  await expect(box(page)).toHaveClass(/is-pill/);
  await toggle(page).focus();
  await page.keyboard.press("Enter");
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "true");
  await expect(box(page)).toHaveClass(/is-card/);
  await expect(node(page, CHAIN).locator(".canvas-step")).toHaveText([
    "filter",
  ]);
  await expect(edgeInto(page, CHAIN, "in")).toHaveCount(1);
  await expect(feeding(page)).toHaveCount(1);
  // the same toggle from the node's menu (Shift+F10 on the focused node)
  await node(page, CHAIN).focus();
  await page.keyboard.press("Shift+F10");
  await page.getByRole("menuitem", { name: "Collapse chain" }).click();
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
  await expect(box(page)).toHaveClass(/is-pill/);
  await expect(edgeInto(page, CHAIN, "in")).toHaveCount(1);
  await expect(feeding(page)).toHaveCount(1);
  expect(await currentFiles(page)).toEqual(files);
  expect(await historyStatus(page)).toEqual(history);
  // in place: the viewport was not refitted
  expect(await viewport()).toBe(transform);
});

test("F-308 QA-11: selecting the edge and pressing Enter on filter in the palette gives the same result as the drop", async ({
  page,
}) => {
  await open(page, "insert-key", START);
  const edge = feeding(page);
  await edge.focus();
  await page.keyboard.press("Enter");
  await expect(edge).toHaveAttribute("aria-pressed", "true");
  await filterItem(page).focus();
  await page.keyboard.press("Enter");
  await expect(node(page, CHAIN)).toBeVisible();
  await expect.poll(() => filesLike(page, FILTER)).toEqual(treeOf(FILTER));
  expect((await historyStatus(page)).undo).toBe("Insert filter");
  await expect(addStatus(page)).toContainText("Inserted filter");
});

test("F-308 QA-11: Enter on an operator with no edge selected says how to insert it, and changes nothing", async ({
  page,
}) => {
  await open(page, "insert-key-none", START);
  const before = await currentFiles(page);
  await filterItem(page).focus();
  await page.keyboard.press("Enter");
  await expect(addStatus(page)).toHaveText(
    "Select an edge on the canvas, then press Enter to insert filter.",
  );
  expect(await currentFiles(page)).toEqual(before);
});

test("F-308 ADR-0056: read-only has no palette to drop from, and expanding a chain still works", async ({
  page,
}) => {
  await openStoredFixture(page, "insert-read-only", FILTER);
  const before = await currentFiles(page);
  await resize(page, NARROW);
  await canvasReady(page);
  await expect(panel(page)).toHaveCount(0);
  await expect(toggle(page)).toBeVisible();
  // the fit keeps the zoom at 0.85 or more (ADR 0106), so on a narrow pane the graph is cropped: zoom out until the
  // chain's edge is on screen (read-only has no zoom buttons, F-717: the wheel zooms)
  const pane = await page.locator(".react-flow__pane").boundingBox();
  if (pane === null) throw new Error("no canvas pane");
  await page.mouse.move(pane.x + pane.width / 2, pane.y + pane.height / 2);
  for (let i = 0; i < 3; i++) await page.mouse.wheel(0, 120);
  await layoutSettled(page);
  // Delete on a clicked edge changes nothing read-only (F-302), with a chain on screen. The edge out of the chain: the
  // one into it is short, and at this zoom it lies under the other edge from the same port
  const at = await edgeMidpoint(feeding(page));
  await page.mouse.click(at.x, at.y);
  await page.keyboard.press("Delete");
  await page.waitForTimeout(300);
  await toggle(page).click();
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "true");
  await expect(box(page)).toHaveClass(/is-card/);
  expect(await currentFiles(page)).toEqual(before);
  expect((await historyStatus(page)).undoCount).toBe(0);
});
