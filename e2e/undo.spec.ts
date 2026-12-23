import { expect, type Page, test } from "@playwright/test";
import { canvasReady } from "./canvas.ts";
import {
  canvasIds,
  clickCode,
  editor,
  radio,
  syncStatus,
} from "./code-view.ts";
import { SCHEMES } from "./design.ts";
import { readProject } from "./engine.ts";
import {
  applyThroughStore,
  currentFiles,
  HISTORY_FIXTURE,
  historyStatus,
  openStoredFixture,
  portRef,
  pressRedo,
  pressUndo,
  storedFiles,
  typeComment,
} from "./history.ts";
import { readFile, reopenAfterReload } from "./projects.ts";

const entry = { path: "main.nf", workflow: null };
const button = (page: Page, name: "Undo" | "Redo") =>
  page.getByRole("button", { name, exact: true });

/** Waits for the undo count to reach `n`. */
const undoCountIs = (page: Page, n: number) =>
  expect.poll(async () => (await historyStatus(page)).undoCount).toBe(n);
const redoCountIs = (page: Page, n: number) =>
  expect.poll(async () => (await historyStatus(page)).redoCount).toBe(n);

/**
 * Monaco only draws the lines in view, so look at the top and the bottom of the file, and read the engine's text too,
 * which is the whole file.
 */
async function expectEditorLacks(page: Page, text: string): Promise<void> {
  for (const key of ["Home", "End"]) {
    await clickCode(page);
    await page.keyboard.press(`ControlOrMeta+${key}`);
    await expect(editor(page)).not.toContainText(text);
  }
  expect(Object.values(await currentFiles(page)).join("\n")).not.toContain(
    text,
  );
}

async function openSplit(page: Page, name: string): Promise<void> {
  await openStoredFixture(page, name);
  await radio(page, "Split").click();
  await expect(editor(page)).toBeVisible();
}

test("F-209 step 1 step 2 AR-23 IO-01: five different edits each add one step; five keyboard undos leave every stored and engine file byte-identical to the start; five keyboard redos give the edited state byte for byte", async ({
  page,
}) => {
  await openSplit(page, "Five edits");
  const startStored = await storedFiles(page);
  const startFiles = await currentFiles(page);
  expect(startFiles).toEqual(startStored);
  const startIds = await canvasIds(page);
  await undoCountIs(page, 0);

  await applyThroughStore(page, {
    kind: "addCall",
    target: entry,
    callee: "ALIGN",
  });
  await undoCountIs(page, 1);
  await applyThroughStore(page, {
    kind: "connect",
    target: entry,
    from: await portRef(page, "reads", "out"),
    to: await portRef(page, "ALIGN@1", "sample"),
  });
  await undoCountIs(page, 2);
  await expect(editor(page)).toContainText("ALIGN(reads)");
  // a code edit typed in Split mode (a comment line, which the parser keeps)
  await typeComment(page, "// typed in split mode");
  await expect(syncStatus(page)).toHaveAttribute("data-sync", "idle");
  await undoCountIs(page, 3);
  await applyThroughStore(page, {
    kind: "createProcess",
    name: "REPORT",
    caller: "main.nf",
  });
  await undoCountIs(page, 4);
  await applyThroughStore(page, {
    kind: "renameDeclaration",
    path: "modules/local/count/main.nf",
    name: "COUNT",
    newName: "COUNT_LINES",
  });
  await undoCountIs(page, 5);
  await expect(editor(page)).toContainText("COUNT_LINES");

  const editedStored = await storedFiles(page);
  const editedIds = await canvasIds(page);
  expect(editedStored).not.toEqual(startStored);
  expect(Object.keys(editedStored)).toContain("modules/local/report/main.nf");

  for (let left = 4; left >= 0; left--) {
    await pressUndo(page);
    await undoCountIs(page, left);
  }
  await expect(page.locator(".react-flow__node")).toHaveCount(startIds.length);
  expect(await storedFiles(page)).toEqual(startStored);
  expect(await currentFiles(page)).toEqual(startFiles);
  expect(await canvasIds(page)).toEqual(startIds);
  for (const text of ["typed in split mode", "COUNT_LINES"])
    await expectEditorLacks(page, text);
  expect((await historyStatus(page)).redoCount).toBe(5);

  for (let done = 1; done <= 5; done++) {
    await pressRedo(page);
    await redoCountIs(page, 5 - done);
  }
  await expect(page.locator(".react-flow__node")).toHaveCount(editedIds.length);
  expect(await storedFiles(page)).toEqual(editedStored);
  expect(await canvasIds(page)).toEqual(editedIds);
  await expect(editor(page)).toContainText("typed in split mode");
});

