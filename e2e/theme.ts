// Helpers for the theme end-to-end tests (F-706, ADR 0098).
import type { Locator, Page } from "@playwright/test";

export const THEME_STORAGE_KEY = "nf-builder:theme";

/** The Light, Dark or System radio of the header's theme control. */
export const themeRadio = (page: Page, name: "Light" | "Dark" | "System") =>
  page.getByRole("radiogroup", { name: "Theme" }).getByRole("radio", { name });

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
