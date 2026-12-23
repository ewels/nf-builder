// The Problems, CodeViews and ReadOnly artboards (F-717, ADR 0103, ADR 0111): the problems panel's rows, filters and
// groups, the code view's status line and Split hint, and the read-only header, note and layout.

import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { unzipSync } from "fflate";
import { expectNoAxeViolations } from "./a11y.ts";
import { VISUAL_TAG } from "./browsers.ts";
import {
  canvasReady,
  layoutSettled,
  node,
  openProject,
  selectNode,
} from "./canvas.ts";
import {
  appendToLine,
  clickCode,
  codeStatus,
  editor,
  expectCodeUnscrolled,
  F208_BEFORE,
  GREETED_LINE,
  lineNumberOf,
  openCodeFixture,
  radio,
  syncStatus,
} from "./code-view.ts";
import {
  baselineCollector,
  freshPage,
  grantPersistence,
  heightOf,
  SCHEMES,
  style,
} from "./design.ts";
import { detailsReady } from "./details.ts";
import { type EngineHook, readProject } from "./engine.ts";
import { showFiles } from "./files.ts";
import { SIDECAR } from "./layout.ts";
import { openF605, openPathInUi } from "./markdown.ts";
import {
  F309_FIXTURE,
  problemGroupToggle,
  problemRow,
  problemsFilter,
  problemsPanel,
  problemsReady,
  severityFilter,
  statusCount,
} from "./problems.ts";
import {
  appStarted,
  createProjectInUi,
  readFile,
  reopenAfterReload,
  saveState,
} from "./projects.ts";
import {
  horizontalOverflow,
  NOTE_TEXT,
  openStoredCanvas,
  readOnlyNote,
  resize,
  WIDE,
} from "./read-only.ts";
import { createFromTemplate } from "./templates.ts";
import { tokenColour } from "./tokens.ts";

const BROKEN = "process {\n";

/** The F-309 fixture plus a file that doesn't parse: an error group (broken.nf) and a warning group (main.nf). */
async function openWithError(page: Page): Promise<void> {
  await page.goto("./");
  await openProject(page, [
    ...readProject(F309_FIXTURE),
    { path: "broken.nf", text: BROKEN },
  ]);
  await expect(problemsReady(page)).toBeVisible();
  await expect(statusCount(page, "problems")).toHaveAttribute(
    "data-severity",
    "error",
  );
}

test("F-717 step 1 UX-03 QA-12: problem rows sit in fixed columns with a one-line message, a tooltip, a secondary quick fix, line:col and rule", async ({
  page,
}) => {
  await openWithError(page);
  await statusCount(page, "problems").click();
  const panel = problemsPanel(page);
  const rows = problemRow(page);
  await expect(rows).toHaveCount(2);
  const boxes = async (selector: string) =>
    Promise.all(
      (await rows.all()).map(async (row) => {
        const box = await row.locator(selector).boundingBox();
        if (box === null) throw new Error(`no box for ${selector}`);
        return box;
      }),
    );
  const severity = await boxes(".problem-severity");
  const message = await boxes(".problem-message");
  const location = await boxes(".problem-location");
  const rule = await boxes(".problem-code");
  const left = (list: { x: number }[]) => list.map((b) => Math.round(b.x));
  expect(new Set(left(severity)).size).toBe(1);
  expect(new Set(left(location)).size).toBe(1);
  expect(new Set(left(rule)).size).toBe(1);
  expect(new Set(left(message)).size).toBe(1);
  for (let i = 0; i < 2; i++) {
    expect(severity[i]?.x).toBeLessThan(message[i]?.x ?? 0);
    expect((message[i]?.x ?? 0) + (message[i]?.width ?? 0)).toBeLessThanOrEqual(
      (location[i]?.x ?? 0) + 1,
    );
    expect(location[i]?.x).toBeLessThan(rule[i]?.x ?? 0);
  }
  for (const row of await rows.all()) expect(await heightOf(row)).toBe(32);
  const text = rows.first().locator(".problem-message");
  await expect(text).toHaveCSS("white-space", "nowrap");
  await expect(text).toHaveCSS("text-overflow", "ellipsis");

  const warning = problemRow(page, "deprecated-channel");
  const fix = warning.locator(".problem-fix");
  await expect(fix).toHaveClass(/btn-secondary/);
  expect(await heightOf(fix)).toBe(24);
  const fixBox = await fix.boundingBox();
  const messageBox = await warning.locator(".problem-message").boundingBox();
  const locationBox = await warning.locator(".problem-location").boundingBox();
  expect(fixBox?.x).toBeGreaterThanOrEqual(
    (messageBox?.x ?? 0) + (messageBox?.width ?? 0) - 1,
  );
  expect((fixBox?.x ?? 0) + (fixBox?.width ?? 0)).toBeLessThanOrEqual(
    (locationBox?.x ?? 0) + 1,
  );

  await warning.locator(".problem-message").hover();
  await expect(panel.getByRole("tooltip")).toHaveText(
    (await warning.locator(".problem-message").textContent()) ?? "",
  );
  await expect(
    problemRow(page, "syntax").locator('[data-severity-icon="error"]'),
  ).toBeVisible();
  await expect(warning.locator('[data-severity-icon="warning"]')).toBeVisible();
  await expect(rows.first().locator(".problem-severity")).toContainText(
    /Error|Warning/,
  );
  await expect(
    problemRow(page, "syntax").locator(".problem-severity"),
  ).toHaveText("Error");
  await expect(warning.locator(".problem-severity")).toHaveText("Warning");
});

