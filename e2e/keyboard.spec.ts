// F-701: keyboard coverage and accessibility (UX-70, QA-11, ADR 0105).
import { join } from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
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
import { showFiles } from "./files.ts";
import {
  currentFiles,
  engineFiles,
  historyStatus,
  openStoredFixture,
  pressUndo,
} from "./history.ts";
import { caseFiles, projectFiles } from "./palette-add.ts";
import { readFile } from "./projects.ts";
import { resize, WIDE } from "./read-only.ts";

const CASES = join(REPO_ROOT, "tools/oracle/cases");
const DROP_START = join(CASES, "f320-drop-start");
const SOURCE = "main.nf#/greeting_file";

const main = async (page: Page) => (await readFile(page, "main.nf")) ?? "";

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

/**
 * Waits until the viewport and every node have stopped moving: two samples a quarter of a second apart agree. A project
 * made in the test shows the blank project's one node first, then the fixture's graph, which ELK places and the canvas
 * fits a moment later, so the boxes being still for a few frames (`layoutSettled`) doesn't yet mean the layout is final.
 */
async function canvasStill(page: Page): Promise<void> {
  let last = "";
  await expect
    .poll(
      async () => {
        const now = await page.evaluate(() =>
          [
            document.querySelector(".react-flow__viewport"),
            ...document.querySelectorAll(".react-flow__node"),
          ]
            .map((el) => (el as HTMLElement).style.transform)
            .join(";"),
        );
        const still = now === last;
        last = now;
        return still;
      },
      { intervals: [250], timeout: 15_000 },
    )
    .toBe(true);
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
  const dropInput = caseFiles("f320-drop-input");
  const dialog = await openConnect(page, SOURCE);
  await page.keyboard.press("Tab");
  await dialog.getByRole("listbox").focus();
  await page.keyboard.press("ArrowDown");
  await expect(dialog.getByRole("option", { selected: true })).toContainText(
    "New input on COUNT",
  );
  await page.keyboard.press("Enter");
  await expect
    .poll(() => engineFiles(page, Object.keys(dropInput)))
    .toEqual(dropInput);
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
  // the graph's first placement may still be under way (the blank project's node can have kept its place), so lay it
  // out and fit it once here: that is the state L and F restore below
  await page.keyboard.press("l");
  await layoutSettled(page);
  await canvasStill(page);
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
  // L lays the nodes out again: a node moved with the arrow keys goes back. Connect… selected it, and a second Enter
  // would open its edit popup, which swallows the keys that follow.
  await expect(node(page, SOURCE)).toHaveClass(/selected/);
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
  await page.locator(".monaco-editor .view-lines").click();
  // a click before Monaco has taken its focus would leave the letters with the page
  await expect(editor(page)).toHaveClass(/\bfocused\b/);
  // The page's key handler calls preventDefault when it fits or lays out, and a window listener runs after it. The zoom
  // can't be the check: the letters edit the file, and the canvas fits to the edited graph a moment later.
  await page.evaluate(() => {
    const seen: { key: string; prevented: boolean }[] = [];
    (window as unknown as { keysSeen: typeof seen }).keysSeen = seen;
    window.addEventListener("keydown", (e) =>
      seen.push({ key: e.key, prevented: e.defaultPrevented }),
    );
  });
  const lines = page.locator(".monaco-editor .view-lines");
  const before = (await lines.textContent()) ?? "";
  await page.keyboard.press("l");
  await page.keyboard.press("f");
  // both letters went into the file
  await expect
    .poll(async () => ((await lines.textContent()) ?? "").length)
    .toBe(before.length + 2);
  expect(
    await page.evaluate(
      () =>
        (
          window as unknown as {
            keysSeen: { key: string; prevented: boolean }[];
          }
        ).keysSeen,
    ),
  ).toEqual([
    { key: "l", prevented: false },
    { key: "f", prevented: false },
  ]);
});

