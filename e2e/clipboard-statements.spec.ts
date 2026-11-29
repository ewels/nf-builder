// Copy and paste of factory, chain, call and code nodes (F-315, UX-26, AR-23). The oracle cases are the byte-for-byte
// expectations: f315-copy-source is the source, f315-paste-chain and f315-paste-code what the target holds after each paste.
import { expect, type Page, test } from "@playwright/test";
import {
  canvasReady,
  clickEmptyCanvas,
  layoutSettled,
  node,
  selectNode,
} from "./canvas.ts";
import {
  F315_CHAIN,
  F315_CODE,
  F315_SOURCE,
  GREETING_FILE,
  GREETINGS,
  LOG_CODE,
  pressCopy,
  pressPaste,
  selectedNodes,
  shiftClick,
  UPPER,
} from "./clipboard.ts";
import { readProject } from "./engine.ts";
import { historyStatus, openStoredFixture, pressUndo } from "./history.ts";
import { createProjectInUi, readFile, switcher } from "./projects.ts";
import { createFromTemplate } from "./templates.ts";

const tree = (dir: string): Record<string, string> =>
  Object.fromEntries(readProject(dir).map((f) => [f.path, f.text]));
const withoutSidecar = (files: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(files).filter(([path]) => !path.startsWith(".nf-builder/")),
  );

/** Every file of the open project, read from the engine. */
async function engineTree(page: Page): Promise<Record<string, string>> {
  const paths = await page.evaluate(async () => {
    const engine = (
      window as unknown as {
        nfBuilderEngine: {
          listFiles(): Promise<{ files: { path: string }[] }>;
        };
      }
    ).nfBuilderEngine;
    return (await engine.listFiles()).files.map((f) => f.path);
  });
  const out: Record<string, string> = {};
  for (const path of paths.sort()) {
    const text = await readFile(page, path);
    if (text !== null) out[path] = text;
  }
  return out;
}

const lastToast = (page: Page) =>
  page.locator("[data-toast] .toast-text").last();
const undoCountIs = (page: Page, n: number) =>
  expect.poll(async () => (await historyStatus(page)).undoCount).toBe(n);

/** Copies the factory, its chain and SAY_HELLO from the source project (the open one). */
async function copyChain(page: Page): Promise<void> {
  await selectNode(page, GREETINGS);
  await shiftClick(page, UPPER);
  await shiftClick(page, GREETING_FILE);
  expect(await selectedNodes(page)).toEqual(
    [GREETINGS, UPPER, GREETING_FILE].sort(),
  );
  await pressCopy(page);
  await expect(lastToast(page)).toHaveText("Copied 3 nodes.");
}

/** Pastes with the new names the dialog offers. */
async function pasteWithNames(page: Page): Promise<void> {
  await clickEmptyCanvas(page);
  await pressPaste(page);
  const dialog = page.getByRole("dialog", { name: "Paste with new names?" });
  await expect(dialog).toContainText("SAY_HELLO_2");
  await dialog.getByRole("button", { name: "Paste", exact: true }).click();
  await expect(dialog).toBeHidden();
}

test("F-315 step 1 UX-26 AR-23: copy greetings, its map chain and SAY_HELLO from f315-copy-source, paste into Hello world: three nodes and their connections, one undo restores the target", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openStoredFixture(page, "Source", F315_SOURCE);
  await copyChain(page);
  await createFromTemplate(page, "Hello world", "Target");
  await canvasReady(page);
  await layoutSettled(page);
  const before = await engineTree(page);
  const nodes = page.locator(".react-flow__node");
  await expect(nodes).toHaveCount(4);
  const edgesBefore = await page.locator(".react-flow__edge").count();
  await pasteWithNames(page);
  await expect(lastToast(page)).toHaveText(
    "Pasted 3 nodes and 2 connections. Renamed greetings to greetings_2.",
  );
  await undoCountIs(page, 1);
  await expect(nodes).toHaveCount(7);
  await expect(node(page, "main.nf#/greetings_2")).toHaveCount(1);
  await expect(node(page, UPPER)).toHaveCount(1);
  await expect(node(page, "main.nf#/SAY_HELLO_2@1")).toHaveCount(1);
  // the pasted factory also reads params.greeting
  await expect(page.locator(".react-flow__edge")).toHaveCount(edgesBefore + 3);
  await expect
    .poll(async () => withoutSidecar(await engineTree(page)))
    .toEqual(tree(F315_CHAIN));
  await pressUndo(page);
  await undoCountIs(page, 0);
  await expect(nodes).toHaveCount(4);
  expect(await engineTree(page)).toEqual(before);
});

test("F-315 step 2 step 3 UX-26: the code node reads upper and greetings in the pasted project, is refused in a blank one naming both with nothing changed, and the files equal f315-paste-code", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openStoredFixture(page, "Source", F315_SOURCE);
  await selectNode(page, LOG_CODE);
  await pressCopy(page);
  await expect(lastToast(page)).toHaveText("Copied 1 node.");
  // a blank project has neither name
  await createProjectInUi(page, "Blank");
  await canvasReady(page);
  await layoutSettled(page);
  const blank = await engineTree(page);
  await clickEmptyCanvas(page);
  await pressPaste(page);
  await expect(lastToast(page)).toHaveText(
    "Couldn't paste: `upper` and `greetings` aren't defined in the entry workflow. Nothing was changed.",
  );
  expect(await engineTree(page)).toEqual(blank);
  await undoCountIs(page, 0);
  // the chain first, into Hello world
  await switcher(page).click();
  await page
    .getByRole("button", { name: "Source", exact: true })
    .last()
    .click();
  await expect(switcher(page)).toHaveText(/Source/);
  await canvasReady(page);
  await copyChain(page);
  await createFromTemplate(page, "Hello world", "Target");
  await canvasReady(page);
  await layoutSettled(page);
  await pasteWithNames(page);
  await undoCountIs(page, 1);
  // then the code node, copied again from the source
  await switcher(page).click();
  await page
    .getByRole("button", { name: "Source", exact: true })
    .last()
    .click();
  await expect(switcher(page)).toHaveText(/Source/);
  await canvasReady(page);
  await selectNode(page, LOG_CODE);
  await pressCopy(page);
  await switcher(page).click();
  await page
    .getByRole("button", { name: "Target", exact: true })
    .last()
    .click();
  await expect(switcher(page)).toHaveText(/Target/);
  await canvasReady(page);
  await clickEmptyCanvas(page);
  await pressPaste(page);
  await expect(lastToast(page)).toHaveText("Pasted 1 node.");
  // history belongs to one open of the project: this is the first change since it was reopened
  await undoCountIs(page, 1);
  await expect
    .poll(async () => withoutSidecar(await engineTree(page)))
    .toEqual(tree(F315_CODE));
});

test("F-315 ADR-0056 UX-04: read-only: paste is inert and Copy of a chain still fills the clipboard", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openStoredFixture(page, "Read only", F315_SOURCE);
  const start = await readFile(page, "main.nf");
  await selectNode(page, UPPER);
  await page.setViewportSize({ width: 390, height: 844 });
  await pressCopy(page);
  await expect(lastToast(page)).toHaveText("Copied 1 node.");
  await pressPaste(page);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await readFile(page, "main.nf")).toBe(start);
  await undoCountIs(page, 0);
});
