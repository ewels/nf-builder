// MVP feedback, shell (F-319): toasts, the plugin strip, viewport per tab, tooltips, the status colour, the context menu,
// the welcome screen and the import Review step.
import { expect, type Page, test } from "@playwright/test";
import { canvasReady, layoutSettled, node, selectNode } from "./canvas.ts";
import {
  F310_DELETE_START,
  F315_SOURCE,
  LOG_CODE,
  STAMP,
} from "./clipboard.ts";
import { watchForCspViolations } from "./csp.ts";
import { reviewGithub } from "./github-import.ts";
import { mockGithub, reportRepo } from "./github-mock.ts";
import { historyStatus, openStoredFixture, pressUndo } from "./history.ts";
import { dragNode } from "./layout.ts";
import { createProjectInUi, switcher } from "./projects.ts";
import { openNewProjectDialog } from "./templates.ts";
import { tokenColour } from "./tokens.ts";
import {
  ALIGN_PATH,
  ALIGNED,
  openAlignFixture,
  tabNamed,
} from "./workflow-tabs.ts";
import { writeZip } from "./zips.ts";

const TAKE = `${ALIGN_PATH}#ALIGN/:take:reads`;

const toasts = (page: Page) => page.locator("[data-toast]");

async function blankProject(page: Page, name: string): Promise<void> {
  await page.goto("./");
  await expect(switcher(page)).toBeEnabled();
  await createProjectInUi(page, name);
  await canvasReady(page);
  await layoutSettled(page);
}

test("F-319 step 1 IO-33 UX-15: adding nf-schema shows a toast with Open configuration and a plugin chip; neither switches the tab", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const csp = await watchForCspViolations(page);
  await blankProject(page, "plugin-toast");
  await expect(page.locator(".plugin-strip")).toHaveCount(0);
  await page
    .getByRole("tabpanel", { name: "Components" })
    .getByRole("searchbox", { name: "Search components" })
    .fill("nf-schema");
  const row = page.locator('.registry-item[data-name="nf-schema"] button');
  await row.focus();
  await page.keyboard.press("Enter");
  const toast = toasts(page).filter({
    hasText: "Added plugin nf-schema@3.1.0",
  });
  await expect(toast).toBeVisible();
  const chip = page.locator(".plugin-chip", { hasText: "nf-schema@3.1.0" });
  await expect(chip).toBeVisible();
  await expect(chip).toHaveAttribute("data-new", "");
  await expect(page.locator("#canvas-panel .workflow-canvas")).toBeVisible();
  await toast.getByRole("button", { name: "Open configuration" }).click();
  await expect(page.locator('[data-config-state="ready"]')).toBeVisible();
  expect(await csp.violations()).toEqual([]);
  expect(csp.consoleErrors).toEqual([]);
});

test("F-319 step 1 IO-33: a plugin chip opens nextflow.config", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await blankProject(page, "plugin-chip");
  await page
    .getByRole("tabpanel", { name: "Components" })
    .getByRole("searchbox", { name: "Search components" })
    .fill("nf-schema");
  const row = page.locator('.registry-item[data-name="nf-schema"] button');
  await row.focus();
  await page.keyboard.press("Enter");
  await page.locator(".plugin-chip").click();
  await expect(page.locator('[data-config-state="ready"]')).toBeVisible();
});

test("F-319 B7 UX-40: Enter on a code node gives a short toast that clears, and the details header holds no notice", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openStoredFixture(page, "code-toast", F315_SOURCE);
  const code = node(page, LOG_CODE);
  await code.locator(".canvas-node-title").first().click();
  await page.keyboard.press("Enter");
  await expect(toasts(page)).toHaveText(
    /Code nodes have no Configure form yet\./,
  );
  await expect(page.locator(".popup-notice")).toHaveCount(0);
  // a toast holds while the pointer is over it, so the pointer leaves
  await page.mouse.move(0, 0);
  await expect(toasts(page)).toHaveCount(0, { timeout: 9000 });
});

test("F-319 QA-12 QA-10: a toast raised while a modal dialog is open shows above it and can be dismissed", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await blankProject(page, "toast-dialog");
  await switcher(page).click();
  await page
    .locator(".project-panel")
    .getByRole("button", { name: "New project…" })
    .click();
  const dialog = page.getByRole("dialog", { name: "New project" });
  await expect(dialog).toBeVisible();
  await page.evaluate(() =>
    (
      window as unknown as { nfBuilderToast: (t: { text: string }) => string }
    ).nfBuilderToast({ text: "Over the dialog" }),
  );
  const toast = toasts(page).filter({ hasText: "Over the dialog" });
  await expect(toast).toBeVisible();
  const covered = await toast.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const top = document.elementFromPoint(
      box.x + box.width / 2,
      box.y + box.height / 2,
    );
    return el.contains(top);
  });
  expect(covered).toBe(true);
  await toast.getByRole("button", { name: "Dismiss" }).click();
  await expect(toast).toHaveCount(0);
});