test("F-717 step 1 UX-03 ADR-0103: the severity filter and the filter field narrow the rows; counts stay; the details link clears them", async ({
  page,
}) => {
  await openWithError(page);
  await statusCount(page, "problems").click();
  const panel = problemsPanel(page);
  const header = panel.locator(".problems-header");
  expect(await heightOf(header)).toBe(36);
  await expect(header).toHaveCSS(
    "background-color",
    await tokenColour(page, "--surface"),
  );
  expect(await style(header, "padding")).toBe("0px 8px 0px 12px");
  const field = await problemsFilter(page).boundingBox();
  expect(Math.round(field?.width ?? 0)).toBe(200);
  expect(Math.round(field?.height ?? 0)).toBe(28);
  await expect(panel.getByRole("tab", { name: "Problems 2" })).toBeVisible();
  await expect(
    panel.getByRole("button", { name: "Close problems panel" }),
  ).toBeVisible();

  const rows = problemRow(page);
  await expect(rows).toHaveCount(2);
  await severityFilter(page).getByRole("radio", { name: "Errors" }).click();
  await expect(rows).toHaveCount(1);
  await expect(problemRow(page, "syntax")).toHaveCount(1);
  await severityFilter(page).getByRole("radio", { name: "Warnings" }).click();
  await expect(rows).toHaveCount(1);
  await expect(problemRow(page, "deprecated-channel")).toHaveCount(1);
  await severityFilter(page).getByRole("radio", { name: "All" }).click();
  await expect(rows).toHaveCount(2);

  await problemsFilter(page).fill("DEPRECATED");
  await expect(rows).toHaveCount(1);
  await expect(problemRow(page, "deprecated-channel")).toHaveCount(1);
  await problemsFilter(page).fill("zzz-nothing");
  await expect(rows).toHaveCount(0);
  await expect(
    panel.getByText('No problems match "zzz-nothing"'),
  ).toBeVisible();
  // the totals do not follow the filter
  await expect(panel.getByRole("tab", { name: "Problems 2" })).toBeVisible();
  await expect(statusCount(page, "problems")).toHaveAccessibleName(
    "2 problems",
  );

  // the Suggestions tab has no Severity group; the text still narrows it
  await panel.getByRole("tab", { name: /^Suggestions/ }).click();
  await expect(severityFilter(page)).toHaveCount(0);
  await problemsFilter(page).fill("");
  await panel.getByRole("tab", { name: /^Problems/ }).click();
  await expect(rows).toHaveCount(2);

  // the details pane's link clears the filter and focuses the row
  await severityFilter(page).getByRole("radio", { name: "Errors" }).click();
  await problemsFilter(page).fill("syntax");
  await expect(rows).toHaveCount(1);
  await canvasReady(page);
  await node(page, "main.nf#/numbers").click();
  await page.getByRole("button", { name: "Show in problems panel" }).click();
  await expect(
    problemRow(page, "deprecated-channel").locator(".problem-go"),
  ).toBeFocused();
  await expect(problemsFilter(page)).toHaveValue("");
  await expect(
    severityFilter(page).getByRole("radio", { name: "All" }),
  ).toHaveAttribute("aria-checked", "true");
});

