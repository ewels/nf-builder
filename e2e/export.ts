// Helpers for the export end-to-end tests (F-404): the header's Export dialog, the downloaded zip read back with fflate.
import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { unzipSync } from "fflate";
import {
  type CentralEntry,
  centralEntries,
} from "../packages/sources/test/fixtures/zip-attrs.ts";
import { appStarted, switcher } from "./projects.ts";
import { chooseZip, closeImportReport } from "./zips.ts";

export interface ExportedZip {
  readonly fileName: string;
  /** Where Playwright saved the download, so a test can import the real file. */
  readonly path: string;
  /** Every entry's bytes by its full name in the zip. */
  readonly files: Record<string, Uint8Array>;
  /** The central directory: creator OS and Unix mode per entry. */
  readonly entries: CentralEntry[];
}

/** Opens the Export dialog, leaves the layout box as `layout` says (default: ticked) and downloads the zip. */
export async function exportZip(
  page: Page,
  options: { layout?: boolean } = {},
): Promise<ExportedZip> {
  // a project linked to GitHub has no Export .zip in the header: its Export project… is in the switcher (UX-63, ADR 0123)
  const headerExport = page
    .getByRole("banner")
    .getByRole("button", { name: "Export .zip" });
  if ((await headerExport.count()) > 0) await headerExport.click();
  else {
    await switcher(page).click();
    await page.getByRole("button", { name: "Export project…" }).click();
  }
  const dialog = page.getByRole("dialog", { name: "Export project" });
  await dialog.waitFor();
  const button = dialog.getByRole("button", { name: "Export", exact: true });
  // the file list loads after the dialog opens; until then the checkbox is disabled and the button too
  await expect(button).toBeEnabled();
  const box = dialog.getByRole("checkbox");
  if (options.layout !== undefined && (await box.isEnabled())) {
    await box.setChecked(options.layout);
    await expect(box).toBeChecked({ checked: options.layout });
  }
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

/** The files under `<folder>/`, keyed by their path inside the project; throws when an entry sits elsewhere. */
export function stripFolder(
  files: Record<string, Uint8Array>,
  folder: string,
): Record<string, Uint8Array> {
  const out: Record<string, Uint8Array> = {};
  for (const [name, bytes] of Object.entries(files)) {
    if (!name.startsWith(`${folder}/`))
      throw new Error(`${name} isn't under ${folder}/`);
    out[name.slice(folder.length + 1)] = bytes;
  }
  return out;
}

/** Imports a zip through the New project dialog and waits for the project to open. */
export async function importZip(
  page: Page,
  zip: string,
  name: string,
): Promise<void> {
  await page.goto("./");
  await appStarted(page);
  const dialog = await chooseZip(page, zip);
  await dialog.getByLabel("Name").fill(name);
  // the Review step's primary
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });
  await closeImportReport(page);
  await page
    .getByRole("banner")
    .getByRole("button", { name, exact: true })
    .waitFor();
}