test("F-209 AR-23 UX-26: disconnect, delete node and connect are undone and redone with the buttons, whose tooltips name each step", async ({
  page,
}) => {
  await openStoredFixture(page, "Buttons");
  const startStored = await storedFiles(page);
  await expect(button(page, "Undo")).toBeDisabled();
  await expect(button(page, "Redo")).toBeDisabled();
  await applyThroughStore(page, {
    kind: "addCall",
    target: entry,
    callee: "ALIGN",
  });
  await applyThroughStore(page, {
    kind: "connect",
    target: entry,
    from: await portRef(page, "reads", "out"),
    to: await portRef(page, "ALIGN@1", "sample"),
  });
  await applyThroughStore(page, {
    kind: "disconnect",
    target: entry,
    port: await portRef(page, "ALIGN@1", "sample"),
  });
  const view = await portRef(page, ".view@1", "in");
  await applyThroughStore(page, {
    kind: "deleteNode",
    target: entry,
    node: view.node,
  });
  await applyThroughStore(page, {
    kind: "connect",
    target: entry,
    from: await portRef(page, "more", "out"),
    to: await portRef(page, "ALIGN@1", "sample"),
  });
  await undoCountIs(page, 5);
  const editedStored = await storedFiles(page);
  const titles: string[] = [];
  for (let left = 4; left >= 0; left--) {
    const top = (await historyStatus(page)).undo;
    await button(page, "Undo").hover();
    await expect(page.getByRole("tooltip")).toHaveText(
      new RegExp(`^Undo: ${top} \\(`),
    );
    titles.push(top ?? "");
    await button(page, "Undo").click();
    await undoCountIs(page, left);
  }
  expect(titles).toEqual([
    "Connect",
    "Delete node",
    "Disconnect",
    "Connect",
    "Add call to ALIGN",
  ]);
  await expect(button(page, "Undo")).toBeDisabled();
  expect(await storedFiles(page)).toEqual(startStored);
  for (let done = 1; done <= 5; done++) {
    await button(page, "Redo").click();
    await redoCountIs(page, 5 - done);
  }
  await expect(button(page, "Redo")).toBeDisabled();
  expect(await storedFiles(page)).toEqual(editedStored);
});

test("F-209 UX-70 F-208: Ctrl+Z inside the code editor undoes typing locally and doesn't undo the project's last command", async ({
  page,
}) => {
  await openSplit(page, "Editor undo");
  await applyThroughStore(page, {
    kind: "addCall",
    target: entry,
    callee: "ALIGN",
  });
  await undoCountIs(page, 1);
  await expect(editor(page)).toContainText("ALIGN()");
  await typeComment(page, "// typed locally");
  await expect(syncStatus(page)).toHaveAttribute("data-sync", "idle");
  await undoCountIs(page, 2);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(editor(page)).not.toContainText("typed locally");
  await expect(syncStatus(page)).toHaveAttribute("data-sync", "idle");
  // the local undo is a new project step, and the ALIGN call stays
  await undoCountIs(page, 3);
  expect((await historyStatus(page)).undo).toBe("Edit main.nf");
  const text = await readFile(page, "main.nf");
  expect(text).toContain("ALIGN(");
  expect(text).not.toContain("typed locally");
});

