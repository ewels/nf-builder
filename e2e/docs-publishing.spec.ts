// F-606 (FI-40, FI-42, FI-43): docs publishing for a new project and for an existing one.
import { expect, test } from "@playwright/test";
import { expandPath, showFiles, treeRow } from "./files.ts";
import { pressUndo } from "./history.ts";
import { appStarted, readFile } from "./projects.ts";
import { openPage } from "./rail.ts";
import { createFromTemplate, templateFilesOnDisk } from "./templates.ts";
import { chooseZip, closeImportReport, writeZip } from "./zips.ts";

const DOCS = [
  ".github/workflows/docs.yml",
  "docs/output.md",
  "docs/usage.md",
] as const;
const SETUP =
  "One-time setup: in the repository's Settings → Pages, set Source to GitHub Actions.";

test("F-606 step 1 FI-40 FI-42: from a template with Publish docs on, Files shows the docs files and README.md has the Settings → Pages line", async ({
  page,
}) => {
  await page.goto("./");
  await appStarted(page);
  await createFromTemplate(page, "Hello world", "Docs on", {
    publishDocs: true,
  });
  for (const path of DOCS) expect(await readFile(page, path)).not.toBeNull();
  expect(await readFile(page, "README.md")).toContain(SETUP);
  await showFiles(page);
  await expandPath(page, "docs/usage.md");
  await expect(treeRow(page, "docs/output.md")).toBeVisible();
  await expandPath(page, ".github/workflows/docs.yml");
});

test("F-606 step 1: with Publish docs off, none of them", async ({ page }) => {
  await page.goto("./");
  await appStarted(page);
  await createFromTemplate(page, "Hello world", "Docs off", {
    publishDocs: false,
  });
  for (const path of DOCS) expect(await readFile(page, path)).toBeNull();
  expect(await readFile(page, "README.md")).not.toContain("Settings → Pages");
});

test("F-606 step 3 FI-43: a zip import of the hello-world tree has no docs files; the Docs site page adds the three files and the README line; undo removes them", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const files: Record<string, string> = {};
  for (const f of templateFilesOnDisk("hello-world")) files[f.path] = f.text;
  const zip = testInfo.outputPath("hello.zip");
  writeZip(files, zip);
  await page.goto("./");
  await appStarted(page);
  const dialog = await chooseZip(page, zip);
  await dialog.getByLabel("Name").fill("Imported hello");
  await dialog.getByRole("button", { name: "Create" }).click();
  await dialog.waitFor({ state: "hidden" });
  await closeImportReport(page);
  for (const path of DOCS) expect(await readFile(page, path)).toBeNull();
  const readme = await readFile(page, "README.md");

  await openPage(page, "Docs site, not created yet");
  await expect(page.locator(".docs-files")).toContainText(
    ".github/workflows/docs.yml",
  );
  await page.getByRole("button", { name: /^Add \d+ files?$/ }).click();
  await expect(page.locator(".page-bar .badge")).toHaveText("Set up");
  for (const path of DOCS) expect(await readFile(page, path)).not.toBeNull();
  expect(await readFile(page, "README.md")).toContain(SETUP);

  // undo is pressed on the canvas
  await openPage(page, "Workflow");
  await pressUndo(page);
  for (const path of DOCS) expect(await readFile(page, path)).toBeNull();
  expect(await readFile(page, "README.md")).toBe(readme);
});
