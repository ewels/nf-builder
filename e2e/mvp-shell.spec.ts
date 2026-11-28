// MVP feedback, shell (F-319): toasts, the plugin strip, viewport per tab, tooltips and the status colour.
import { expect, type Page, test } from "@playwright/test";
import { canvasReady, layoutSettled, node } from "./canvas.ts";
import { watchForCspViolations } from "./csp.ts";
import { createProjectInUi, switcher } from "./projects.ts";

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

test("F-319 B7 UX-40: Enter on a params node gives a short toast that clears, and the details header holds no notice", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await blankProject(page, "params-toast");
  const params = node(page, "main.nf#/:params");
  await params.locator(".canvas-node-title").first().click();
  await page.keyboard.press("Enter");
  await expect(toasts(page)).toHaveText(
    /Params nodes have no Configure form yet\./,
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
  await page.getByRole("button", { name: "New project…" }).click();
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

test("F-319 step 2 UX-27: pan and zoom in a tab, switch to another tab and back, and the viewport is unchanged; a resize keeps it", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await blankProject(page, "viewport-tabs");
  const transform = () =>
    page
      .locator(".react-flow__viewport")
      .evaluate((el) => getComputedStyle(el).transform);
  const fitted = await transform();
  const canvas = page.locator(".react-flow__pane");
  const box = await canvas.boundingBox();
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
  expect(colour).toBe("rgb(155, 28, 28)");
});
