// F-711 end-to-end checks of the edit popup against the Popup artboard (ADR 0103).
import { expect, test } from "@playwright/test";
import { SCHEMES } from "./design.ts";
import { openStoredFixture } from "./history.ts";
import {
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
