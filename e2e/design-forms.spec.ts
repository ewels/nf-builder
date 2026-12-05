// F-709 end-to-end checks of the forms and overlays redesign (ADR 0098, ADR 0102). Values come from tokens.
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import {
  canvasReady,
  layoutSettled,
  NODE,
  node,
  openFixture,
  selectNode,
} from "./canvas.ts";
import {
  contrastViolations,
  expectDialogLook,
  overflowingText,
  SCHEMES,
  type Scheme,
  style,
  tokenShadow,
} from "./design.ts";
import { openStoredFixture } from "./history.ts";
import {
  CONFIGURE_START,
  GREET_NODE,
  openPopupByDoubleClick,
  popup,
} from "./popup.ts";
import { createProjectInUi, switcher } from "./projects.ts";
import { openNewProjectDialog } from "./templates.ts";
import { tokenColour } from "./tokens.ts";

async function openThemed(page: Page, scheme: Scheme): Promise<void> {
  await page.emulateMedia({ colorScheme: scheme });
  await page.goto("./");
  await openFixture(page);
  await canvasReady(page);
  await layoutSettled(page);
}

/** A layer token as a number, e.g. `--z-popover` as "100". */
const layer = (page: Page, name: string): Promise<string> =>
  page.evaluate(
    (n) =>
      getComputedStyle(document.documentElement).getPropertyValue(n).trim(),
    name,
  );

const raiseToast = (page: Page, text: string): Promise<string> =>
  page.evaluate(
    (t) =>
      (
        window as unknown as { nfBuilderToast: (x: { text: string }) => string }
      ).nfBuilderToast({ text: t }),
    text,
  );

test("F-709 step 2 ADR-0098: the page defines no --color-* alias", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.goto("./");
  for (const name of ["--color-text", "--color-accent", "--color-header"])
    expect(await layer(page, name)).toBe("");
});

for (const scheme of SCHEMES) {
  test(`F-709 step 3 UX-05 QA-10: menus, toasts, tooltips and dialogs use the design's elevation and layers in ${scheme}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await openThemed(page, scheme);

    // node context menu
    await selectNode(page, NODE.wc);
    await node(page, NODE.wc).focus();
    await page.keyboard.press("Shift+F10");
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    await expect(menu).toHaveCSS(
      "box-shadow",
      await tokenShadow(page, "--shadow-3"),
    );
    await expect(menu).toHaveCSS("border-radius", "6px");
    await expect(menu).toHaveCSS("z-index", await layer(page, "--z-popover"));
    const items = menu.getByRole("menuitem");
    expect(
      await items
        .first()
        .boundingBox()
        .then((b) => b?.height),
    ).toBe(28);
    await page.keyboard.press("ArrowDown");
    const active = menu.locator(".context-menu-item:focus");
    await expect(active).toHaveCSS(
      "background-color",
      await tokenColour(page, "--selection-subtle"),
    );
    await page.keyboard.press("Escape");

    // IconButton tooltip
    const fit = page
      .locator(".react-flow__controls")
      .getByRole("button", { name: "Fit view", exact: true });
    await fit.focus();
    const tooltip = page.getByRole("tooltip");
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toHaveCSS(
      "box-shadow",
      await tokenShadow(page, "--shadow-2"),
    );
    await expect(tooltip).toHaveCSS(
      "z-index",
      await layer(page, "--z-tooltip"),
    );
    await page.keyboard.press("Escape");

    // toast
    await raiseToast(page, "Elevation check");
    const toast = page
      .locator("[data-toast]")
      .filter({ hasText: "Elevation check" });
    await expect(toast).toBeVisible();
    await expect(toast).toHaveCSS(
      "box-shadow",
      await tokenShadow(page, "--shadow-3"),
    );
    await expect(toast).toHaveCSS("border-radius", "6px");
    const box = await toast.boundingBox();
    expect(box?.width).toBeLessThanOrEqual(420);
    await expect(page.locator(".toast-region")).toHaveCSS(
      "z-index",
      await layer(page, "--z-toast"),
    );
    await toast.getByRole("button", { name: "Dismiss" }).click();
  });

  test(`F-709 step 3 UX-05 QA-10: a toast raised over an open dialog is above it, and the dialog takes the highest shadow in ${scheme}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("./");
    await expect(switcher(page)).toBeEnabled();
    await createProjectInUi(page, "layers");
    await canvasReady(page);
    await switcher(page).click();
    await page.getByRole("button", { name: "Rename project…" }).click();
    const dialog = page.getByRole("dialog", { name: "Rename project" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveCSS(
      "box-shadow",
      await tokenShadow(page, "--shadow-4"),
    );
    expect(await style(dialog, "border-radius")).toBe("10px");
    await raiseToast(page, "Above the dialog");
    const toast = page
      .locator("[data-toast]")
      .filter({ hasText: "Above the dialog" });
    await expect(toast).toBeVisible();
    const topmost = await toast.evaluate((el) => {
      const b = el.getBoundingClientRect();
      return el.contains(
        document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2),
      );
    });
    expect(topmost).toBe(true);
  });
}

