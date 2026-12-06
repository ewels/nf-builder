import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { canvasReady, layoutSettled, node } from "./canvas.ts";
import { watchForCspViolations } from "./csp.ts";
import { readProject } from "./engine.ts";
import {
  createInFiles,
  deleteRow,
  expandPath,
  filesPanel,
  moveRow,
  renameRow,
  showFiles,
  treeRow,
} from "./files.ts";
import { historyStatus } from "./history.ts";
import { projectFiles } from "./palette-add.ts";
import { engineDiagnostics } from "./problems.ts";
import { appStarted, reopenAfterReload } from "./projects.ts";
import { applyOutcome, PHONE } from "./read-only.ts";
import { createFromTemplate, templateFilesOnDisk } from "./templates.ts";

const CASE = join(REPO_ROOT, "tools/oracle/cases/f313-move-module");
const SCHEMA = "nextflow_schema.json";

// the header's button, not the toast's action of the same name
const undo = (page: Page) =>
  page
    .locator(".history-controls")
    .getByRole("button", { name: "Undo", exact: true })
    .click();
const tab = (page: Page, name: string) =>
  page.getByRole("tab", { name, exact: true });
const toastText = (page: Page) =>
  page.locator("[data-toast] .toast-text").last();

/** A new stored project from the Hello world template with the Files view shown. */
async function hello(page: Page, name: string): Promise<void> {
  await page.goto("./");
  await appStarted(page);
  await createFromTemplate(page, "Hello world", name);
  await canvasReady(page);
  await layoutSettled(page);
  await showFiles(page);
}

const asMap = (files: { path: string; text: string }[]) =>
  Object.fromEntries(files.map((f) => [f.path, f.text]));

test("F-313 step 1 UX-16 AR-21 AR-23: rename say_hello's main.nf to hello.nf and move it to modules/greetings: main.nf's include follows, the problems count doesn't rise, and undo restores every byte", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const watch = await watchForCspViolations(page);
  await hello(page, "files-manage");
  const template = asMap(templateFilesOnDisk("hello-world"));
  const start = await projectFiles(page);
  expect(start).toEqual(template);
  const problems = (await engineDiagnostics(page)).length;

  await createInFiles(page, "folder", "modules/greetings");
  const withFolder = await projectFiles(page);
  await expandPath(page, "modules/local/say_hello/main.nf");
  await renameRow(page, "modules/local/say_hello/main.nf", "hello.nf");
  await expect(treeRow(page, "modules/local/say_hello/hello.nf")).toBeVisible();
  await expect(toastText(page)).toContainText(
    "Renamed modules/local/say_hello/main.nf to hello.nf.",
  );
  await moveRow(page, "modules/local/say_hello/hello.nf", "modules/greetings");
  await expandPath(page, "modules/greetings/hello.nf");
  await expect(treeRow(page, "modules/greetings/hello.nf")).toBeVisible();

  const expected = {
    ...asMap(readProject(CASE)),
    [SCHEMA]: template[SCHEMA] as string,
    "modules/greetings/.gitkeep": "",
  };
  expect(await projectFiles(page)).toEqual(expected);
  expect((await engineDiagnostics(page)).length).toBeLessThanOrEqual(problems);

  await undo(page);
  await undo(page);
  expect(await projectFiles(page)).toEqual(withFolder);
  await undo(page);
  expect(await projectFiles(page)).toEqual(start);
  expect(await watch.violations()).toEqual([]);
});