test("F-717 step 1 UX-03: the x closes the panel and returns focus to the opener", async ({
  page,
}) => {
  await openWithError(page);
  const opener = statusCount(page, "problems");
  await opener.focus();
  await page.keyboard.press("Enter");
  const close = problemsPanel(page).getByRole("button", {
    name: "Close problems panel",
  });
  await close.hover();
  await expect(page.getByRole("tooltip")).toHaveText("Close problems panel");
  await close.click();
  await expect(problemsPanel(page)).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test("F-717 step 1 UX-03 QA-11: file groups collapse and expand by click and by keyboard", async ({
  page,
}) => {
  await openWithError(page);
  await statusCount(page, "problems").click();
  const panel = problemsPanel(page);
  const rows = problemRow(page);
  await expect(rows).toHaveCount(2);
  const broken = problemGroupToggle(page, "broken.nf");
  await expect(broken).toHaveAttribute("aria-expanded", "true");
  await broken.click();
  await expect(broken).toHaveAttribute("aria-expanded", "false");
  await expect(rows).toHaveCount(1);
  await expect(problemRow(page, "syntax")).toHaveCount(0);
  // the count of the collapsed group stays
  await expect(broken.locator(".problems-file-count")).toHaveText("1");
  await broken.click();
  await expect(rows).toHaveCount(2);

  // ArrowUp from the first row reaches its head, Enter toggles it, ArrowDown comes back to the row
  const first = rows.first().locator(".problem-go");
  await first.focus();
  await page.keyboard.press("ArrowUp");
  await expect(broken).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(broken).toHaveAttribute("aria-expanded", "false");
  await expect(rows).toHaveCount(1);
  await expect(broken).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(problemGroupToggle(page, "main.nf")).toBeFocused();
  await page.keyboard.press("Space");
  await expect(problemGroupToggle(page, "main.nf")).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  await expect(rows).toHaveCount(0);
  // every group collapsed: the list is still one tab stop, on a head
  await panel.getByRole("button", { name: "Close problems panel" }).focus();
  await page.keyboard.press("Tab");
  await expect(panel.locator(".problems-list :focus")).toHaveCount(1);
  await expect(panel.locator(".problems-group-toggle:focus")).toHaveCount(1);
  await page.keyboard.press("Tab");
  await expect(panel.locator(":focus")).toHaveCount(0);
  await problemGroupToggle(page, "main.nf").focus();
  await page.keyboard.press("Enter");
  await expect(rows).toHaveCount(1);
  await broken.click();
  await expect(rows).toHaveCount(2);

  // one Tab stop in the list (the last head or row used): Tab from the close button enters it, Tab again leaves the panel
  await panel.getByRole("button", { name: "Close problems panel" }).focus();
  await page.keyboard.press("Tab");
  await expect(panel.locator(".problems-list :focus")).toHaveCount(1);
  await page.keyboard.press("Tab");
  await expect(panel.locator(":focus")).toHaveCount(0);
});

test("F-717 step 2 UX-27: the code view has a status line and no file-name strip", async ({
  page,
}) => {
  await page.goto("./");
  await openCodeFixture(page);
  await canvasReady(page);
  await radio(page, "Split").click();
  await expect(editor(page)).toBeVisible();
  await expect(page.locator(".code-pane-header")).toHaveCount(0);
  const status = codeStatus(page);
  expect(await heightOf(status)).toBe(26);
  const pane = await page.locator(".code-pane").boundingBox();
  const line = await status.boundingBox();
  expect(Math.round((line?.y ?? 0) + (line?.height ?? 0))).toBe(
    Math.round((pane?.y ?? 0) + (pane?.height ?? 0)),
  );
  await expect(status.locator(".code-status-language")).toHaveText("Nextflow");
  await expect(status).toContainText("Applied as written");
  await expect(status.locator(".code-status-position")).toHaveText(
    "Ln 1, Col 1",
  );

  // the cursor's place, at line 9, column 5
  await clickCode(page);
  await page.keyboard.press("ControlOrMeta+Home");
  for (let i = 0; i < 8; i++) await page.keyboard.press("ArrowDown");
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
  await expect(status.locator(".code-status-position")).toHaveText(
    "Ln 9, Col 5",
  );

  // a refused edit is told in the same line, and the note gives way to it
  await appendToLine(page, lineNumberOf(F208_BEFORE, GREETED_LINE), " )");
  await expect(syncStatus(page)).toHaveAttribute("data-sync", "refused");
  await expect(status).toContainText("Not applied");
  await expect(status.locator(".code-status-note")).toHaveCount(0);

  // a Markdown tab's Split view names its language
  await page.goto("./");
  await openF605(page);
  await page.getByRole("tab").first().waitFor();
  await openPathInUi(page, "README.md");
  await page.getByRole("radio", { name: "Split" }).click();
  await expect(editor(page)).toBeVisible();
  await expect(codeStatus(page).locator(".code-status-language")).toHaveText(
    "Markdown",
  );
});

test("F-717 step 2 UX-27: the Split canvas shows the hint, and selecting a node highlights its lines", async ({
  page,
}) => {
  await page.goto("./");
  await openCodeFixture(page);
  await canvasReady(page);
  const hint = page.getByText("Selecting a node highlights its lines");
  await expect(hint).toHaveCount(0);
  await radio(page, "Split").click();
  await expect(editor(page)).toBeVisible();
  await expect(hint).toBeVisible();
  // it clears the toolbar and the attribution
  const box = async (selector: string) =>
    page.locator(selector).first().boundingBox();
  const hintBox = await hint.boundingBox();
  const controls = await box(".react-flow__controls");
  const minimap = await box(".react-flow__minimap");
  const attribution = await box(".react-flow__attribution");
  const overlaps = (
    a: { x: number; y: number; width: number; height: number } | null,
    b: { x: number; y: number; width: number; height: number } | null,
  ) =>
    a !== null &&
    b !== null &&
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height;
  expect(overlaps(hintBox, controls)).toBe(false);
  // no minimap on this canvas (F-719), so the next comparison holds for want of a box; the 1600 px one below tests it
  await expect(page.locator(".react-flow__minimap")).toBeHidden();
  expect(overlaps(hintBox, minimap)).toBe(false);
  expect(overlaps(hintBox, attribution)).toBe(false);
  // at 1440 px the Split canvas has no minimap (F-719); at 1600 px it has, and the hint stays clear of it
  await page.setViewportSize({ width: 1600, height: 900 });
  await expect(page.locator(".react-flow__minimap")).toBeVisible();
  expect(
    overlaps(await hint.boundingBox(), await box(".react-flow__minimap")),
  ).toBe(false);
  await page.setViewportSize({ width: 1440, height: 900 });

  const host = page.locator(".code-editor-host");
  const rangeOf = (id: string) =>
    page.evaluate(async (id) => {
      const hook = (
        window as unknown as {
          nfBuilderEngine: {
            project(
              path: string,
              workflow: string | null,
            ): Promise<{
              projection: {
                nodes: {
                  id: string;
                  range: { line: number; endLine: number };
                }[];
              };
            }>;
          };
        }
      ).nfBuilderEngine;
      const { projection } = await hook.project("main.nf", null);
      const found = projection.nodes.find((n) => n.id === id);
      return found === undefined
        ? null
        : `${found.range.line}-${found.range.endLine}`;
    }, id);
  await expect(host).toHaveAttribute("data-node-lines", "");
  await selectNode(page, "main.nf#/greeted");
  const greeted = await rangeOf("main.nf#/greeted");
  expect(greeted).not.toBeNull();
  await expect(host).toHaveAttribute("data-node-lines", greeted ?? "");
  await expect(page.locator(".code-node-lines").first()).toBeVisible();
  await selectNode(page, "main.nf#/names");
  const names = await rangeOf("main.nf#/names");
  expect(names).not.toBe(greeted);
  await expect(host).toHaveAttribute("data-node-lines", names ?? "");
  // the focus stays on the canvas
  await expect(page.locator(".monaco-editor textarea")).not.toBeFocused();
  await page.locator(".react-flow__pane").click({ position: { x: 5, y: 5 } });
  await expect(host).toHaveAttribute("data-node-lines", "");
  await expect(page.locator(".code-node-lines")).toHaveCount(0);

  // the hint is for Split only
  await radio(page, "Graph").click();
  await expect(hint).toHaveCount(0);
});

const FRAMES = [
  { width: 800, height: 800 },
  { width: 390, height: 800 },
] as const;

test("F-717 step 3 UX-04 ADR-0103: the read-only header holds the mark, switcher, Read-only lock badge and Export .zip, and one click downloads the zip with the layout", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openStoredCanvas(page, "Design project");
  const revision = () =>
    page.evaluate(async () => {
      const hook = (
        window as unknown as {
          nfBuilderEngine: { diagnostics(): Promise<{ revision: number }> };
        }
      ).nfBuilderEngine;
      return (await hook.diagnostics()).revision;
    });
  const before = await revision();
  const sidecar = await readFile(page, SIDECAR);
  for (const size of FRAMES) {
    await resize(page, size);
    const header = page.getByRole("banner");
    // the read-only header draws its own mark, so wait for it before measuring
    await expect(header.locator(".read-only-badge")).toBeVisible();
    const mark = await header.locator(".brand svg").boundingBox();
    const switcher = await header
      .locator(".project-switcher-button")
      .boundingBox();
    const badgeBox = await header.locator(".read-only-badge").boundingBox();
    const exportButton = header.getByRole("button", { name: "Export .zip" });
    const exportBox = await exportButton.boundingBox();
    const inOrder = (
      a: { x: number; y: number } | null,
      b: { x: number; y: number } | null,
    ) => a !== null && b !== null && (a.y < b.y - 4 || a.x < b.x);
    expect(inOrder(mark, switcher)).toBe(true);
    expect(inOrder(switcher, badgeBox)).toBe(true);
    expect(inOrder(badgeBox, exportBox)).toBe(true);
    await expect(header.locator(".read-only-badge")).toHaveClass(
      /badge-neutral/,
    );
    await expect(header.locator(".read-only-badge svg")).toBeVisible();
    await expect(exportButton).toHaveClass(/btn-secondary/);
    await expect(exportButton).toHaveClass(/btn-sm/);
    // the save state is for assistive technology only
    await expect(header.locator(".save-state")).toHaveClass(/visually-hidden/);
    await expect(
      header.getByRole("heading", { name: "nf-builder" }),
    ).toHaveCount(1);

    const download = page.waitForEvent("download");
    await exportButton.click();
    const saved = await download;
    expect(saved.suggestedFilename().toLowerCase()).toContain("design");
    expect(saved.suggestedFilename()).toMatch(/\.zip$/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const files = unzipSync(
      new Uint8Array(readFileSync((await saved.path()) ?? "")),
    );
    expect(Object.keys(files).some((n) => n.endsWith("main.nf"))).toBe(true);
    if (sidecar !== null)
      expect(Object.keys(files).some((n) => n.endsWith(SIDECAR))).toBe(true);
  }
  expect(await revision()).toBe(before);
});

test("F-717 step 3 UX-04: the note reads the new text and the canvas toolbar keeps only Fit view", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openStoredCanvas(page, "Design project");
  for (const size of [...FRAMES, { width: 320, height: 800 }]) {
    await resize(page, size);
    await expect(readOnlyNote(page)).toHaveText(NOTE_TEXT);
    await expect(page.locator(".react-flow__controls button")).toHaveCount(1);
    await expect(
      page.locator(".react-flow__controls").getByRole("button"),
    ).toHaveAccessibleName("Fit view");
    await expect(page.locator(".canvas-zoom-level")).toHaveCount(0);
    await expect(page.locator(".react-flow__minimap")).toHaveCount(0);
    await page.getByRole("button", { name: "Fit view" }).click();
    await canvasReady(page);
    // read-only shows the whole graph, so no node is cut off by the pane
    await expect
      .poll(async () => {
        const pane = await page.locator(".workflow-canvas").boundingBox();
        const boxes = await page
          .locator(".react-flow__node")
          .evaluateAll((els) =>
            els.map((el) => el.getBoundingClientRect().toJSON()),
          );
        return (
          pane !== null &&
          boxes.every(
            (b) =>
              b.left >= pane.x - 1 &&
              b.right <= pane.x + pane.width + 1 &&
              b.top >= pane.y - 1 &&
              b.bottom <= pane.y + pane.height + 1,
          )
        );
      })
      .toBe(true);
    expect(await horizontalOverflow(page)).toBe(0);
  }
});

test("F-717 step 3 UX-04: canvas and details are side by side with 280 px details at 800 px, and stacked with 200 px details at 390 px", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openStoredCanvas(page, "Design project");
  const details = page.getByRole("complementary", { name: "Details" });
  await resize(page, { width: 800, height: 800 });
  const side = await details.boundingBox();
  const canvas = await page.locator(".workflow-canvas").boundingBox();
  expect(Math.round(side?.width ?? 0)).toBe(280);
  expect(canvas?.x ?? 1).toBeLessThan(side?.x ?? 0);
  await resize(page, { width: 390, height: 800 });
  const under = await details.boundingBox();
  const above = await page.locator(".workflow-canvas").boundingBox();
  expect(Math.round(under?.height ?? 0)).toBe(200);
  expect(under?.y ?? 0).toBeGreaterThanOrEqual(
    (above?.y ?? 0) + (above?.height ?? 0) - 1,
  );
});

