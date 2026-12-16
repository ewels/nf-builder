// Helpers for the F-413 end-to-end tests: creating a GitHub repository from the New project dialog.
import type { Locator, Page } from "@playwright/test";
import {
  newProjectDialog,
  openNewProjectDialog,
  setPublishDocs,
} from "./templates.ts";

/** The "Create a GitHub repository" checkbox. */
export const createRepoOption = (dialog: Locator): Locator =>
  dialog.getByRole("checkbox", { name: "Create a GitHub repository" });

export const ownerField = (dialog: Locator): Locator =>
  dialog.getByLabel("Owner");

export const repoNameField = (dialog: Locator): Locator =>
  dialog.getByLabel("Repository name");

/**
 * Opens the New project dialog, picks the route, names the project, ticks the option and (unless `submit` is false) presses
 * Create project. Returns the dialog.
 */
export async function createWithRepository(
  page: Page,
  o: {
    route: "blank" | "template";
    template?: string;
    name: string;
    owner?: string;
    publishDocs?: boolean;
    submit?: boolean;
  },
): Promise<Locator> {
  const dialog = await openNewProjectDialog(page);
  await dialog.getByLabel("Name", { exact: true }).fill(o.name);
  await setPublishDocs(dialog, o.publishDocs ?? true);
  if (o.route === "template") {
    await dialog.getByRole("radio", { name: "From a template" }).check();
    await dialog
      .getByRole("radio", { name: o.template ?? "Hello world", exact: true })
      .check();
  } else {
    await dialog.getByRole("radio", { name: "Start blank" }).check();
  }
  await createRepoOption(dialog).check();
  if (o.owner !== undefined) await ownerField(dialog).fill(o.owner);
  if (o.submit !== false)
    await newProjectDialog(page)
      .getByRole("button", { name: "Create project" })
      .click();
  return dialog;
}
