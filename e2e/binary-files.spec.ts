import { expect, type Page, test } from "@playwright/test";
import { clearStorage, exportAll, restoreBackup } from "./backup.ts";
import { PNG_BYTES, seedV1Database, tryOpenAt, zipWithPng } from "./binary.ts";
import { exportZip, stripFolder } from "./export.ts";
import { expandPath, showFiles, treeRow } from "./files.ts";
import { importFromGithub, reportDialog } from "./github-import.ts";
import { mockGithub, repoFromFiles } from "./github-mock.ts";
import { openPathInUi, preview } from "./markdown.ts";
import {
  appStarted,
  readStoredDatabase,
  reopenAfterReload,
  switcher,
} from "./projects.ts";
import { chooseZip, closeImportReport } from "./zips.ts";

const NOTICE =
  "logo.png is a binary file. nf-builder keeps it and exports it unchanged but can't open it.";

const openApp = async (page: Page) => {
  await page.goto("./");
  await appStarted(page);
};

/** Imports a zip through the New project dialog and waits for the project and its report. */
async function importZip(page: Page, zip: string, name: string) {
  const dialog = await chooseZip(page, zip);
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByRole("button", { name: "Create" }).click();
  await dialog.waitFor({ state: "hidden" });
  await closeImportReport(page);
  await page
    .getByRole("banner")
    .getByRole("button", { name, exact: true })
    .waitFor();
}

test("F-407 step 1 IO-11 FI-32: a zip with a png is stored, listed, and opening it shows the notice", async ({
  page,
}, testInfo) => {
  await openApp(page);
  await importZip(page, zipWithPng(testInfo), "png project");
  const db = await readStoredDatabase(page);
  const stored = (db.stores.files?.records ?? []) as {
    path: string;
    text?: string;
    bytes?: Uint8Array;
  }[];
  const png = stored.find((f) => f.path === "assets/logo.png");
  expect(png?.text).toBeUndefined();
  expect(Buffer.from(png?.bytes ?? [])).toEqual(Buffer.from(PNG_BYTES));
  await showFiles(page);
  await expandPath(page, "assets/logo.png");
  const row = treeRow(page, "assets/logo.png");
  await expect(row.locator(".file-tag")).toHaveText("Binary");
  await row.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText(NOTICE)).toBeVisible();
  await expect(page.getByRole("tab", { name: "logo.png" })).toHaveCount(0);
  await expect(page.locator(".monaco-editor")).toHaveCount(0);
});

test("F-407 step 2 IO-20: export keeps the png byte for byte", async ({
  page,
}, testInfo) => {
  await openApp(page);
  await importZip(page, zipWithPng(testInfo), "png zip");
  const out = await exportZip(page, { layout: false });
  const files = stripFolder(out.files, "png zip");
  expect(Object.keys(files).sort()).toEqual(["assets/logo.png", "main.nf"]);
  expect(Buffer.from(files["assets/logo.png"] ?? [])).toEqual(
    Buffer.from(PNG_BYTES),
  );
});

test("F-407 step 3: v1 database migrates to v2; a v1 open is refused", async ({
  page,
}) => {
  await seedV1Database(page, [
    { id: "p1", name: "Old one", files: { "main.nf": "workflow {\n}\n" } },
    { id: "p2", name: "Old two", files: { "README.md": "# two\n" } },
  ]);
  await openApp(page);
  await reopenAfterReload(page, "Old one");
  await expect(switcher(page)).toContainText("Old");
  const db = await readStoredDatabase(page);
  expect(db.version).toBe(2);
  expect(
    ((db.stores.projects?.records ?? []) as { id: string }[])
      .map((p) => p.id)
      .sort(),
  ).toEqual(["p1", "p2"]);
  const files = (db.stores.files?.records ?? []) as {
    projectId: string;
    path: string;
    text: string;
  }[];
  expect(
    files
      .filter(
        (f) => f.projectId !== undefined && !f.path.startsWith(".nf-builder/"),
      )
      .map((f) => [f.projectId, f.path, f.text])
      .sort(),
  ).toEqual([
    ["p1", "main.nf", "workflow {\n}\n"],
    ["p2", "README.md", "# two\n"],
  ]);
  // an older build asks for version 1 and is refused
  expect(await tryOpenAt(page, 1)).toBe("VersionError");
});

test("F-407 step 4 FI-32 IO-12: a png imported from GitHub is listed, and Files view Enter and a Markdown link both give the notice, with no tab and no Monaco", async ({
  page,
}) => {
  const repo = repoFromFiles("ewels/png-demo", "b".repeat(40), [
    { path: "main.nf", bytes: Buffer.from("workflow {\n}\n") },
    {
      path: "README.md",
      bytes: Buffer.from("# Demo\n\n[logo](assets/logo.png)\n"),
    },
    { path: "assets/logo.png", bytes: Buffer.from(PNG_BYTES) },
  ]);
  await mockGithub(page, [repo]);
  await openApp(page);
  await importFromGithub(page, "ewels/png-demo", "");
  await expect(reportDialog(page)).toBeVisible();
  await reportDialog(page).getByRole("button", { name: "Done" }).click();
  await showFiles(page);
  await expandPath(page, "assets/logo.png");
  await expect(
    treeRow(page, "assets/logo.png").locator(".file-tag"),
  ).toHaveText("Binary");
  await treeRow(page, "assets/logo.png").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText(NOTICE)).toBeVisible();
  // dismiss that notice, so the one the Markdown link raises is its own
  await page.getByRole("button", { name: "Dismiss" }).click();
  await expect(page.getByText(NOTICE)).toHaveCount(0);
  // a Markdown link to it
  await openPathInUi(page, "README.md");
  await preview(page).getByRole("link", { name: "logo" }).click();
  await expect(page.getByText(NOTICE)).toBeVisible();
  expect(await openPathInUi(page, "assets/logo.png")).toBe("binary");
  await expect(page.getByRole("tab", { name: "logo.png" })).toHaveCount(0);
  await expect(page.locator(".monaco-editor")).toHaveCount(0);
});

test("F-407 F-406 IO-04: a backup of a project with a png restores it byte for byte", async ({
  page,
}, testInfo) => {
  await openApp(page);
  await importZip(page, zipWithPng(testInfo), "png backup");
  const backup = await exportAll(page);
  const inBackup = Object.entries(backup.files).find(([name]) =>
    name.endsWith("/assets/logo.png"),
  );
  expect(Buffer.from(inBackup?.[1] ?? [])).toEqual(Buffer.from(PNG_BYTES));
  await clearStorage(page);
  await restoreBackup(page, backup.path, 1);
  const db = await readStoredDatabase(page);
  const png = (
    (db.stores.files?.records ?? []) as {
      path: string;
      text?: string;
      bytes?: Uint8Array;
    }[]
  ).find((f) => f.path === "assets/logo.png");
  expect(png?.text).toBeUndefined();
  expect(Buffer.from(png?.bytes ?? [])).toEqual(Buffer.from(PNG_BYTES));
});
