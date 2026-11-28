import { expect, type Page, test } from "@playwright/test";
import { canvasReady, layoutSettled, node } from "./canvas.ts";
import { configCard, configReady } from "./config.ts";
import { watchForCspViolations } from "./csp.ts";
import { historyStatus, openStoredFixture, storedFiles } from "./history.ts";
import {
  addDirective,
  CONFIGURE_START,
  GREET_NODE,
  openPopupByDoubleClick,
  popup,
} from "./popup.ts";
import { engineDiagnostics } from "./problems.ts";
import { switcher } from "./projects.ts";
import { registryRegion } from "./registry-snapshots.ts";
import { createFromTemplate } from "./templates.ts";

const GREET_FILE = "modules/local/greet/main.nf";
const palette = (page: Page) =>
  page.getByRole("tabpanel", { name: "Components" });

test("F-318 step 1 UX-41 UX-44 AR-31: a container typed unquoted, an output *.html and a topic hello are written single-quoted, and the project has no errors", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openStoredFixture(page, "forms-modes", CONFIGURE_START);
  await expect(node(page, GREET_NODE)).toBeVisible();
  await openPopupByDoubleClick(page, GREET_NODE);
  const dialog = popup(page);

  await addDirective(page, "container", "container");
  await dialog
    .locator('[data-field="directives.0.args"]')
    .fill("quay.io/biocontainers/fastqc:0.12.1--hdfd78af_0");

  await dialog.getByRole("button", { name: "Add output", exact: true }).click();
  await dialog.locator('[data-field="outputs.1.name"]').fill("html");
  await dialog.locator('[data-field="outputs.1.type"]').fill("Path");
  await dialog.locator('[data-field="outputs.1.value"]').fill("*.html");

  await dialog.getByRole("button", { name: "Add topic", exact: true }).click();
  await dialog.locator('[data-field="topics.0.value"]').fill("greeting");
  await dialog.locator('[data-field="topics.0.topic"]').fill("hello");

  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(dialog).toHaveCount(0);
  await layoutSettled(page);

  const text = (await storedFiles(page))[GREET_FILE] ?? "";
  expect(text).toContain(
    "container 'quay.io/biocontainers/fastqc:0.12.1--hdfd78af_0'",
  );
  expect(text).toContain("html: Path = file('*.html')");
  expect(text).toContain("'greeting' >> 'hello'");
  // The only finding is nextflow lint's own advice about several outputs, which the edit made on purpose.
  expect(
    (await engineDiagnostics(page)).map((d) => `${d.severity} ${d.code}`),
  ).toEqual(["warning typed-process-outputs"]);
});

test("F-318 step 2 FI-02: a Hello world manifest card shows only the set options, and each can be removed in one undo step", async ({
  page,
}) => {
  await page.goto("./");
  await expect(switcher(page)).toBeEnabled();
  await createFromTemplate(page, "Hello world", "Forms config");
  await canvasReady(page);
  await page.getByRole("button", { name: "Open nextflow.config" }).click();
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
  const registry = registryRegion(page);
  await expect(registry).toContainText("Type to search modules and plugins");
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
  await palette(page).getByRole("button", { name: "Processes" }).waitFor();
  const headings = await palette(page)
    .getByRole("region", { name: /^Nextflow language · / })
    .getByRole("heading", { level: 3 })
    .allInnerTexts();
  expect(headings.map((h) => h.trim()).slice(0, 4)).toEqual([
    "Processes",
    "Workflows",
    "Params & outputs",
    "Channel factories",
  ]);
});