test("F-313 step 2 UX-16 AR-23: delete a file and a folder: rows and tabs go, undo brings them back byte for byte, and after a reload they stay gone", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await hello(page, "files-delete");
  const start = await projectFiles(page);

  // the file: open it in a tab, then the Delete key on its row
  await treeRow(page, "README.md").click();
  await expect(tab(page, "README.md")).toBeVisible();
  await deleteRow(page, "README.md", "key");
  await expect(treeRow(page, "README.md")).toHaveCount(0);
  await expect(tab(page, "README.md")).toHaveCount(0);
  await expect(toastText(page)).toContainText("Deleted README.md.");

  // the folder: its file open in a tab, then the menu
  await expandPath(page, "modules/local/say_hello/main.nf");
  await treeRow(page, "modules/local/say_hello/main.nf").click();
  await expect(tab(page, "say_hello/main.nf")).toBeVisible();
  await deleteRow(page, "modules", "menu");
  await expect(treeRow(page, "modules")).toHaveCount(0);
  await expect(tab(page, "say_hello/main.nf")).toHaveCount(0);
  await expect(toastText(page)).toContainText("Deleted modules.");
  expect(Object.keys(await projectFiles(page))).not.toContain(
    "modules/local/say_hello/main.nf",
  );

  await undo(page);
  await undo(page);
  expect(await projectFiles(page)).toEqual(start);
  await expect(treeRow(page, "README.md")).toBeVisible();
  await expect(treeRow(page, "modules")).toBeVisible();

  await deleteRow(page, "README.md", "key");
  await deleteRow(page, "modules", "menu");
  await expect(treeRow(page, "modules")).toHaveCount(0);
  const gone = await projectFiles(page);
  expect(Object.keys(gone)).not.toContain("README.md");
  await page.reload();
  await reopenAfterReload(page);
  await appStarted(page);
  await showFiles(page);
  await expect(filesPanel(page)).toBeVisible();
  await expect(treeRow(page, "main.nf")).toBeVisible();
  await expect(treeRow(page, "README.md")).toHaveCount(0);
  await expect(treeRow(page, "modules")).toHaveCount(0);
  expect(await projectFiles(page)).toEqual(gone);
});

test("F-313 step 2: the root main.nf can't be renamed, moved or deleted: its menu items are disabled and the Delete key says why", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await hello(page, "files-root");
  await treeRow(page, "main.nf").click({ button: "right" });
  const menu = page.getByRole("menu", { name: /^Actions for / });
  for (const name of [/^Rename/, /^Move to/, /^Delete/])
    await expect(menu.getByRole("menuitem", { name })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  await page.keyboard.press("Escape");
  await treeRow(page, "main.nf").focus();
  await page.keyboard.press("Delete");
  await expect(toastText(page)).toContainText(
    "main.nf holds the pipeline's entry workflow.",
  );
  await expect(treeRow(page, "main.nf")).toBeVisible();
});

test("F-313 ADR-0056: read-only renders no Files view and the store refuses", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await hello(page, "files-read-only");
  await page.setViewportSize(PHONE);
  await expect(page.locator("#column-left")).toHaveCount(0);
  for (const command of [
    { kind: "deleteFile", path: "README.md" },
    { kind: "moveFile", path: "README.md", newPath: "docs/README.md" },
  ]) {
    const outcome = await applyOutcome(page, command);
    expect(outcome.ok).toBe(false);
    expect(outcome.code).toBe("read-only");
  }
});

test("F-313 AR-23 UX-70: the Delete key on a Files row deletes only the file, not the selected canvas nodes: one edit, one undo step", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await hello(page, "files-delete-key");
  const greeting = "main.nf#/greeting_file";
  await node(page, greeting).click();
  await expect(node(page, greeting)).toHaveClass(/selected/);
  const before = (await historyStatus(page)).undoCount;
  await treeRow(page, "README.md").focus();
  await page.keyboard.press("Delete");
  await expect(treeRow(page, "README.md")).toHaveCount(0);
  await expect(node(page, greeting)).toBeVisible();
  const after = await historyStatus(page);
  expect(after.undoCount).toBe(before + 1);
  expect(after.undo).toBe("Delete README.md");
});

test("F-313 UX-70 QA-10: after a menu Delete focus lands on the parent folder the view reveals, not the first row", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await hello(page, "files-delete-focus");
  await createInFiles(page, "file", "modules/local/keep.txt");
  await expandPath(page, "modules/local/say_hello/main.nf");
  await deleteRow(page, "modules/local/say_hello", "menu");
  await expect(treeRow(page, "modules/local/say_hello")).toHaveCount(0);
  await expect(treeRow(page, "modules/local")).toBeFocused();
});