for (const scheme of SCHEMES) {
  test(`F-709 step 1 UX-60 QA-10: the welcome screen and the New project dialog follow the design in ${scheme}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("./");
    const colour = (name: string) => tokenColour(page, name);
    const welcome = page.locator(".welcome");
    await expect(welcome).toBeVisible();
    await expect(welcome.getByRole("heading", { level: 2 })).toHaveCSS(
      "font-size",
      "28px",
    );
    const start = welcome.getByRole("button", { name: "New project" });
    await expect(start).toHaveCSS("background-color", await colour("--accent"));
    await expect(start).toHaveCSS("color", await colour("--text-on-accent"));
    for (const name of ["From template", "Import"])
      await expect(
        welcome.getByRole("button", { name, exact: true }),
      ).toHaveCSS("border-top-color", await colour("--border-strong"));
    expect(await contrastViolations(page)).toEqual([]);

    await createProjectInUi(page, "welcome-row");
    await page.goto("./");
    const dialog = await openNewProjectDialog(page);
    await expectDialogLook(dialog, page);
    const name = dialog.getByLabel("Name");
    expect(await name.evaluate((el) => el.getBoundingClientRect().height)).toBe(
      32,
    );
    // the Name field has the focus on open
    await name.evaluate((el) => (el as HTMLElement).blur());
    await expect(name).toHaveCSS(
      "border-top-color",
      await colour("--border-strong"),
    );
    await name.focus();
    await expect(name).toHaveCSS("border-top-color", await colour("--focus"));
    expect(await style(name, "box-shadow")).toContain(await colour("--focus"));
    for (const route of ["Start blank", "From a template", "Import"]) {
      await dialog.getByRole("radio", { name: route }).check();
      for (const radio of await dialog.getByRole("radio").all())
        await expect(radio).toHaveCSS("accent-color", await colour("--accent"));
      expect(await overflowingText(dialog)).toEqual([]);
      expect(await contrastViolations(page, "dialog[open]")).toEqual([]);
    }
    await dialog.getByRole("radio", { name: "Start blank" }).check();
    await expect(dialog.getByRole("link", { name: "About nf-docs" })).toHaveCSS(
      "color",
      await colour("--accent"),
    );
  });
}

const LEGACY_START = join(REPO_ROOT, "tools/oracle/cases/f306-start");

for (const scheme of SCHEMES) {
  test(`F-709 step 1 UX-40 UX-41 QA-10: the edit popup follows the design in ${scheme}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await page.emulateMedia({ colorScheme: scheme });
    const colour = (name: string) => tokenColour(page, name);
    await openStoredFixture(page, "popup-design", CONFIGURE_START);
    await openPopupByDoubleClick(page, GREET_NODE);
    const dialog = popup(page);
    await expect(dialog).toBeVisible();
    expect((await dialog.boundingBox())?.width).toBe(720);
    await expectDialogLook(dialog, page);
    const selected = dialog.getByRole("tab", { selected: true });
    await expect(selected).toHaveCSS("border-bottom-width", "2px");
    await expect(selected).toHaveCSS(
      "border-bottom-color",
      await colour("--accent"),
    );
    await expect(dialog.locator(".popup-section").first()).toHaveCSS(
      "border-radius",
      "6px",
    );
    const add = dialog.getByRole("button", { name: "Add input", exact: true });
    await expect(add).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(add).toHaveCSS("color", await colour("--accent"));
    const apply = dialog.getByRole("button", { name: "Apply", exact: true });
    await add.click();
    await expect(apply).toBeEnabled();
    await expect(apply).toHaveCSS("background-color", await colour("--accent"));
    expect(await overflowingText(dialog)).toEqual([]);
    expect(await contrastViolations(page, "dialog[open]")).toEqual([]);
  });

  test(`F-709 step 1 UX-41 QA-10: the legacy process popup follows the design in ${scheme}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await page.emulateMedia({ colorScheme: scheme });
    await openStoredFixture(page, "popup-legacy-design", LEGACY_START);
    await openPopupByDoubleClick(page, "main.nf#/legacy_out");
    const dialog = page.getByRole("dialog", {
      name: "Edit process LEGACY_COUNT",
    });
    await expect(dialog).toBeVisible();
    expect((await dialog.boundingBox())?.width).toBe(720);
    await expectDialogLook(dialog, page);
    expect(await overflowingText(dialog)).toEqual([]);
    expect(await contrastViolations(page, "dialog[open]")).toEqual([]);
  });
}