test("F-319 QA-13: under prefers-reduced-motion a toast has no transition", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await blankProject(page, "toast-motion");
  await page.evaluate(() =>
    (
      window as unknown as { nfBuilderToast: (t: { text: string }) => string }
    ).nfBuilderToast({ text: "Quiet" }),
  );
  const duration = await toasts(page)
    .first()
    .evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(duration).toBe("0s");
});

test("F-319 step 2 UX-27: pan and zoom in workflow tab A, switch to workflow tab B and back, and the viewport is unchanged; a resize keeps it", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.goto("./");
  await expect(switcher(page)).toBeEnabled();
  await openAlignFixture(page, "viewport-tabs");
  // tab B: the ALIGN subworkflow, opened from its call in the entry workflow (tab A)
  await node(page, ALIGNED).locator(".canvas-node-title").first().dblclick();
  await expect(tabNamed(page, "ALIGN")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await canvasReady(page);
  await tabNamed(page, "main.nf").click();
  await canvasReady(page);
  const transform = () =>
    page
      .locator(".react-flow__viewport")
      .evaluate((el) => getComputedStyle(el).transform);
  const fitted = await transform();
  const box = await page.locator(".react-flow__pane").boundingBox();
  if (box === null) throw new Error("no canvas");
  // zoom with the wheel at the centre, then pan by dragging empty pane (a drag from a node would move the node)
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -400);
  await page.mouse.move(box.x + 60, box.y + 120);
  await page.mouse.down();
  await page.mouse.move(box.x + 160, box.y + 160, { steps: 5 });
  await page.mouse.up();
  await expect.poll(transform).not.toBe(fitted);
  const before = await transform();
  await tabNamed(page, "ALIGN").click();
  await canvasReady(page);
  await expect(node(page, TAKE)).toBeVisible();
  await tabNamed(page, "main.nf").click();
  await canvasReady(page);
  expect(await transform()).toBe(before);
  // the user's own viewport is not refitted when the window resizes
  await page.setViewportSize({ width: 1300, height: 900 });
  await page.waitForTimeout(400);
  expect(await transform()).toBe(before);
});

test("F-319 step 3 UX-21 QA-10: the canvas controls show a tooltip on keyboard focus, Escape hides it, and each has an accessible name", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await blankProject(page, "tooltips");
  const controls = page.locator(".react-flow__controls");
  for (const name of [
    "Zoom in",
    "Zoom out",
    "Fit view",
    "Port labels",
    "Auto-layout all nodes",
  ]) {
    const button = controls.getByRole("button", { name, exact: true });
    await button.focus();
    await expect(page.getByRole("tooltip")).toHaveText(name);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("tooltip")).toHaveCount(0);
  }
  const zoom = controls.getByRole("button", { name: "Zoom in", exact: true });
  await zoom.hover();
  await expect(page.getByRole("tooltip")).toHaveText("Zoom in");
});

test("F-319 step 3 UX-03 QA-12: with an error in the project the status bar's problems count is red and still has its glyph", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await blankProject(page, "status-colour");
  const problems = page.locator("#status-problems");
  await expect(problems).not.toHaveAttribute("data-severity", /.*/);
  await page.evaluate(() =>
    (
      window as unknown as {
        nfBuilderEngine: {
          writeFiles(
            f: { path: string; text: string | null }[],
          ): Promise<unknown>;
        };
      }
    ).nfBuilderEngine.writeFiles([{ path: "broken.nf", text: "process {\n" }]),
  );
  await expect(problems).toHaveAttribute("data-severity", "error", {
    timeout: 15000,
  });
  await expect(problems).toContainText("✕");
  const colour = await problems.evaluate((el) => getComputedStyle(el).color);
  expect(colour).toBe(await tokenColour(page, "--danger-text"));
});

test("F-319 step 2 UX-27: a node dragged in a tab doesn't make the tab refit when it is shown again", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await blankProject(page, "viewport-drag");
  const transform = () =>
    page
      .locator(".react-flow__viewport")
      .evaluate((el) => getComputedStyle(el).transform);
  const fitted = await transform();
  const box = await page.locator(".react-flow__pane").boundingBox();
  if (box === null) throw new Error("no canvas");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -400);
  await expect.poll(transform).not.toBe(fitted);
  await dragNode(page, "main.nf#/:params", 60, 40);
  // leave at once: the move is saved, and the projection refreshed, while the tab is away or just after it is shown again
  const before = await transform();
  await page.evaluate(() =>
    (
      window as unknown as {
        nfBuilderWorkspace: { openFile(path: string): Promise<void> };
      }
    ).nfBuilderWorkspace.openFile("README.md"),
  );
  await expect(page.locator(".react-flow__viewport")).toHaveCount(0);
  await page.getByRole("tab", { name: /main\.nf/ }).click();
  await canvasReady(page);
  await page.waitForTimeout(600);
  expect(await transform()).toBe(before);
});

