// Helpers for creating a GitHub repository from the New project dialog (F-413) and from the GitHub page (F-725).
import type { Locator, Page } from "@playwright/test";
import { githubPage } from "./github-push.ts";
import { openNewProjectDialog, setPublishDocs } from "./templates.ts";

/** The "Create a GitHub repository" checkbox. */
export const createRepoOption = (dialog: Locator): Locator =>
  dialog.getByRole("checkbox", { name: "Create a GitHub repository" });

export const ownerField = (dialog: Locator): Locator =>
  dialog.getByLabel("Owner");

export const repoNameField = (dialog: Locator): Locator =>
  dialog.getByLabel("Repository name");

/**
 * Opens the New project dialog, picks the route (From a template picks Hello world), names the project, ticks the option and (unless `submit` is false) presses
 * Create project. Returns the dialog.
 */
export async function createWithRepository(
  page: Page,
  o: {
    route: "blank" | "template";
    name: string;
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
      .getByRole("radio", { name: "Hello world", exact: true })
      .check();
  } else {
    await dialog.getByRole("radio", { name: "Start blank" }).check();
  }
  await createRepoOption(dialog).check();
  if (o.submit !== false)
    await dialog.getByRole("button", { name: "Create project" }).click();
  return dialog;
}

/** Fills the GitHub page's form for a project that isn't linked and (unless `submit` is false) sends it. */
export async function createRepositoryFromPage(
  page: Page,
  o: { name?: string; owner?: string; submit?: boolean } = {},
): Promise<Locator> {
  const view = githubPage(page);
  if (o.owner !== undefined) await ownerField(view).fill(o.owner);
  if (o.name !== undefined) await repoNameField(view).fill(o.name);
  if (o.submit !== false)
    await view.getByRole("button", { name: "Create repository" }).click();
  return view;
}
