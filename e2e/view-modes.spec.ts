import {
  type Dialog,
  expect,
  type Locator,
  type Page,
  test,
} from "@playwright/test";
import { VISUAL_TAG } from "./browsers.ts";
import {
  canvasReady,
  expectBaseline,
  layoutSettled,
  openFixture,
  openProject,
  openWorkflow,
} from "./canvas.ts";
import {
  appendToLine,
  canvasIds,
  clickCode,
  editor,
  expectCodeUnscrolled,
  F208_AFTER,
  F208_BEFORE,
  fileText,
  GREETED_LINE,
  insertAfterLine,
  lineNumberOf,
  openCodeFixture,
  radio,
  syncStatus,
} from "./code-view.ts";
import {
  appStarted,
  createProjectInUi,
  readFile,
  reopenAfterReload,
  saveState,
  switcher,
  type WorkspaceHook,
} from "./projects.ts";
import { createFromTemplate } from "./templates.ts";

const mode = (page: Page) => page.locator("#canvas-panel");

test("F-208 step 1 UX-27 AR-30: the toggle switches the active tab between Graph, Split and Code, and each tab keeps its own mode", async ({
  page,
}) => {
  await page.goto("./");
  await openFixture(page);
  await canvasReady(page);
  await openWorkflow(page, "workflows.nf", "SHOUT");
  await canvasReady(page);
  const main = page.getByRole("tab", { name: "main.nf" });
  const shout = page.getByRole("tab", { name: "SHOUT" });
  const canvas = page.locator(".canvas-area .react-flow");
  const code = page.locator(".code-pane");

  await expect(mode(page)).toHaveAttribute("data-view-mode", "graph");
  await expect(radio(page, "Graph")).toHaveAttribute("aria-checked", "true");
  await expect(code).toHaveCount(0);

  await radio(page, "Split").click();
  await expect(mode(page)).toHaveAttribute("data-view-mode", "split");
  await expect(radio(page, "Split")).toHaveAttribute("aria-checked", "true");
  await expect(canvas).toBeVisible();
  await expect(code).toBeVisible();
  await expect(code).toHaveAccessibleName("Code of workflows.nf");

  await radio(page, "Code").click();
  await expect(mode(page)).toHaveAttribute("data-view-mode", "code");
  await expect(code).toBeVisible();
  await expect(canvas).toHaveCount(0);

  // the other tab is still in Graph mode, and this one keeps Code
  await main.click();
  await expect(mode(page)).toHaveAttribute("data-view-mode", "graph");
  await expect(code).toHaveCount(0);
  await canvasReady(page);
  await shout.click();
  await expect(mode(page)).toHaveAttribute("data-view-mode", "code");
  await expect(radio(page, "Code")).toHaveAttribute("aria-checked", "true");
  await expect(code).toHaveAccessibleName("Code of workflows.nf");

  // the arrow keys move along the radios
  await radio(page, "Code").focus();
  await page.keyboard.press("ArrowLeft");
  await expect(radio(page, "Split")).toBeFocused();
  await expect(mode(page)).toHaveAttribute("data-view-mode", "split");
});

test("UX-27 ADR-0127: a workflow opened after picking Split opens in Split", async ({
  page,
}) => {
  await page.goto("./");
  await openFixture(page);
  await canvasReady(page);
  await radio(page, "Split").click();
  await openWorkflow(page, "workflows.nf", "SHOUT");
  await canvasReady(page);
  await expect(mode(page)).toHaveAttribute("data-view-mode", "split");
  await expect(radio(page, "Split")).toHaveAttribute("aria-checked", "true");
  await expect(page.locator(".code-pane")).toBeVisible();
});

