// Helpers for the theme end-to-end tests (F-706, ADR 0098).
import { expect, type Locator, type Page } from "@playwright/test";

export const THEME_STORAGE_KEY = "nf-builder:theme";

const themeButton = (page: Page) =>
  page.getByRole("button", { name: "Theme", exact: true });

/** Opens the header's theme menu and chooses Light, Dark or System. */
export async function chooseTheme(
  page: Page,
  name: "Light" | "Dark" | "System",
): Promise<void> {
  await themeButton(page).click();
  await page.getByRole("menuitemradio", { name }).click();
}

/** Opens the theme menu, checks which choice is current, and closes it again. */
export async function expectThemeChoice(
  page: Page,
  name: "Light" | "Dark" | "System",
): Promise<void> {
  await themeButton(page).click();
  await expect(page.getByRole("menuitemradio", { name })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await page.keyboard.press("Escape");
}

/** The `data-theme` attribute on `<html>`, or null for System. */
export const dataTheme = (page: Page): Promise<string | null> =>
  page.evaluate(() => document.documentElement.getAttribute("data-theme"));

export const storedTheme = (page: Page): Promise<string | null> =>
  page.evaluate((key) => localStorage.getItem(key), THEME_STORAGE_KEY);

export const bodyBackground = (page: Page): Promise<string> =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);

export const computed = (locator: Locator, property: string): Promise<string> =>
  locator.evaluate(
    (el, p) => getComputedStyle(el).getPropertyValue(p),
    property,
  );
