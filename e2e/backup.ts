// Helpers for the backup end-to-end tests (F-406): Export all projects in the switcher, a cleared database, and the header's
// Import restoring a backup.
import { readFileSync } from "node:fs";
import { expect, type FrameLocator, type Page } from "@playwright/test";
import { unzipSync } from "fflate";
import { centralEntries } from "../packages/sources/test/fixtures/zip-attrs.ts";
import { canvasReady } from "./canvas.ts";
import type { ExportedZip } from "./export.ts";
import {
  appStarted,
  expectNoProject,
  readStoredDatabase,
  switcher,
} from "./projects.ts";
import { canvasNodeIds, openNewProjectDialog } from "./templates.ts";

/** Opens Export all projects… in the switcher panel and downloads the backup. */
export async function exportAll(
  page: Page,
  root: Page | FrameLocator = page,
): Promise<ExportedZip> {
  await switcher(root).click();
  await root
    .locator(".project-panel")
    .getByRole("button", { name: "Export all projects…" })
    .click();
  const dialog = root.getByRole("dialog", { name: "Export all projects" });
  await dialog.waitFor();
  const button = dialog.getByRole("button", { name: "Export", exact: true });
  // the counts load after the dialog opens; until then the button is disabled
  await expect(button).toBeEnabled();
  const download = page.waitForEvent("download");
  await button.click();
  const saved = await download;
  await dialog.waitFor({ state: "hidden" });
  const path = await saved.path();
  const bytes = new Uint8Array(readFileSync(path));
  return {
    fileName: saved.suggestedFilename(),
    path,
    files: unzipSync(bytes),
    entries: centralEntries(bytes),
  };
}

/** Deletes the database, reloads and waits for an empty workspace. */
export async function clearStorage(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.deleteDatabase("nf-builder");
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      }),
  );
  await page.reload();
  await appStarted(page);
  await expectNoProject(page);
  const db = await readStoredDatabase(page);
  expect(db.stores.projects?.records).toEqual([]);
  expect(db.stores.files?.records).toEqual([]);
}

/** New project… on its Import route (UX-01, ADR 0123), the backup chosen, "Restore <expected> projects", and the report closed. */
export async function restoreBackup(
  root: Page | FrameLocator,
  path: string,
  expected: number,
): Promise<void> {
  const dialog = await openNewProjectDialog(root);
  await dialog.getByRole("radio", { name: "Import" }).check();
  await dialog.getByRole("radio", { name: "Zip file" }).check();
  await dialog.getByLabel("Zip file to import").setInputFiles(path);
  await dialog
    .getByRole("button", {
      name: `Restore ${expected} ${expected === 1 ? "project" : "projects"}`,
    })
    .click();
  const report = root.getByRole("dialog", { name: "Backup restored" });
  await expect(report).toBeVisible({ timeout: 30_000 });
  await report.getByRole("button", { name: "Done" }).click();
  await expect(report).toBeHidden();
}

/** Opens a stored project from the switcher panel and waits for its canvas. */
export async function openFromPanel(page: Page, name: string): Promise<void> {
  await switcher(page).click();
  await page
    .locator(".project-panel")
    .getByRole("button", { name, exact: true })
    .click();
  await expect(switcher(page)).toHaveText(name);
  await canvasReady(page);
}

export { canvasNodeIds };
