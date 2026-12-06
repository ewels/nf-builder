// Helpers for the problems panel end-to-end tests (F-309). The engine hook is `window.nfBuilderEngine`.
import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { openProject } from "./canvas.ts";
import { type EngineHook, readProject } from "./engine.ts";

/** One fixable `deprecated-channel` warning and two suggestions (the `legacy-workflow` and `legacy-process` codes). */
export const F309_FIXTURE = join(REPO_ROOT, "tools/oracle/cases/f309-problems");
/** The same tree with `channel.of`: what the quick fix must produce. */
export const F309_FIXED = join(
  REPO_ROOT,
  "tools/oracle/cases/f309-problems-fixed",
);

export const openProblemsFixture = (page: Page) =>
  openProject(page, readProject(F309_FIXTURE));

/** Waits until the status bar holds the project's diagnostics for its current revision. */
export const problemsReady = (page: Page): Locator =>
  page.locator('.status-bar[data-diagnostics="ready"]');

/** The status-bar count button: the problems one or the suggestions one. */
export const statusCount = (
  page: Page,
  kind: "problems" | "suggestions",
): Locator => page.locator(`.status-bar #status-${kind}`);

/** The panel, at the bottom of the centre column. */
export const problemsPanel = (page: Page): Locator =>
  page.locator("main #problems-panel");

/** The rows of the panel's current tab whose code is `code` (all rows when omitted). */
export const problemRow = (page: Page, code?: string): Locator => {
  const rows = problemsPanel(page).locator(".problem-row");
  return code === undefined
    ? rows
    : rows.filter({ has: page.locator(".problem-code", { hasText: code }) });
};

/** The engine's own diagnostics, through the test hook. */
export function engineDiagnostics(page: Page) {
  return page.evaluate(async () => {
    const result = await (
      window as unknown as { nfBuilderEngine: EngineHook }
    ).nfBuilderEngine.diagnostics();
    return result.diagnostics ?? [];
  });
}

/** The code editor's selection as `line:column-line:column` (its `data-selection`), or null with no editor. */
export const editorSelection = (page: Page): Promise<string | null> =>
  page.locator(".code-editor-host").getAttribute("data-selection");

/** The collapse button of a file group's head. */
export const problemGroupToggle = (page: Page, path: string): Locator =>
  problemsPanel(page).locator(".problems-group-toggle", { hasText: path });

/** The severity radio group of the panel's header (the Problems tab only). */
export const severityFilter = (page: Page): Locator =>
  problemsPanel(page).getByRole("radiogroup", { name: "Severity" });

/** The panel's filter field. */
export const problemsFilter = (page: Page): Locator =>
  problemsPanel(page).getByRole("searchbox", { name: "Filter problems" });
