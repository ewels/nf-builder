// Helpers for the Code view end-to-end tests (F-208).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Locator, type Page } from "@playwright/test";
import {
  initialJsFiles,
  type Manifest,
} from "../scripts/check-bundle-budget.ts";
import { REPO_ROOT, WEB_DIST } from "../scripts/check-common.ts";
import { openProject } from "./canvas.ts";
import { readProject } from "./engine.ts";
import { E2E_BASE_PATH } from "./urls.ts";

/** A message only Monaco's core contains (the worker-loading error). */
export const MONACO_MARKER =
  "MonacoEnvironment.getWorkerUrl or MonacoEnvironment.getWorker";

/** The built JavaScript files outside the initial load, as `assets/...` paths. */
export function lazyJsFiles(): { initial: string[]; lazy: string[] } {
  const manifest = JSON.parse(
    readFileSync(join(WEB_DIST, ".vite/manifest.json"), "utf8"),
  ) as Manifest;
  const html = readFileSync(join(WEB_DIST, "index.html"), "utf8");
  const initial = initialJsFiles(manifest, html, E2E_BASE_PATH);
  const lazy = readdirSync(join(WEB_DIST, "assets"))
    .filter((f) => f.endsWith(".js"))
    .map((f) => `assets/${f}`)
    .filter((f) => !initial.includes(f));
  return { initial, lazy };
}

/** The lazy files that hold Monaco's core. */
export const monacoChunks = (): string[] =>
  lazyJsFiles().lazy.filter((f) =>
    readFileSync(join(WEB_DIST, f), "utf8").includes(MONACO_MARKER),
  );

export const F208_BEFORE = join(REPO_ROOT, "tools/oracle/cases/f208-code-edit");
export const F208_AFTER = join(
  REPO_ROOT,
  "tools/oracle/cases/f208-code-edit-after",
);

/** The Monaco editor of the open code view. */
export const editor = (page: Page): Locator => page.locator(".monaco-editor");

/** The Graph, Split or Code option of the active tab's view-mode toggle. */
export const radio = (page: Page, name: string): Locator =>
  page.getByRole("radiogroup", { name: "View mode" }).getByRole("radio", {
    name,
  });

/** The code pane's sync status (`data-sync`). */
export const syncStatus = (page: Page): Locator =>
  page.locator(".code-pane-status");

/** The code pane's status line under the editor: cursor, language, the file's state (F-717). */
export const codeStatus = (page: Page): Locator => page.locator(".code-status");

/** Opens the f208 project (before the valid edit) in the UI. */
export const openCodeFixture = (page: Page) =>
  openProject(page, readProject(F208_BEFORE));

/**
 * Clicks near the left edge of the code, which gives the editor the focus. Not the middle of `.view-lines`, a very wide
 * element: that point can be on the vertical scrollbar, and Playwright's retries then scroll `.editor-scrollable`
 * sideways natively, which Monaco never undoes. `scope` holds one editor. y 50 is below the scroll shadow; an editor
 * shorter than that is clicked at its middle height.
 */
export async function clickCode(
  scope: Page | Locator,
  options: { button?: "right" } = {},
): Promise<void> {
  const code = scope.locator(".monaco-editor .editor-scrollable");
  await code.waitFor();
  const height = (await code.boundingBox())?.height ?? 0;
  await code.click({
    ...options,
    position: { x: 5, y: Math.min(50, height / 2) },
  });
}

/** Asserts no code editor has been scrolled sideways behind Monaco's back, so a shot starts at the code's left edge. */
export async function expectCodeUnscrolled(page: Page): Promise<void> {
  const lefts = await page
    .locator(".monaco-editor .editor-scrollable")
    .evaluateAll((els) => els.map((el) => el.scrollLeft));
  expect(lefts.length).toBeGreaterThan(0);
  expect(lefts).toEqual(lefts.map(() => 0));
}

/** Waits until the code shots are still: Monaco's tokens drawn, fonts loaded, and its scrollbars faded. */
export async function codeReady(page: Page): Promise<void> {
  await expect(page.getByText("Loading editor…")).toHaveCount(0);
  await expect(
    page.locator(".monaco-editor .view-line span span").first(),
  ).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(0, 0);
  await expect(page.locator(".monaco-editor .scrollbar.visible")).toHaveCount(
    0,
  );
  await expectCodeUnscrolled(page);
}

/** Puts the cursor at the end of 1-based `line`. */
async function toLineEnd(page: Page, line: number): Promise<void> {
  await clickCode(page);
  await page.keyboard.press("ControlOrMeta+Home");
  for (let i = 1; i < line; i++) await page.keyboard.press("ArrowDown");
  await page.keyboard.press("End");
}

/** Starts a new line after 1-based `line` holding `text` (the editor keeps the indent). */
export async function insertAfterLine(
  page: Page,
  line: number,
  text: string,
): Promise<void> {
  await toLineEnd(page, line);
  await page.keyboard.press("Enter");
  await page.keyboard.insertText(text);
}

/** Types `text` at the end of 1-based `line`. */
export async function appendToLine(
  page: Page,
  line: number,
  text: string,
): Promise<void> {
  await toLineEnd(page, line);
  await page.keyboard.insertText(text);
}

export const fileText = (dir: string): string =>
  readFileSync(join(dir, "main.nf"), "utf8");

/** 1-based number of the first line of `main.nf` that equals `line`. */
export const lineNumberOf = (dir: string, line: string): number =>
  fileText(dir).split("\n").indexOf(line) + 1;

export const GREETED_LINE = "    greeted = GREET(names)";

/** The ids of the nodes drawn on the canvas, sorted. */
export const canvasIds = async (page: Page): Promise<string[]> =>
  (
    await page
      .locator(".react-flow__node")
      .evaluateAll((els) => els.map((el) => el.getAttribute("data-id") ?? ""))
  ).sort();
