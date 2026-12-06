// F-711 end-to-end checks of the edit popup against the Popup artboard (ADR 0103).

import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { clickEmptyCanvas, layoutSettled, node } from "./canvas.ts";
import { SCHEMES } from "./design.ts";
import {
  currentFiles,
  historyStatus,
  openStoredFixture,
  pressUndo,
} from "./history.ts";
import {
  addInput,
  CONFIGURE_START,
  GREET_NODE,
  openPopupByDoubleClick,
  popup,
} from "./popup.ts";
import { tokenColour } from "./tokens.ts";

test.use({ viewport: { width: 1440, height: 900 } });

for (const scheme of SCHEMES) {
  test(`F-711 step 2 UX-41 ADR-0103 in ${scheme}: sections are unbordered with an h3 head, Add buttons are transparent in the accent colour, form-row labels are 132 px wide`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await page.emulateMedia({ colorScheme: scheme });
    await openStoredFixture(page, `popup-design-2-${scheme}`, CONFIGURE_START);
    await openPopupByDoubleClick(page, GREET_NODE);
    const dialog = popup(page);
    await expect(dialog).toBeVisible();
    const sections = dialog.locator(".popup-section");
    for (const section of await sections.all())
      await expect(section).toHaveCSS("border-top-width", "0px");
    await expect(dialog.getByRole("heading", { level: 3 }).first()).toHaveCSS(
      "font-size",
      "15px",
    );
    for (const name of ["Add input", "Add output"]) {
      const add = dialog.getByRole("button", { name, exact: true });
      await expect(add).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(add).toHaveCSS("color", await tokenColour(page, "--accent"));
    }
    const label = dialog.locator(".form-row > label").first();
    expect((await label.boundingBox())?.width).toBe(132);
  });

  test(`F-711 step 3 UX-41 ADR-0103 in ${scheme}: one Name and Type header, a grip and an × named Remove <name> in each row`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await page.emulateMedia({ colorScheme: scheme });
    await openStoredFixture(page, `popup-design-3-${scheme}`, CONFIGURE_START);
    await openPopupByDoubleClick(page, GREET_NODE);
    const dialog = popup(page);
    await expect(dialog).toBeVisible();
    const inputs = dialog.locator(".popup-section", {
      has: page.getByRole("heading", { name: "Inputs", level: 3 }),
    });
    await expect(inputs.locator(".decl-head")).toHaveCount(1);
    await expect(inputs.locator(".decl-head")).toContainText("Name");
    await expect(inputs.locator(".decl-head")).toContainText("Type");
    // no visible per-row labels
    await expect(dialog.locator(".popup-field-label")).toHaveCount(0);
    const row = inputs.locator("li").first();
    await expect(row.locator(".grip")).toBeVisible();
    const remove = row.getByRole("button", { name: /^Remove / });
    await expect(remove).toBeVisible();
    await expect(remove).toHaveText("");
    await remove.click();
    await expect(inputs.locator("li")).toHaveCount(0);
  });
}

test("F-711 step 6 UX-44 QA-11: dragging the grip and Alt+ArrowUp reorder rows; Apply writes the order as one undo step and Undo restores it; the move is announced", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openStoredFixture(page, "popup-reorder", CONFIGURE_START);
  const file = "modules/local/greet/main.nf";
  const before = await historyStatus(page);
  const original = (await currentFiles(page))[file] as string;
  await openPopupByDoubleClick(page, GREET_NODE);
  const dialog = popup(page);
  await addInput(page, { name: "sample", type: "Path", nullable: false });
  await addInput(page, { name: "third", type: "Path", nullable: false });
  const names = dialog.locator('[data-field^="inputs."][data-field$=".name"]');
  const values = () =>
    names.evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
  expect(await values()).toEqual(["name", "sample", "third"]);
  const rows = dialog.locator(
    'li:has([data-field^="inputs."][data-field$=".name"])',
  );
  await rows.nth(2).locator(".grip").dragTo(rows.nth(0));
  expect(await values()).toEqual(["third", "name", "sample"]);
  // Alt+ArrowUp on `sample` moves it up once, and the focus stays on its name field
  await dialog.locator('[data-field="inputs.2.name"]').focus();
  await page.keyboard.press("Alt+ArrowUp");
  expect(await values()).toEqual(["third", "sample", "name"]);
  await expect(dialog.locator('[data-field="inputs.1.name"]')).toBeFocused();
  await expect(dialog.locator('[aria-live="polite"]').first()).toHaveText(
    "Moved input sample to position 2 of 3",
  );
  await expect(dialog.getByRole("button", { name: /^Move / })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(dialog).toHaveCount(0);
  await layoutSettled(page);
  const text = (await currentFiles(page))[file] as string;
  expect(text.indexOf("third: Path")).toBeLessThan(
    text.indexOf("sample: Path"),
  );
  expect(text.indexOf("sample: Path")).toBeLessThan(
    text.indexOf("name: String"),
  );
  expect((await historyStatus(page)).undoCount).toBe(before.undoCount + 1);
  await clickEmptyCanvas(page);
  await pressUndo(page);
  await expect
    .poll(async () => (await currentFiles(page))[file])
    .toBe(original);
});