test("F-208 step 1 UX-70: G, S and C switch the mode; the same letters typed into the palette search do not", async ({
  page,
}) => {
  await page.goto("./");
  await openFixture(page);
  await canvasReady(page);
  await page.locator("main").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("s");
  await expect(mode(page)).toHaveAttribute("data-view-mode", "split");
  await page.keyboard.press("C");
  await expect(mode(page)).toHaveAttribute("data-view-mode", "code");
  await page.keyboard.press("g");
  await expect(mode(page)).toHaveAttribute("data-view-mode", "graph");
  await page.keyboard.press("Control+c");
  await expect(mode(page)).toHaveAttribute("data-view-mode", "graph");

  const search = page.getByRole("searchbox", { name: "Search components" });
  await search.click();
  await page.keyboard.type("gsc");
  await expect(search).toHaveValue("gsc");
  await expect(mode(page)).toHaveAttribute("data-view-mode", "graph");
});

test("F-208 UX-27: a Code view that fails to load leaves the rest of the app working", async ({
  page,
}) => {
  await page.route("**/code-editor-*.js", (route) => route.abort());
  await page.goto("./");
  await openFixture(page);
  await canvasReady(page);
  const message = page.getByText(
    "The code editor couldn't load. Reload the page.",
  );
  await radio(page, "Split").click();
  await expect(message).toBeVisible();
  await expect(page.locator(".canvas-area .react-flow")).toBeVisible();
  await expect(page.getByRole("tab", { name: "main.nf" })).toBeVisible();
  await radio(page, "Code").click();
  await expect(message).toBeVisible();
  await expect(page.getByRole("tab", { name: "main.nf" })).toBeVisible();
  await expect(
    page.getByRole("radiogroup", { name: "View mode" }),
  ).toBeVisible();
  await radio(page, "Graph").click();
  await expect(page.locator(".canvas-area .react-flow")).toBeVisible();
});

