// F-709 end-to-end checks of the forms and overlays redesign (ADR 0098, ADR 0102). Values come from tokens.
import { expect, type Page, test } from "@playwright/test";
import {
  canvasReady,
  layoutSettled,
  NODE,
  node,
  openFixture,
  selectNode,
} from "./canvas.ts";
import { SCHEMES, type Scheme, style, tokenShadow } from "./design.ts";
import { createProjectInUi, switcher } from "./projects.ts";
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
