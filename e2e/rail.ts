// The project's rail (F-719, UX-01, ADR 0131): its items and the page they open. There is none below 1024 px.
import type { FrameLocator, Locator, Page } from "@playwright/test";

type Root = Page | FrameLocator;

export const rail = (root: Root): Locator =>
  root.getByRole("navigation", { name: "Project", exact: true });

/** A rail item by its accessible name: exact for a string, a pattern where the name carries a state. */
export const railItem = (root: Root, name: string | RegExp): Locator =>
  rail(root).getByRole("button", { name, exact: typeof name === "string" });

/** The GitHub item, whatever its state (`data-state`, `data-action`). */
export const railGithub = (root: Root): Locator =>
  rail(root).locator(".rail-github button");

export const openPage = (root: Root, name: string | RegExp): Promise<void> =>
  railItem(root, name).click();

export const openSettings = (root: Root): Promise<void> =>
  openPage(root, "Settings");