test("F-209 IO-01: an undo survives a reload; the history doesn't", async ({
  page,
}) => {
  await openStoredFixture(page, "Reload");
  const startStored = await storedFiles(page);
  await applyThroughStore(page, {
    kind: "addCall",
    target: entry,
    callee: "ALIGN",
  });
  await undoCountIs(page, 1);
  await storedFiles(page);
  await pressUndo(page);
  await undoCountIs(page, 0);
  expect(await storedFiles(page)).toEqual(startStored);
  await page.reload();
  await reopenAfterReload(page);
  await canvasReady(page);
  await expect
    .poll(() => readFile(page, "main.nf"), { timeout: 15_000 })
    .toBe(readProject(HISTORY_FIXTURE).find((f) => f.path === "main.nf")?.text);
  await expect(button(page, "Undo")).toBeDisabled();
  await expect(button(page, "Redo")).toBeDisabled();
});

for (const scheme of SCHEMES)
  test(`F-319 F-209 UX-21 QA-10: the header's tooltips stay inside the window and close when the pointer leaves in ${scheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openStoredFixture(page, "Header tooltips");
    await applyThroughStore(page, {
      kind: "addCall",
      target: entry,
      callee: "ALIGN",
    });
    await applyThroughStore(page, {
      kind: "createProcess",
      name: "REPORT",
      caller: "main.nf",
    });
    await undoCountIs(page, 2);
    await pressUndo(page);
    await redoCountIs(page, 1);

    const header = page.locator(".app-header");
    const inHeader = (name: string) =>
      header.getByRole("button", { name, exact: true });
    const tooltip = page.getByRole("tooltip");
    const leave = async () => {
      await page.mouse.move(700, 500);
      await expect(tooltip).toHaveCount(0);
    };
    const view = page.viewportSize() ?? { width: 0, height: 0 };

    for (const name of ["Undo", "Redo", "Theme"]) {
      await inHeader(name).hover();
      await expect(tooltip).toHaveCount(1);
      const box = await tooltip.boundingBox();
      if (box === null) throw new Error("tooltip has no box");
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(view.width);
      expect(box.y + box.height).toBeLessThanOrEqual(view.height);
      // nothing covers it: its ends and middle are the topmost element
      const uncovered = await tooltip.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const y = r.top + r.height / 2;
        return [r.left + 2, r.left + r.width / 2, r.right - 2].map((x) =>
          el.contains(document.elementFromPoint(x, y)),
        );
      });
      expect(uncovered, name).toEqual([true, true, true]);
      await leave();
    }

    await inHeader("Undo").click();
    await undoCountIs(page, 0);
    await leave();
    await inHeader("Theme").click();
    await page
      .getByRole("menuitemradio", {
        name: scheme === "light" ? "Light" : "Dark",
      })
      .click();
    await leave();

    // Escape closes the menu and hands the focus back with the pointer still on the button
    await inHeader("Theme").click();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await leave();
  });

test("F-209 UX-01 QA-10: Undo and Redo keep their place while a save runs", async ({
  page,
}) => {
  await openStoredFixture(page, "Steady header");
  const header = page.locator(".app-header");
  const label = header.locator(".save-state");
  for (const [width, height, name] of [
    [1440, 900, "REPORT"],
    [1024, 768, "SUMMARY"],
  ] as const) {
    await page.setViewportSize({ width, height });
    await storedFiles(page);
    await expect(label).toHaveText("Saved in this browser");
    // every frame's save label and Undo position, as the save label is up for a few hundred ms only
    await page.evaluate(() => {
      const log: [string, number][] = [];
      (window as unknown as { headerLog: [string, number][] }).headerLog = log;
      const sample = () => {
        const state = document.querySelector(".app-header .save-state");
        const undo = document.querySelector('.app-header [aria-label="Undo"]');
        if (state && undo)
          log.push([state.textContent ?? "", undo.getBoundingClientRect().x]);
        requestAnimationFrame(sample);
      };
      sample();
    });
    const frames = () =>
      page.evaluate(
        () =>
          (window as unknown as { headerLog: [string, number][] }).headerLog,
      );
    await applyThroughStore(page, {
      kind: "createProcess",
      name,
      caller: "main.nf",
    });
    await expect
      .poll(async () => {
        const seen = (await frames()).map(([text]) => text);
        const saving = seen.indexOf("Saving…");
        return saving >= 0 && seen.includes("Saved in this browser", saving);
      })
      .toBe(true);
    const log = await frames();
    expect(new Set(log.map(([, x]) => x)).size, `${width} px`).toBe(1);
  }
});