for (const size of [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
] as const)
  test(`F-711 step 5 UX-41: Add directive opens the picker inside the popup at ${size.width}x${size.height}; Escape clears, then closes the picker, and the popup stays open`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await page.setViewportSize(size);
    await openStoredFixture(
      page,
      `popup-picker-${size.width}`,
      CONFIGURE_START,
    );
    await openPopupByDoubleClick(page, GREET_NODE);
    const dialog = popup(page);
    const add = dialog.getByRole("button", {
      name: "Add directive",
      exact: true,
    });
    await expect(
      dialog.getByRole("combobox", { name: "Add a directive" }),
    ).toHaveCount(0);
    await add.click();
    const combo = dialog.getByRole("combobox", { name: "Add a directive" });
    await expect(combo).toBeFocused();
    await expect(dialog.getByRole("option").first()).toBeVisible();
    const box = await dialog.boundingBox();
    const edge = (box?.x ?? 0) + (box?.width ?? 0);
    for (const o of await dialog
      .locator('.directive-picker, [role="option"]')
      .all()) {
      const b = await o.boundingBox();
      if (b) expect(b.x + b.width).toBeLessThanOrEqual(edge + 1);
    }
    await combo.fill("cp");
    await page.keyboard.press("Escape");
    await expect(combo).toHaveValue("");
    await expect(combo).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(combo).toHaveCount(0);
    await expect(add).toBeFocused();
    await expect(dialog).toBeVisible();
    // a picked directive closes the picker and focuses its value
    await add.click();
    await dialog
      .getByRole("combobox", { name: "Add a directive" })
      .fill("cpus");
    await page.keyboard.press("Enter");
    await expect(
      dialog.locator('[data-field="directives.0.args"]'),
    ).toBeFocused();
    await expect(
      dialog.getByRole("combobox", { name: "Add a directive" }),
    ).toHaveCount(0);
    await dialog.getByRole("button", { name: "Remove cpus" }).click();
    await expect(
      dialog.locator('[data-field="directives.0.args"]'),
    ).toHaveCount(0);
  });

for (const scheme of SCHEMES)
  test(`F-711 step 1 UX-40 ADR-0103 in ${scheme}: the head has the kind tile, the mono name, the path and kind, and a × that closes and returns the focus; three tabs; the footer hint; head, tabs and footer stay in view`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await page.emulateMedia({ colorScheme: scheme });
    await openStoredFixture(page, `popup-head-${scheme}`, CONFIGURE_START);
    await openPopupByDoubleClick(page, GREET_NODE);
    const dialog = popup(page);
    await expect(dialog).toBeVisible();
    const tile = dialog.locator(".popup-kind");
    await expect(tile).toHaveText("P");
    expect((await tile.boundingBox())?.width).toBe(32);
    const title = dialog.getByRole("heading", { level: 2 });
    await expect(title).toHaveText("Edit process GREET");
    expect(
      await title.evaluate((el) => getComputedStyle(el).fontFamily),
    ).toMatch(/mono/i);
    await expect(dialog.locator(".dialog-head .hint")).toHaveText(
      "modules/local/greet/main.nf · typed process",
    );
    await expect(dialog.getByRole("tab")).toHaveText([
      "Configure",
      "Code",
      "Docs",
    ]);
    await expect(dialog.locator(".dialog-hint")).toHaveText(
      "Changes apply as one undo step",
    );
    // the body scrolls; the head, the tabs and the footer stay in view
    await dialog.locator(".dialog-body").evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    for (const target of [
      dialog.getByRole("button", { name: "Close" }),
      dialog.getByRole("tab", { name: "Configure" }),
      dialog.getByRole("button", { name: "Apply" }),
    ])
      await expect(target).toBeInViewport();
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(node(page, GREET_NODE)).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(
          () => document.activeElement?.closest(".react-flow__node") !== null,
        ),
      )
      .toBe(true);
  });

test("F-711 step 7 UX-46 LA-50: the Docs tab edits the descriptions, which are written as @param and @return; the legacy popup has the same rows", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openStoredFixture(page, "popup-docs", CONFIGURE_START);
  const file = "modules/local/greet/main.nf";
  await openPopupByDoubleClick(page, GREET_NODE);
  const dialog = popup(page);
  await dialog.getByRole("tab", { name: "Docs" }).click();
  await expect(dialog.getByRole("tab", { name: "Docs" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  // arrow keys cycle through the tabs
  await dialog.getByRole("tab", { name: "Docs" }).press("ArrowRight");
  await expect(dialog.getByRole("tab", { name: "Configure" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await dialog.getByRole("tab", { name: "Docs" }).click();
  await dialog
    .locator('[data-field="inputs.0.description"]')
    .fill("Who to greet");
  await dialog
    .locator('[data-field="outputs.0.description"]')
    .fill("The greeting file");
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(dialog).toHaveCount(0);
  await layoutSettled(page);
  const text = (await currentFiles(page))[file] as string;
  expect(text).toContain("@param name Who to greet");
  expect(text).toContain("@return text The greeting file");
});

test("F-711 step 7 UX-46: the legacy popup's Docs tab has the same rows", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openStoredFixture(
    page,
    "popup-docs-legacy",
    join(REPO_ROOT, "tools/oracle/cases/f306-start"),
  );
  await openPopupByDoubleClick(page, "main.nf#/legacy_out");
  const legacy = page.getByRole("dialog", {
    name: "Edit process LEGACY_COUNT",
  });
  await legacy.getByRole("tab", { name: "Docs" }).click();
  await expect(
    legacy.getByRole("heading", { name: "Inputs", level: 3 }),
  ).toBeVisible();
  await expect(legacy.locator(".form-row > label code").first()).toBeVisible();
});