test("F-208 UX-70 QA-11: G, S and C do nothing while the New project dialog is open", async ({
  page,
}) => {
  await page.goto("./");
  await openFixture(page);
  await canvasReady(page);
  await expect(mode(page)).toHaveAttribute("data-view-mode", "graph");
  await switcher(page).click();
  await page
    .locator(".project-panel")
    .getByRole("button", { name: "New project…" })
    .click();
  const dialog = page.getByRole("dialog", { name: "New project" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).focus();
  for (const key of ["c", "s"]) {
    await page.keyboard.press(key);
    await expect(mode(page)).toHaveAttribute("data-view-mode", "graph");
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

async function openSplit(page: Page): Promise<void> {
  await page.goto("./");
  await openCodeFixture(page);
  await canvasReady(page);
  await radio(page, "Split").click();
  await expect(editor(page)).toBeVisible();
}

test("F-208 UX-70 QA-11: G, S and C typed into the code editor are text, not shortcuts", async ({
  page,
}) => {
  await openSplit(page);
  await clickCode(page);
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("gsc");
  await expect(editor(page)).toContainText("gsc");
  await expect(mode(page)).toHaveAttribute("data-view-mode", "split");
});

test("F-208 UX-70 QA-11: a letter pressed with the editor's context menu open does not switch the mode", async ({
  page,
}) => {
  await openSplit(page);
  await clickCode(page, { button: "right" });
  await expect(page.locator(".context-view")).toBeVisible();
  await page.keyboard.press("g");
  await expect(mode(page)).toHaveAttribute("data-view-mode", "split");
});

test("F-208 step 2 UX-27: in Split mode a valid edit updates the graph", async ({
  page,
}) => {
  await openSplit(page);
  const before = await canvasIds(page);
  const line = lineNumberOf(F208_BEFORE, GREETED_LINE);
  await insertAfterLine(page, line, "shouted = SHOUT(greeted)");
  await expect(page.locator(".react-flow__node")).toHaveCount(
    before.length + 1,
  );
  const added = (await canvasIds(page)).filter((id) => !before.includes(id));
  expect(added).toEqual(["main.nf#/shouted"]);
  await expect(syncStatus(page)).toHaveAttribute("data-sync", "idle");
  await expect(page.getByRole("contentinfo")).toContainText(
    `${before.length + 1} nodes`,
  );
  expect(await readFile(page, "main.nf")).toBe(fileText(F208_AFTER));
});

test("F-208 IO-01 ADR-0112: leaving with a Code view draft that doesn't parse asks first; with everything saved a reload doesn't", async ({
  page,
}) => {
  await page.goto("./");
  await createProjectInUi(page, "Draft guard");
  await page.evaluate(async (text) => {
    const engine = (window as unknown as { nfBuilderEngine: WorkspaceHook })
      .nfBuilderEngine;
    await engine.writeFiles([{ path: "main.nf", text }]);
  }, fileText(F208_BEFORE));
  await canvasReady(page);
  await radio(page, "Code").click();
  await expect(editor(page)).toBeVisible();
  await expect(saveState(page)).toHaveText("Saved in this browser");
  await appendToLine(page, lineNumberOf(F208_BEFORE, GREETED_LINE), " )");
  await expect(syncStatus(page)).toHaveAttribute("data-sync", "refused");
  // the draft is only in the editor: a reload is held at a beforeunload dialog, and dismissing it stays on the page
  const dialogs: string[] = [];
  const onDialog = (d: Dialog) => {
    dialogs.push(d.type());
    void d.dismiss();
  };
  page.on("dialog", onDialog);
  await page.evaluate(() => setTimeout(() => window.location.reload(), 0));
  await expect.poll(() => dialogs).toEqual(["beforeunload"]);
  await expect(syncStatus(page)).toHaveAttribute("data-sync", "refused");
  page.off("dialog", onDialog);
  // leaving anyway loses the draft: after the reload the project holds the text it had before
  page.once("dialog", (d) => void d.accept());
  await page.reload();
  await appStarted(page);
  await reopenAfterReload(page);
  await canvasReady(page);
  expect(await readFile(page, "main.nf")).toBe(fileText(F208_BEFORE));
  // a valid edit is saved, and then a reload doesn't ask
  await radio(page, "Code").click();
  await expect(editor(page)).toBeVisible();
  await appendToLine(
    page,
    lineNumberOf(F208_BEFORE, GREETED_LINE),
    " // saved",
  );
  await expect(syncStatus(page)).toHaveAttribute("data-sync", "idle");
  await expect(saveState(page)).toHaveText("Saved in this browser");
  let prompted = false;
  page.on("dialog", (d) => {
    prompted = d.type() === "beforeunload";
    void d.dismiss();
  });
  await page.reload();
  await appStarted(page);
  expect(prompted).toBe(false);
  await expect(page.locator("main.welcome")).toBeVisible();
});

test("F-208 step 2 AR-24 ADR-0039: an invalid edit shows a diagnostic and leaves the graph unchanged", async ({
  page,
}) => {
  await openSplit(page);
  const ids = await canvasIds(page);
  const original = fileText(F208_BEFORE);
  const line = lineNumberOf(F208_BEFORE, GREETED_LINE);
  await appendToLine(page, line, " )");
  await expect(syncStatus(page)).toHaveAttribute("data-sync", "refused");
  await expect(syncStatus(page)).toContainText("Not applied");
  await expect(syncStatus(page)).toContainText(
    "The graph shows the last version that parsed.",
  );
  await expect(page.locator(".squiggly-error").first()).toBeVisible();
  expect(await canvasIds(page)).toEqual(ids);
  expect(await readFile(page, "main.nf")).toBe(original);
  // removing the token makes the text parse again, and the diagnostic goes
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await expect(syncStatus(page)).toHaveAttribute("data-sync", "idle");
  await expect(page.locator(".squiggly-error")).toHaveCount(0);
  expect(await canvasIds(page)).toEqual(ids);
});

test("F-208 UX-27: an engine-side change to the file updates an editor with no pending edit", async ({
  page,
}) => {
  await openSplit(page);
  await expect(editor(page)).not.toContainText("SHOUT(greeted)");
  await page.evaluate(async (text) => {
    const hook = (
      window as unknown as {
        nfBuilderWorkspace: {
          apply(command: unknown): Promise<{ ok: boolean }>;
        };
      }
    ).nfBuilderWorkspace;
    const outcome = await hook.apply({
      kind: "replaceFileText",
      path: "main.nf",
      text,
    });
    if (!outcome.ok) throw new Error("the change was refused");
  }, fileText(F208_AFTER));
  // Monaco draws only the lines in view, so scroll to the end of the file
  await clickCode(page);
  await page.keyboard.press("ControlOrMeta+End");
  await expect(editor(page)).toContainText("SHOUT(greeted)");
  await expect(syncStatus(page)).toHaveAttribute("data-sync", "idle");
});

test("F-208 IO-01: a Code view edit survives a reload", async ({ page }) => {
  await page.goto("./");
  await createProjectInUi(page, "Code edit");
  await page.evaluate(async (text) => {
    const engine = (window as unknown as { nfBuilderEngine: WorkspaceHook })
      .nfBuilderEngine;
    await engine.writeFiles([{ path: "main.nf", text }]);
  }, fileText(F208_BEFORE));
  await canvasReady(page);
  await radio(page, "Code").click();
  await expect(editor(page)).toBeVisible();
  const line = lineNumberOf(F208_BEFORE, GREETED_LINE);
  await insertAfterLine(page, line, "shouted = SHOUT(greeted)");
  await expect(syncStatus(page)).toHaveAttribute("data-sync", "idle");
  await expect(saveState(page)).toHaveText("Saved in this browser");
  await page.reload();
  await reopenAfterReload(page);
  await canvasReady(page);
  await expect.poll(() => readFile(page, "main.nf")).toBe(fileText(F208_AFTER));
});

test("F-208 UX-27 ADR-0003: Nextflow highlighting gives a keyword and an identifier different token classes", async ({
  page,
}) => {
  await openSplit(page);
  // the design's code theme gives identifiers the default colour, so Monaco merges one with the text around it
  const tokenClass = async (text: RegExp) =>
    page
      .locator(".monaco-editor .view-line span[class^='mtk']")
      .filter({ hasText: text })
      .first()
      .getAttribute("class");
  await expect(
    page.locator(".monaco-editor .view-line span[class^='mtk']").first(),
  ).toBeVisible();
  const keyword = await tokenClass(/^process$/);
  const identifier = await tokenClass(/\bname:/);
  expect(keyword).not.toBeNull();
  expect(identifier).not.toBeNull();
  expect(keyword).not.toBe(identifier);
});

test("F-208 ADR-0004 IO-01: a draft in one project never reaches another project's file", async ({
  page,
}) => {
  const a = fileText(F208_BEFORE);
  const b = a.replace("'ada', 'grace'", "'bob', 'carol'");
  expect(b).not.toBe(a);
  const write = (text: string) =>
    page.evaluate(async (t) => {
      const engine = (window as unknown as { nfBuilderEngine: WorkspaceHook })
        .nfBuilderEngine;
      await engine.writeFiles([{ path: "main.nf", text: t }]);
    }, text);
  await page.goto("./");
  await createProjectInUi(page, "Project A");
  await write(a);
  await canvasReady(page);
  await radio(page, "Code").click();
  await expect(editor(page)).toBeVisible();
  await appendToLine(page, lineNumberOf(F208_BEFORE, GREETED_LINE), " )");
  await expect(syncStatus(page)).toHaveAttribute("data-sync", "refused");

  // Project B's first tab opens in Code, the mode last chosen (ADR 0127), so no canvas is waited for
  await openProject(page, [{ path: "main.nf", text: b }]);
  await expect(radio(page, "Code")).toHaveAttribute("aria-checked", "true");
  await expect(editor(page)).toBeVisible();
  await expect(syncStatus(page)).toHaveAttribute("data-sync", "idle");
  await clickCode(page);
  await page.keyboard.press("ControlOrMeta+End");
  await expect(editor(page)).toContainText("'bob', 'carol'");
  // undo does not bring back A's draft, and an ordinary edit keeps B's own text
  await page.keyboard.press("ControlOrMeta+z");
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("// edited in project B");
  await expect(syncStatus(page)).toHaveAttribute("data-sync", "idle");
  await expect
    .poll(() => readFile(page, "main.nf"))
    .toBe(`${b}\n// edited in project B`);
});

test("F-208 UX-27: the sync status of one file's code does not carry over to another tab", async ({
  page,
}) => {
  await page.goto("./");
  await openFixture(page);
  await canvasReady(page);
  await openWorkflow(page, "workflows.nf", "SHOUT");
  await canvasReady(page);
  await radio(page, "Code").click();
  await expect(editor(page)).toBeVisible();
  await page.getByRole("tab", { name: "main.nf" }).click();
  await radio(page, "Code").click();
  await expect(editor(page)).toBeVisible();
  // line 24 of the f205 fixture is `greeted = GREET(ch_names, params.greeting)`
  await appendToLine(page, 24, " )");
  await expect(syncStatus(page)).toHaveAttribute("data-sync", "refused");
  await page.getByRole("tab", { name: "SHOUT" }).click();
  await expect(page.locator(".code-pane")).toHaveAccessibleName(
    "Code of workflows.nf",
  );
  await expect(syncStatus(page)).toHaveAttribute("data-sync", "idle");
  await expect(syncStatus(page)).toHaveText("");
});

test("F-208 UX-27: switching to Split fits the whole graph in the half-width pane", async ({
  page,
}) => {
  await page.goto("./");
  await openCodeFixture(page);
  await canvasReady(page);
  const inside = async () => {
    await layoutSettled(page);
    return page.evaluate(() => {
      const pane = document
        .querySelector(".canvas-area .react-flow")
        ?.getBoundingClientRect();
      if (pane === undefined) throw new Error("no canvas pane");
      return [...document.querySelectorAll(".react-flow__node")].map((el) => {
        const r = el.getBoundingClientRect();
        return (
          r.left >= pane.left - 1 &&
          r.right <= pane.right + 1 &&
          r.top >= pane.top - 1 &&
          r.bottom <= pane.bottom + 1
        );
      });
    });
  };
  expect((await inside()).every(Boolean)).toBe(true);
  await radio(page, "Split").click();
  await expect(editor(page)).toBeVisible();
  await expect.poll(async () => (await inside()).every(Boolean)).toBe(true);
  await radio(page, "Code").click();
  await radio(page, "Split").click();
  await expect(editor(page)).toBeVisible();
  await expect.poll(async () => (await inside()).every(Boolean)).toBe(true);
});

test("F-208 UX-27: the editor paints no current-line highlight while it is not focused", async ({
  page,
}) => {
  await openSplit(page);
  // a painted highlight is a `.current-line` element with a background colour
  const painted = () =>
    page
      .locator(".monaco-editor .current-line")
      .evaluateAll(
        (els) =>
          els.filter(
            (el) =>
              getComputedStyle(el).backgroundColor !== "rgba(0, 0, 0, 0)" &&
              el.getBoundingClientRect().height > 0,
          ).length,
      );
  await clickCode(page);
  await expect.poll(painted).toBeGreaterThan(0);
  await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
  await expect.poll(painted).toBe(0);
});

/**
 * The canvas toolbar's buttons that something else covers at their centre, that the minimap or the attribution overlaps,
 * or that lie partly outside the canvas.
 */
const toolbarCover = (page: Page) =>
  page.evaluate(() => {
    const canvas = document.querySelector(".workflow-canvas .react-flow");
    if (canvas === null) throw new Error("no canvas");
    const inside = canvas.getBoundingClientRect();
    const others = [
      ...canvas.querySelectorAll(
        ".react-flow__minimap, .react-flow__attribution",
      ),
    ]
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0);
    const buttons = [
      ...canvas.querySelectorAll(".react-flow__controls button"),
    ].map((button) => ({ button, r: button.getBoundingClientRect() }));
    const names = (which: (b: (typeof buttons)[number]) => boolean) =>
      buttons.filter(which).map((b) => b.button.getAttribute("aria-label"));
    return {
      count: buttons.length,
      covered: names(
        ({ button, r }) =>
          !button.contains(
            document.elementFromPoint(
              r.left + r.width / 2,
              r.top + r.height / 2,
            ),
          ),
      ),
      overlapped: names(({ r }) =>
        others.some(
          (o) =>
            r.left < o.right &&
            o.left < r.right &&
            r.top < o.bottom &&
            o.top < r.bottom,
        ),
      ),
      outside: names(
        ({ r }) =>
          r.left < inside.left ||
          r.right > inside.right ||
          r.top < inside.top ||
          r.bottom > inside.bottom,
      ),
    };
  });

for (const { width, height } of [
  { width: 1440, height: 900 },
  { width: 1200, height: 800 },
  { width: 1024, height: 768 },
]) {
  test(`F-719 UX-26: at ${width}x${height} the canvas toolbar is whole and nothing covers it`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto("./");
    await createFromTemplate(page, "Hello world", "Narrow canvas");
    await canvasReady(page);
    const minimap = page.locator(".react-flow__minimap");
    const attribution = page.locator(".react-flow__attribution");
    const clear = { count: 5, covered: [], overlapped: [], outside: [] };
    for (const view of ["Graph", "Split", "Graph"] as const) {
      await radio(page, view).click();
      if (view === "Split") await expect(editor(page)).toBeVisible();
      await layoutSettled(page);
      // the canvas has room for the minimap in Graph view from 1200 px, and never in Split view at these widths
      await expect(minimap).toBeVisible({
        visible: view === "Graph" && width >= 1200,
      });
      await expect(attribution).toBeVisible();
      await expect.poll(() => toolbarCover(page)).toEqual(clear);
      // at 1024 px the Split canvas hides the zoom percentage from sight only
      if (view === "Split" && width === 1024)
        await expect(page.locator(".react-flow__controls")).toMatchAriaSnapshot(
          "- text: /Zoom level \\d+%/",
        );
    }
  });
}

/** Waits for the editor, Shiki's token colours and a settled layout, then hides what blinks or follows focus. */
async function visualReady(page: Page): Promise<Locator[]> {
  await expect(editor(page)).toBeVisible();
  await expect
    .poll(async () =>
      page
        .locator(".monaco-editor .view-line span[class^='mtk']")
        .evaluateAll(
          (els) => new Set(els.map((el) => el.getAttribute("class"))).size,
        ),
    )
    .toBeGreaterThan(2);
  // the web fonts are in and Monaco has measured them (it measures again on a late font)
  await page.evaluate(() => document.fonts.ready);
  await layoutSettled(page);
  await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
  // Monaco shows its overlay scrollbar while the pointer is over the editor and for a moment after the editor is laid
  // out, then fades it: move the pointer away and wait for the fade
  await page.mouse.move(0, 0);
  await expect
    .poll(() =>
      page
        .locator(".monaco-editor .scrollbar.vertical")
        .evaluateAll((els) =>
          els.every((el) => el.classList.contains("invisible")),
        ),
    )
    .toBe(true);
  await expectCodeUnscrolled(page);
  return [page.locator(".monaco-editor .cursors-layer")];
}

test.describe("F-208 views, visual", () => {
  test(
    "F-208 UX-27: Split and Code views match their approved baselines",
    { tag: VISUAL_TAG },
    async ({ page }, testInfo) => {
      await page.goto("./");
      await openCodeFixture(page);
      await canvasReady(page);
      const centre = page.locator(".column-centre");
      const problems: string[] = [];
      const check = async (name: string, mask: Locator[]) => {
        try {
          await expectBaseline(page, testInfo, `view-modes-${name}.png`, {
            target: centre,
            mask,
          });
        } catch (error) {
          problems.push(String(error instanceof Error ? error.message : error));
        }
      };
      await radio(page, "Split").click();
      await check("split", await visualReady(page));
      await radio(page, "Code").click();
      await check("code", await visualReady(page));
      await radio(page, "Split").click();
      await appendToLine(page, lineNumberOf(F208_BEFORE, GREETED_LINE), " )");
      await expect(syncStatus(page)).toHaveAttribute("data-sync", "refused");
      await expect(page.locator(".squiggly-error").first()).toBeVisible();
      await check("split-refused", await visualReady(page));
      expect(problems, problems.join("\n")).toEqual([]);
    },
  );
});