test("F-319 step 3 UX-26 UX-70: Shift+F10 on a node opens the context menu; Delete removes it in one undo step and Escape returns focus", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.goto("./");
  await expect(switcher(page)).toBeEnabled();
  await openStoredFixture(page, "Menu", F310_DELETE_START);
  await selectNode(page, STAMP);
  await node(page, STAMP).focus();
  await page.keyboard.press("Shift+F10");
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: /^Copy/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(node(page, STAMP)).toBeFocused();
  await page.keyboard.press("Shift+F10");
  await menu.getByRole("menuitem", { name: /^Delete/ }).focus();
  await page.keyboard.press("Enter");
  await expect(node(page, STAMP)).toHaveCount(0);
  await expect.poll(async () => (await historyStatus(page)).undoCount).toBe(1);
  await pressUndo(page);
  await expect(node(page, STAMP)).toHaveCount(1);
});

test("F-319 step 3 UX-26: right-click on the empty canvas offers Fit view, and the menu closes on a click outside", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await blankProject(page, "pane-menu");
  // the floating panel bar covers the pane's top, so the click goes to the right edge at mid-height
  const pane = page.locator(".react-flow__pane");
  const box = await pane.boundingBox();
  if (box === null) throw new Error("the pane has no box");
  await pane.click({
    button: "right",
    position: { x: box.width - 20, y: box.height / 2 },
  });
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem", { name: /^Paste/ })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await expect(menu.getByRole("menuitem", { name: "Fit view" })).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(menu).toHaveCount(0);
});

test("F-319 step 4 UX-60: deleting the last project shows the welcome screen, and From template creates a project", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await blankProject(page, "last-project");
  await switcher(page).click();
  await page.getByRole("button", { name: "Delete project…" }).click();
  const confirm = page.getByRole("dialog", { name: "Delete project" });
  await confirm.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(confirm).toBeHidden();
  const welcome = page.getByRole("heading", { name: "Welcome to NF Builder" });
  await expect(welcome).toBeVisible();
  await expect(page.getByText("Projects in this browser")).toHaveCount(0);
  await page.getByRole("button", { name: "From template" }).click();
  const dialog = page.getByRole("dialog", { name: "New project" });
  await expect(
    dialog.getByRole("radio", { name: "From a template" }),
  ).toBeChecked();
  await dialog.getByLabel("Name").fill("From welcome");
  await dialog.getByRole("checkbox", { name: "Generate metro map" }).uncheck();
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog).toBeHidden();
  await expect(switcher(page)).toContainText("From welcome");
  await canvasReady(page);
  await expect(welcome).toHaveCount(0);
});

test("F-319 step 5 UX-61: a zip import goes Source, Review with Back, and Create", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const zip = testInfo.outputPath("review.zip");
  // a binary file is kept now (F-407, ADR 0089), so a text file over 1 MB is what the summary skips
  writeZip(
    {
      "main.nf": "workflow {}\n",
      "big.txt": new Uint8Array(1_000_001).fill(97),
    },
    zip,
  );
  await page.goto("./");
  await expect(switcher(page)).toBeEnabled();
  const dialog = await openNewProjectDialog(page);
  await dialog.getByRole("radio", { name: "Import" }).check();
  await dialog.getByRole("radio", { name: "Zip file" }).check();
  await dialog.getByLabel("Zip file to import").setInputFiles(zip);
  await expect(dialog.getByText(/^Ready to review /)).toBeVisible();
  await expect(
    dialog.getByRole("heading", { name: "Import summary" }),
  ).toHaveCount(0);
  await dialog.getByRole("button", { name: "Review" }).click();
  await expect(
    dialog.getByRole("heading", { name: "Import summary" }),
  ).toBeVisible();
  await dialog.getByText(/^Skipped files/).click();
  await expect(dialog).toContainText(
    "Larger than the size limits, too big to keep",
  );
  await dialog.getByRole("button", { name: "Back" }).click();
  await expect(dialog.getByLabel("Zip file to import")).toBeVisible();
  await dialog.getByRole("button", { name: "Review" }).click();
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(switcher(page)).toContainText("review");
  // a zip import ends with the import report, as a GitHub one does (UX-61)
  const report = page.getByRole("dialog", { name: "Import report" });
  await expect(report).toBeVisible();
  await expect(report).toContainText("Imported review.zip as review");
  await expect(report).toContainText("1 imported, 1 skipped");
  await report.getByRole("button", { name: "Close" }).click();
  await expect(report).toBeHidden();
});

test("F-319 step 5 UX-61 IO-14: a missing GitHub repository offers Open on GitHub and Change branch or tag, and no Report link", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await mockGithub(page, [reportRepo()], {
    api: () => ({
      status: 404,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "Not Found" }),
    }),
  });
  await page.goto("./");
  await expect(switcher(page)).toBeEnabled();
  const dialog = await reviewGithub(page, "ewels/missing-demo", "");
  await expect(dialog.getByRole("alert")).toContainText("wasn't found");
  await expect(
    dialog.getByRole("link", { name: "Open on GitHub" }),
  ).toHaveAttribute("href", "https://github.com/ewels/missing-demo");
  await dialog.getByRole("button", { name: "Change branch or tag" }).click();
  await expect(dialog.getByLabel("Branch, tag or commit")).toBeFocused();
  await expect(
    dialog.getByRole("link", { name: "Report a problem" }),
  ).toHaveCount(0);
});
