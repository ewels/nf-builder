// F-320: hold an output over a process or workflow node and drop it there to add an input or a take and connect (UX-25,
// UX-51, ADR 0077).
import { join } from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { canvasReady, layoutSettled, node } from "./canvas.ts";
import {
  DESCRIBE,
  dragConnection,
  F302_START,
  handle,
  mainOf,
  PARAMS,
} from "./connect.ts";
import { readProject } from "./engine.ts";
import {
  currentFiles,
  engineFiles,
  historyStatus,
  openStoredFixture,
  pressUndo,
  storedFiles,
} from "./history.ts";
import { NARROW, resize, WIDE } from "./read-only.ts";

const CASES = join(REPO_ROOT, "tools/oracle/cases");
const START = join(CASES, "f320-drop-start");
const INPUT = join(CASES, "f320-drop-input");
const TAKE = join(CASES, "f320-drop-take");

const SOURCE = "main.nf#/greeting_file";
const COUNT = "main.nf#/COUNT@1";
const TALLY = "main.nf#/TALLY@1";

const tooltip = (page: Page): Locator => page.getByRole("tooltip");
const toastText = (page: Page): Locator =>
  page.locator("[data-toast] .toast-text").last();

/** The files of a fixture tree by path, without the layout sidecar the app adds. */
const treeOf = (dir: string): Record<string, string> =>
  Object.fromEntries(readProject(dir).map((f) => [f.path, f.text]));

/** What the engine holds for each file of `dir`. */
const filesLike = (page: Page, dir: string) =>
  engineFiles(page, Object.keys(treeOf(dir)));

async function centreOf(locator: Locator): Promise<{ x: number; y: number }> {
  const box = await locator.boundingBox();
  if (box === null) throw new Error("not on screen");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/**
 * Presses on the output of `greeting_file` and moves the pointer over the centre of `target`, away from its handles,
 * leaving the button down. `release` drops it.
 */
async function holdOver(page: Page, target: string): Promise<void> {
  const start = await centreOf(handle(page, SOURCE, "out:out"));
  const over = await centreOf(node(page, target));
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 12, start.y + 4, { steps: 3 });
  await page.mouse.move(over.x, over.y, { steps: 12 });
  // a last small move, so the pointer is known to rest on the node
  await page.mouse.move(over.x + 2, over.y + 2, { steps: 2 });
}

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await resize(page, WIDE);
});

test("F-320 step 1 UX-25: hold greeting_file over COUNT: 'Drop to add input and connect'; the drop gives f320-drop-input", async ({
  page,
}) => {
  await openStoredFixture(page, "drop-input", START);
  const before = await historyStatus(page);
  await holdOver(page, COUNT);
  await expect(tooltip(page)).toHaveText("Drop to add input and connect");
  await page.mouse.up();
  await expect.poll(() => filesLike(page, INPUT)).toEqual(treeOf(INPUT));
  await expect(tooltip(page)).toHaveCount(0);
  const after = await historyStatus(page);
  expect(after.undoCount).toBe(before.undoCount + 1);
  expect(after.undo).toBe("Add input greeting_file and connect");
});

test("F-320 step 2 UX-51: over TALLY: 'Drop to add take and connect'; one undo restores every file", async ({
  page,
}) => {
  await openStoredFixture(page, "drop-take", START);
  const before = await currentFiles(page);
  await holdOver(page, TALLY);
  await expect(tooltip(page)).toHaveText("Drop to add take and connect");
  await page.mouse.up();
  await expect.poll(() => filesLike(page, TAKE)).toEqual(treeOf(TAKE));
  await pressUndo(page);
  await expect.poll(() => currentFiles(page)).toEqual(before);
  expect(await filesLike(page, START)).toEqual(treeOf(START));
});

test("F-320 step 3 UX-25: over an input port it connects with no tooltip", async ({
  page,
}) => {
  await openStoredFixture(page, "drop-port", F302_START);
  await dragConnection(
    page,
    { node: PARAMS, handle: "out:input" },
    { node: DESCRIBE, handle: "in:sample" },
    async () => {
      // longer than the wait for an offer
      await page.waitForTimeout(1400);
      await expect(tooltip(page)).toHaveCount(0);
    },
  );
  await expect
    .poll(async () => (await engineFiles(page, ["main.nf"]))["main.nf"])
    .not.toBe(mainOf(F302_START));
});

test("F-320 step 3 UX-25: over a registry module the tooltip and the toast name Make a local copy, and nothing changes", async ({
  page,
}) => {
  await openStoredFixture(page, "drop-registry", START);
  const start = treeOf(START);
  const main = (start["main.nf"] as string)
    .replace(
      "include { COUNT }",
      "include { FASTQC } from 'nf-core/fastqc'\ninclude { COUNT }",
    )
    .replace("    COUNT()", "    FASTQC()\n    COUNT()");
  await page.evaluate(
    async (files) => {
      await (
        window as unknown as {
          nfBuilderEngine: {
            writeFiles(f: { path: string; text: string }[]): Promise<void>;
          };
        }
      ).nfBuilderEngine.writeFiles(files);
    },
    [
      { path: "main.nf", text: main },
      { path: "modules/nf-core/fastqc/meta.yml", text: "name: fastqc\n" },
      {
        path: "modules/nf-core/fastqc/main.nf",
        text: "nextflow.enable.types = true\n\nprocess FASTQC {\n    output:\n    file('x.txt')\n\n    script:\n    'touch x.txt'\n}\n",
      },
    ],
  );
  await canvasReady(page);
  await layoutSettled(page);
  await expect(node(page, "main.nf#/FASTQC@1")).toBeVisible();
  // wait until the store holds the new files too, so the comparison below covers them
  await storedFiles(page);
  const before = await currentFiles(page);
  await holdOver(page, "main.nf#/FASTQC@1");
  await expect(tooltip(page)).toContainText("Make a local copy");
  await page.mouse.up();
  await expect(toastText(page)).toContainText("Make a local copy");
  expect(await currentFiles(page)).toEqual(before);
});

test("F-320 step 3 ADR-0056: in read-only mode nothing is offered", async ({
  page,
}) => {
  await openStoredFixture(page, "drop-read-only", START);
  const before = await currentFiles(page);
  await resize(page, NARROW);
  await canvasReady(page);
  // read-only draws no connection drag, so holding the source's output over a node offers nothing
  await holdOver(page, COUNT);
  await page.waitForTimeout(1400);
  await expect(tooltip(page)).toHaveCount(0);
  await page.mouse.up();
  expect(await currentFiles(page)).toEqual(before);
});

test("F-320 step 3 UX-25: over a params, factory or output node nothing is offered: no tooltip and no toast", async ({
  page,
}) => {
  await openStoredFixture(page, "drop-non-call", START);
  const before = await currentFiles(page);
  for (const other of ["main.nf#/:params", "main.nf#/greetings"]) {
    await holdOver(page, other);
    await page.waitForTimeout(1400);
    await expect(tooltip(page)).toHaveCount(0);
    await page.mouse.up();
    await expect(page.locator("[data-toast]")).toHaveCount(0);
  }
  expect(await currentFiles(page)).toEqual(before);
});