test("F-717 QA-10: axe finds no violations on the problems panel, the Split view and read-only at 800 and 390, light and dark", async ({
  browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  // three screens in two colour schemes, a fresh page each, and axe runs three passes on every one
  test.slow();
  const opened: Page[] = [];
  try {
    for (const scheme of SCHEMES) {
      // a page of its own per scheme, so no project from the step before is open
      const page = await freshPage(browser, testInfo, scheme);
      opened.push(page);
      await openWithError(page);
      await canvasReady(page);
      await statusCount(page, "problems").click();
      await expect(problemRow(page)).toHaveCount(2);
      await expectNoAxeViolations(page, `the problems panel in ${scheme}`);
      await problemsFilter(page).fill("zzz-nothing");
      await expectNoAxeViolations(
        page,
        `the filtered problems panel in ${scheme}`,
      );

      const split = await freshPage(browser, testInfo, scheme);
      opened.push(split);
      await split.goto("./");
      await openCodeFixture(split);
      await canvasReady(split);
      await radio(split, "Split").click();
      await expect(editor(split)).toBeVisible();
      await selectNode(split, "main.nf#/greeted");
      await layoutSettled(split);
      await expectNoAxeViolations(split, `the Split view in ${scheme}`);

      const only = await freshPage(browser, testInfo, scheme);
      opened.push(only);
      await openStoredCanvas(only, `Axe ${scheme}`);
      for (const size of FRAMES) {
        await resize(only, size);
        await expect(readOnlyNote(only)).toHaveText(NOTE_TEXT);
        await canvasReady(only);
        await selectNode(only, "main.nf#/greeted");
        await detailsReady(only);
        await layoutSettled(only);
        await expectNoAxeViolations(
          only,
          `read-only at ${size.width} px in ${scheme}`,
        );
      }
    }
  } finally {
    for (const page of opened) await page.context().close();
  }
});

/** Waits until the code shots are still: Monaco's tokens drawn, fonts loaded, and its scrollbars faded. */
async function codeReady(page: Page): Promise<void> {
  await expect(page.getByText("Loading editor…")).toHaveCount(0);
  await expect(
    page.locator(".monaco-editor .view-line span span").first(),
  ).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(0, 0);
  await expect(page.locator(".monaco-editor .scrollbar.visible")).toHaveCount(
    0,
  );
  await expectCodeUnscrolled(page);
}

test(
  "F-717 step 4 @visual: problems panel, code and split views and read-only, light and dark",
  { tag: VISUAL_TAG },
  async ({ browser }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    const { baseline, assertNone } = baselineCollector();
    const opened: Page[] = [];
    for (const scheme of SCHEMES) {
      const start = async () => {
        const page = await freshPage(browser, testInfo, scheme, WIDE);
        opened.push(page);
        // with persistence granted there is no storage notice in a shot
        await grantPersistence(page);
        await page.goto("./");
        await appStarted(page);
        return page;
      };
      const shoot = async (page: Page, name: string) => {
        await layoutSettled(page);
        await page.mouse.move(0, 0);
        // the registry line carries the snapshot date, which changes with each snapshot
        await baseline(page, testInfo, `${name}-${scheme}.png`, {
          mask: [page.locator(".registry-source")],
        });
      };
      const template = async (page: Page) => {
        await createFromTemplate(page, "Samplesheet to MultiQC", "visual");
        await canvasReady(page);
        await expect(page.locator(".storage-banner")).toHaveCount(0);
        // "Saving…" shows for a moment after the project is made
        await expect(saveState(page)).toHaveText("Saved in this browser");
      };

      // the problems panel: an error group and a warning group, Files on the left
      let page = await start();
      await createProjectInUi(page, "Broken");
      await page.evaluate(
        async (files) =>
          (
            window as unknown as { nfBuilderEngine: EngineHook }
          ).nfBuilderEngine.writeFiles(files),
        [...readProject(F309_FIXTURE), { path: "broken.nf", text: BROKEN }],
      );
      await canvasReady(page);
      await expect(problemsReady(page)).toBeVisible();
      await expect(saveState(page)).toHaveText("Saved in this browser");
      await expect(
        page.locator('.details-pane[data-details-state="summary"]'),
      ).toBeVisible();
      await showFiles(page);
      await statusCount(page, "problems").click();
      await expect(problemRow(page)).toHaveCount(2);
      await page.evaluate(() =>
        (document.activeElement as HTMLElement)?.blur(),
      );
      await shoot(page, "design-problems");

      // Split, a process selected, the cursor set and the editor left
      page = await start();
      await template(page);
      await radio(page, "Split").click();
      await expect(editor(page)).toBeVisible();
      await clickCode(page);
      await page.keyboard.press("ControlOrMeta+Home");
      for (let i = 0; i < 8; i++) await page.keyboard.press("ArrowDown");
      for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
      await selectNode(page, "main.nf#/fastqc");
      await detailsReady(page);
      await codeReady(page);
      await shoot(page, "design-code-split");

      // Code mode: the status line and no file-name strip
      await radio(page, "Code").click();
      await expect(editor(page)).toBeVisible();
      await page.evaluate(() =>
        (document.activeElement as HTMLElement)?.blur(),
      );
      await codeReady(page);
      await shoot(page, "design-code-code");

      // read-only, each size a fresh load so no crossing focuses the note
      page = await start();
      await template(page);
      for (const [name, size] of [
        ["design-read-only-narrow", FRAMES[0]],
        ["design-read-only-phone", FRAMES[1]],
      ] as const) {
        await page.setViewportSize(size);
        await page.reload();
        await reopenAfterReload(page);
        await appStarted(page);
        await expect(readOnlyNote(page)).toHaveText(NOTE_TEXT);
        await canvasReady(page);
        await selectNode(page, "main.nf#/fastqc");
        await detailsReady(page);
        await shoot(page, name);
      }
    }
    for (const page of opened) await page.context().close();
    assertNone();
  },
);
