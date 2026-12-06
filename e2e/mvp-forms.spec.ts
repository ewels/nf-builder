import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { canvasReady, layoutSettled, node } from "./canvas.ts";
import { configCard, configReady } from "./config.ts";
import { watchForCspViolations } from "./csp.ts";
import { readProject } from "./engine.ts";
import { filesPanel, showFiles } from "./files.ts";
import { historyStatus, openStoredFixture, storedFiles } from "./history.ts";
import {
  addDirective,
  CONFIGURE_START,
  GREET_NODE,
  openPopupByDoubleClick,
  popup,
} from "./popup.ts";
import { engineDiagnostics } from "./problems.ts";
import { appStarted, createProjectInUi } from "./projects.ts";
import { registryRegion } from "./registry-snapshots.ts";
import { createFromTemplate } from "./templates.ts";

/** The oracle case this edit must produce (it lints clean and stub-runs in CI). */
const ORACLE_CASE = join(REPO_ROOT, "tools/oracle/cases/f318-value-modes");
const palette = (page: Page) =>
  page.getByRole("tabpanel", { name: "Components" });

test("F-318 step 1 UX-41 UX-44 AR-31: the Configure edit of oracle case f318-value-modes, with a container typed unquoted, writes that tree byte for byte and the project has no problems", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openStoredFixture(page, "forms-modes", CONFIGURE_START);
  await expect(node(page, GREET_NODE)).toBeVisible();
  await openPopupByDoubleClick(page, GREET_NODE);
  const dialog = popup(page);

  // Text mode: the user types no quotes, the apostrophe is escaped by the engine.
  const directives: [string, string][] = [
    ["container", "quay.io/biocontainers/fastqc:0.12.1--hdfd78af_0"],
    ["label", "small"],
    ["tag", "it's greeting"],
  ];
  for (const [i, [name, value]] of directives.entries()) {
    await addDirective(page, name, name);
    await dialog.locator(`[data-field="directives.${i}.args"]`).fill(value);
  }
  // The process keeps its one output: it becomes a file pattern (File mode).
  await dialog.locator('[data-field="outputs.0.name"]').fill("html");
  await dialog.locator('[data-field="outputs.0.value"]').fill("*.html");
  await dialog.getByRole("button", { name: "Add topic", exact: true }).click();
  await dialog.locator('[data-field="topics.0.value"]').fill("greeting");
  await dialog.locator('[data-field="topics.0.topic"]').fill("words");
  await dialog
    .locator('[data-field="script"]')
    .fill('"""\necho \'Hello ${name}\' > greeting.html\n"""');
  await dialog
    .locator('[data-field="stub"]')
    .fill('"""\ntouch greeting.html\n"""');

  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(dialog).toHaveCount(0);
  await layoutSettled(page);

  const stored = await storedFiles(page);
  for (const file of readProject(ORACLE_CASE))
    expect(stored[file.path], file.path).toBe(file.text);
  // "no problems" is the status bar's count (UX-03): errors and warnings, not suggestions such as the entry workflow's missing doc comment (F-312)
  expect(
    (await engineDiagnostics(page)).filter((d) => d.severity !== "suggestion"),
  ).toEqual([]);
});

test("F-318 step 2 FI-02: a Hello world manifest card shows only the set options, and each can be removed in one undo step", async ({
  page,
}) => {
  await page.goto("./");
  await appStarted(page);
  await createFromTemplate(page, "Hello world", "Forms config");
  await canvasReady(page);
  // The Files view's Configuration button opens the config tab.
  await showFiles(page);
  await filesPanel(page).getByRole("button", { name: "Configuration" }).click();
  await configReady(page);

  const card = configCard(page, "manifest");
  const rows = card.locator(
    ":scope > .config-card-body > .config-rows [data-option]",
  );
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toHaveAttribute("data-option", "description");
  await expect(rows.nth(1)).toHaveAttribute("data-option", "nextflowVersion");
  await expect(card.getByRole("button", { name: "Add option…" })).toBeVisible();

  for (const option of ["description", "nextflowVersion"]) {
    const before = (await historyStatus(page)).undoCount;
    await card
      .getByRole("button", { name: `Remove manifest.${option}` })
      .click();
    await expect(card.locator(`[data-option="${option}"]`)).toHaveCount(0);
    await expect
      .poll(async () => (await historyStatus(page)).undoCount)
      .toBe(before + 1);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(card.locator(`[data-option="${option}"]`)).toHaveCount(1);
    expect((await historyStatus(page)).undoCount).toBe(before);
  }
});

test("F-318 step 3 UX-14 IO-30: an empty search shows the prompt and the registry link, and fastqc shows results", async ({
  page,
}) => {
  const watch = await watchForCspViolations(page);
  await page.goto("./");
  await createProjectInUi(page, "Palette");
  const registry = registryRegion(page);
  await expect(registry).toContainText(
    "Type to search 3 modules and 2 plugins",
  );
  await expect(
    registry.getByRole("link", { name: "Browse registry.nextflow.io" }),
  ).toHaveAttribute("href", "https://registry.nextflow.io");
  await expect(registry.locator("[data-name]")).toHaveCount(0);
  await palette(page)
    .getByRole("searchbox", { name: "Search components" })
    .fill("fastqc");
  await expect(registry.locator('[data-name="nf-core/fastqc"]')).toBeVisible();
  expect(await watch.violations()).toEqual([]);
});

test("F-318 step 4 UX-12: the palette lists Params & outputs directly after Workflows", async ({
  page,
}) => {
  await page.goto("./");
  await createProjectInUi(page, "Palette");
  await palette(page).getByRole("button", { name: "Processes" }).waitFor();
  const headings = await palette(page)
    .getByRole("region", { name: /^Nextflow language \d/ })
    .getByRole("heading", { level: 3 })
    .allInnerTexts();
  expect(headings.map((h) => h.trim()).slice(0, 4)).toEqual([
    "Processes",
    "Workflows",
    "Params & outputs",
    "Channel factories",
  ]);
});
