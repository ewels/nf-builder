import { expect, type Page, test } from "@playwright/test";
import { canvasReady, openFixture } from "./canvas.ts";
import { watchForCspViolations } from "./csp.ts";
import {
  deleteRow,
  expandPath,
  filesPanel,
  showFiles,
  treeRow,
  visiblePaths,
} from "./files.ts";

const searchBox = (page: Page) =>
  page.getByRole("searchbox", { name: "Search files" });
const tree = (page: Page, name: "Project files" | "Search results") =>
  filesPanel(page).getByRole("tree", { name });

async function open(page: Page): Promise<void> {
  await page.goto("./");
  await openFixture(page);
  await canvasReady(page);
  await showFiles(page);
  await expect(treeRow(page, "modules")).toBeVisible();
}

/** Types a query and waits for these results, in order. */
async function search(
  page: Page,
  query: string,
  paths: readonly string[],
): Promise<void> {
  await searchBox(page).fill(query);
  await expect.poll(() => visiblePaths(page)).toEqual(paths);
}

const MODULE_SCRIPTS = [
  "modules/local/greet/main.nf",
  "modules/local/legacy_count/main.nf",
  "modules/nf-core/wordcount/main.nf",
];

test("UX-16 ADR-0130: the search box above the tree gives a flat list for text and globs, and Escape brings the tree back as it was", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const watch = await watchForCspViolations(page);
  await open(page);
  await expandPath(page, "modules/local/greet");
  const before = await visiblePaths(page);

  const box = await searchBox(page).boundingBox();
  const newFile = await filesPanel(page)
    .getByRole("button", { name: "New file" })
    .boundingBox();
  if (box === null || newFile === null) throw new Error("no box");
  expect(newFile.y - (box.y + box.height)).toBe(8);

  await search(page, "greet", ["modules/local/greet/main.nf"]);
  await expect(tree(page, "Search results")).toBeVisible();
  await expect(tree(page, "Project files")).toHaveCount(0);
  await expect(filesPanel(page).getByRole("status")).toHaveText("1 file found");
  const row = treeRow(page, "modules/local/greet/main.nf");
  await expect(row).toHaveAttribute("title", "modules/local/greet/main.nf");
  await expect(row.locator(".file-folder")).toHaveText("modules/local/greet");
  await expect(row).toHaveAttribute("aria-level", "1");

  await search(page, "*.nf", [
    "legacy.nf",
    "main.nf",
    ...MODULE_SCRIPTS,
    "pipelines/upper.nf",
    "workflows.nf",
  ]);
  await expect(filesPanel(page).getByRole("status")).toHaveText(
    "7 files found",
  );
  await search(page, "modules/**/main.nf", MODULE_SCRIPTS);
  await search(page, "*.nf !modules/", [
    "legacy.nf",
    "main.nf",
    "pipelines/upper.nf",
    "workflows.nf",
  ]);
  await search(page, "zzz", []);
  await expect(filesPanel(page).getByRole("status")).toHaveText(
    'No files match "zzz".',
  );
  await expect(filesPanel(page).getByRole("tree")).toHaveCount(0);

  await searchBox(page).press("Escape");
  await expect(searchBox(page)).toHaveValue("");
  await expect(tree(page, "Project files")).toBeVisible();
  await expect.poll(() => visiblePaths(page)).toEqual(before);
  await expect(filesPanel(page).locator(".files-status")).toBeEmpty();
  expect(await watch.violations()).toEqual([]);
});

test("UX-16 ADR-0130: Down moves to the results, Enter opens one, and typing shortcut letters stays in the box", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await open(page);

  await searchBox(page).click();
  await page.keyboard.type("gsc/");
  await expect(searchBox(page)).toHaveValue("gsc/");
  await expect(searchBox(page)).toBeFocused();
  await expect(page.locator(".workflow-canvas")).toBeVisible();

  await search(page, "upper", ["pipelines/upper.nf"]);
  await searchBox(page).press("Enter");
  await expect(page.getByRole("tab", { name: /upper/i })).toHaveAttribute(
    "aria-selected",
    "true",
  );

  await search(page, "words", ["data/words.txt"]);
  await searchBox(page).press("ArrowDown");
  await expect(treeRow(page, "data/words.txt")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("tab", { name: /words\.txt/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(searchBox(page)).toHaveValue("words");

  // Escape in the results brings the tree back and returns to the box
  await treeRow(page, "data/words.txt").focus();
  await page.keyboard.press("Escape");
  await expect(searchBox(page)).toHaveValue("");
  await expect(searchBox(page)).toBeFocused();
  await expect(tree(page, "Project files")).toBeVisible();
});

test("UX-16 ADR-0130: deleting a result keeps the search, and focus stays in the panel", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await open(page);

  await search(page, "legacy", [
    "legacy.nf",
    "modules/local/legacy_count/main.nf",
  ]);
  await deleteRow(page, "legacy.nf", "key");
  await expect
    .poll(() => visiblePaths(page))
    .toEqual(["modules/local/legacy_count/main.nf"]);
  await expect(searchBox(page)).toHaveValue("legacy");
  await expect(
    treeRow(page, "modules/local/legacy_count/main.nf"),
  ).toBeFocused();

  // the last result: focus goes to the box
  await search(page, "words", ["data/words.txt"]);
  await deleteRow(page, "data/words.txt", "key");
  await expect(filesPanel(page).getByRole("status")).toHaveText(
    'No files match "words".',
  );
  await expect(searchBox(page)).toBeFocused();
});