test("F-701 UX-70: / with the Files view showing switches to Components and focuses the search", async ({
  page,
}) => {
  await openStoredFixture(page, "kb-search-files", DROP_START);
  await showFiles(page);
  await expect(page.getByRole("tabpanel", { name: "Components" })).toBeHidden();
  await node(page, SOURCE).focus();
  await page.keyboard.press("/");
  await expect(
    page.getByRole("searchbox", { name: "Search components" }),
  ).toBeFocused();
  await expect(
    page.getByRole("tabpanel", { name: "Components" }),
  ).toBeVisible();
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

/** Presses Tab until `locator` has the focus: the proof that the keyboard reaches it (`key` is Shift+Tab to go backwards). */
async function tabTo(page: Page, locator: Locator, key = "Tab") {
  const handle = await locator.elementHandle({ timeout: 5000 });
  if (handle === null) throw new Error("no element to tab to");
  for (let i = 0; i < 400; i++) {
    if (await handle.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(key);
  }
  throw new Error(`${String(locator)} is not reachable with Tab`);
}

/** Types into the focused field, replacing what it holds. */
async function replaceWith(page: Page, text: string) {
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(text);
}

test("F-701 step 1 UX-70 QA-11: build Hello world from blank with only the keyboard; the files equal f701-keyboard-hello", async ({
  page,
}) => {
  test.setTimeout(240_000);
  // no pointer event may reach the page: a mouse press would make the proof worthless. A click is allowed only as
  // the browser's own activation of a button by Enter or Space: trusted, with no pointer (detail 0), right after
  // that key went down. `locator.click` is trusted with detail 1, `dispatchEvent` and `element.click()` are untrusted.
  await page.addInitScript(() => {
    const w = window as unknown as { __pointerEvents: number };
    w.__pointerEvents = 0;
    let activatedAt = Number.NEGATIVE_INFINITY;
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.isTrusted && (e.key === "Enter" || e.key === " "))
          activatedAt = performance.now();
      },
      true,
    );
    for (const type of ["pointerdown", "mousedown", "mouseup", "click"])
      window.addEventListener(
        type,
        (e) => {
          const byKey =
            type === "click" &&
            e.isTrusted &&
            (e as MouseEvent).detail === 0 &&
            performance.now() - activatedAt < 1000;
          if (!byKey) w.__pointerEvents++;
        },
        true,
      );
  });
  await page.goto("./");
  await expect(
    page.getByRole("button", { name: "New project…" }).first(),
  ).toBeVisible();
  // the project: Start blank, with no docs publishing or metro map
  await tabTo(page, page.getByRole("button", { name: "New project" }).first());
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "New project" });
  await expect(dialog).toBeVisible();
  await replaceWith(page, "Keyboard hello");
  for (const box of ["Publish docs to GitHub Pages", "Generate metro map"]) {
    await tabTo(page, dialog.getByRole("checkbox", { name: box }));
    await page.keyboard.press("Space");
  }
  await tabTo(page, dialog.getByRole("button", { name: "Create" }));
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(
    page.locator('.workflow-canvas[data-canvas-state="ready"]'),
  ).toBeVisible();
  // the params
  const popupDialog = page.getByRole("dialog");
  await tabTo(page, page.getByRole("group", { name: /^params/ }));
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(popupDialog).toBeVisible();
  await tabTo(page, popupDialog.getByRole("button", { name: "Add param" }));
  await page.keyboard.press("Enter");
  const row = popupDialog.getByRole("tabpanel").getByRole("listitem");
  await tabTo(page, row.getByRole("textbox", { name: "Param name" }));
  await page.keyboard.type("greeting");
  await tabTo(page, row.getByRole("textbox", { name: /^Default of param/ }));
  await page.keyboard.type("Hello, world!");
  await tabTo(page, popupDialog.getByRole("button", { name: "Apply" }));
  await page.keyboard.press("Enter");
  await expect(popupDialog).toBeHidden();
  // the factory
  const palette = page.getByRole("tabpanel", { name: "Components" });
  await tabTo(
    page,
    palette.getByRole("button", { name: "Channel factories", exact: true }),
    "Shift+Tab",
  );
  await page.keyboard.press("Enter");
  await tabTo(page, palette.getByRole("button", { name: "of", exact: true }));
  await page.keyboard.press("Enter");
  await expect(page.locator(".react-flow__node")).toHaveCount(2);
  await tabTo(page, page.getByRole("group", { name: /^channel\.of/ }));
  await page.keyboard.press("Enter");
  await expect(popupDialog).toBeVisible();
  await tabTo(page, popupDialog.getByRole("button", { name: "Add argument" }));
  await page.keyboard.press("Enter");
  const arg = popupDialog.getByRole("tabpanel").getByRole("listitem");
  // the value is an expression, not a string: ArrowRight picks the second radio of the group
  await tabTo(page, arg.getByRole("radio", { name: "String" }));
  await page.keyboard.press("ArrowRight");
  await expect(arg.getByRole("radio", { name: "Expr" })).toBeChecked();
  // the mode control comes before the value now, so the value is the next stop
  await tabTo(page, arg.getByRole("textbox", { name: /^Value of argument/ }));
  await page.keyboard.type("params.greeting");
  await tabTo(page, popupDialog.getByRole("button", { name: "Apply" }));
  await page.keyboard.press("Enter");
  await expect(popupDialog).toBeHidden();
  // the process: it keeps the name and the path the palette gives it
  await tabTo(
    page,
    palette.getByRole("button", { name: "Process", exact: true }),
    "Shift+Tab",
  );
  await page.keyboard.press("Enter");
  await expect(page.locator(".react-flow__node")).toHaveCount(3);
  await tabTo(page, page.getByRole("group", { name: /^NEW_PROCESS/ }));
  await page.keyboard.press("Enter");
  await expect(popupDialog).toBeVisible();
  const panel = popupDialog.getByRole("tabpanel");
  await tabTo(page, panel.getByRole("textbox", { name: "Process name" }));
  await replaceWith(page, "SAY_HELLO");
  await tabTo(page, panel.getByRole("button", { name: "Add input" }));
  await page.keyboard.press("Enter");
  await tabTo(page, panel.getByRole("button", { name: "Add output" }));
  await page.keyboard.press("Enter");
  const input = panel.getByRole("region", { name: "Inputs" });
  await tabTo(
    page,
    input.getByRole("textbox", { name: "Input name" }),
    "Shift+Tab",
  );
  await page.keyboard.type("greeting");
  await tabTo(page, input.getByRole("combobox", { name: "Input type" }));
  await replaceWith(page, "String");
  const output = panel.getByRole("region", { name: "Outputs" });
  await tabTo(page, output.getByRole("textbox", { name: "Output value" }));
  await page.keyboard.type("greeting.txt");
  const script = panel.getByRole("textbox", { name: "Script", exact: true });
  await tabTo(page, script);
  await replaceWith(page, '"""\necho \'${greeting}\' > greeting.txt\n"""');
  await tabTo(page, popupDialog.getByRole("button", { name: "Apply" }));
  await page.keyboard.press("Enter");
  await expect(popupDialog).toBeHidden();
  // the connection: Connect… from the factory's menu (Shift+F10)
  const connect = async (from: RegExp) => {
    await tabTo(page, page.getByRole("group", { name: from }));
    await page.keyboard.press("Shift+F10");
    // a menu moves its focus with the arrow keys
    await tabTo(
      page,
      page.getByRole("menuitem", { name: "Connect…" }),
      "ArrowDown",
    );
    await page.keyboard.press("Enter");
    const choices = page.getByRole("dialog").getByRole("option");
    await expect(choices.first()).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toBeHidden();
  };
  await connect(/^channel\.of/);
  // the output
  const paramsCategory = palette.getByRole("button", {
    name: "Params & outputs",
    exact: true,
  });
  await tabTo(page, paramsCategory, "Shift+Tab");
  // it starts open (ADR 0103): Enter opens it only if something closed it
  if ((await paramsCategory.getAttribute("aria-expanded")) === "false")
    await page.keyboard.press("Enter");
  await tabTo(
    page,
    palette.getByRole("button", { name: "Output", exact: true }),
  );
  await page.keyboard.press("Enter");
  await expect(page.locator(".react-flow__node")).toHaveCount(4);
  await connect(/^SAY_HELLO/);
  // the output keeps the name and the path Hello world gives it (the variables are named by the engine)
  await tabTo(page, page.getByRole("group", { name: /^output, publish/ }));
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(popupDialog).toBeVisible();
  const outputs = popupDialog.getByRole("tabpanel");
  await tabTo(page, outputs.getByRole("textbox", { name: "Output name" }));
  await replaceWith(page, "greeting_file");
  await tabTo(
    page,
    outputs.getByRole("textbox", { name: /^Published path of output/ }),
  );
  await replaceWith(page, "greetings");
  await tabTo(page, popupDialog.getByRole("button", { name: "Apply" }));
  await page.keyboard.press("Enter");
  await expect(popupDialog).toBeHidden();
  // the files are what the oracle case holds, which lints clean and runs with -stub
  await expect
    .poll(() => projectFiles(page))
    .toEqual(caseFiles("f701-keyboard-hello"));
  expect(
    await page.evaluate(
      () => (window as unknown as { __pointerEvents: number }).__pointerEvents,
    ),
  ).toBe(0);
});
