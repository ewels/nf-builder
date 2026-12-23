// The editor pages (F-720, ADR 0132): a page whose file is missing creates it, and one undo takes it away again.
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { expectNoAxeViolations } from "./a11y.ts";
import { VISUAL_TAG } from "./browsers.ts";
import {
  canvasReady,
  canvasStill,
  layoutSettled,
  openProject,
} from "./canvas.ts";
import { monacoChunks } from "./code-view.ts";
import { watchForCspViolations } from "./csp.ts";
import { baselineCollector, freshPage, SCHEMES } from "./design.ts";
import { readProject } from "./engine.ts";
import { createInFiles, expandPath, showFiles, treeRow } from "./files.ts";
import { engineFiles, historyStatus } from "./history.ts";
import { openPathInUi } from "./markdown.ts";
import { goldenFile, MMD, markedSvg, openMetroFixture, SVG } from "./metro.ts";
import {
  editorSelection,
  engineDiagnostics,
  problemRow,
  problemsPanel,
  problemsReady,
  statusCount,
} from "./problems.ts";
import { appStarted, readFile } from "./projects.ts";
import { openPage, railItem } from "./rail.ts";
import { horizontalOverflow, readOnlyNote } from "./read-only.ts";
import { createFromTemplate } from "./templates.ts";

const TEMPLATE = join(
  REPO_ROOT,
  "packages/lang-2610/templates/samplesheet-multiqc",
);
const SCHEMA = "nextflow_schema.json";
const LONG_NAME = "reference_genome_assembly_name";

const title = (page: Page) => page.locator("#page-title");
const badge = (page: Page) => page.locator(".page-bar .badge");
const create = (page: Page) =>
  page.getByRole("button", { name: "Create schema" });
const schemaFile = async (page: Page): Promise<string | undefined> =>
  (await engineFiles(page, [SCHEMA]))[SCHEMA];

async function start(
  page: Page,
  files: { path: string; text: string }[],
): Promise<void> {
  await page.goto("./");
  await openProject(page, files);
  await canvasReady(page);
  await layoutSettled(page);
}

test("F-720 step 2 FI-10 AR-23: Create schema writes the script's params; one undo removes the file and the + returns", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const watch = await watchForCspViolations(page);
  await start(
    page,
    readProject(TEMPLATE).filter((f) => f.path !== SCHEMA),
  );
  await openPage(page, "Params, not created yet");
  await expect(title(page)).toHaveText("Parameters");
  await expect(title(page)).toBeFocused();
  await expect(badge(page)).toHaveText("Not created yet");
  await expect(page.locator(".params-card-head")).toHaveText(
    "Starts with the 1 parameter in main.nf",
  );
  await expect(page.locator(".params-card li")).toHaveText(
    "inputChannel<Sample>required",
  );
  await expect(page.getByRole("radiogroup", { name: "View mode" })).toHaveCount(
    0,
  );
  const before = await historyStatus(page);
  await create(page).click();
  await expect(page.getByRole("radio", { name: "Form" })).toBeChecked();
  await expect(badge(page)).toHaveText("Valid 2020-12");
  await expect(page.locator('[data-param="input"]')).toBeVisible();
  await expect(railItem(page, "Params")).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(JSON.parse((await schemaFile(page)) ?? "{}")).toMatchObject({
    $defs: { parameters: { required: ["input"] } },
  });
  expect((await historyStatus(page)).undoCount).toBe(before.undoCount + 1);

  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(create(page)).toBeVisible();
  await expect(badge(page)).toHaveText("Not created yet");
  await expect(railItem(page, "Params, not created yet")).toBeVisible();
  await expect(title(page)).toBeFocused();
  expect(await schemaFile(page)).toBeUndefined();
  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
});

test("F-720 step 2 FI-10: with no params the page says so and still creates the schema", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  // an empty entry workflow draws nothing to wait for
  await page.goto("./");
  await openProject(page, [{ path: "main.nf", text: "workflow {\n}\n" }]);
  await openPage(page, "Params, not created yet");
  await expect(page.locator(".params-card")).toHaveText(
    "main.nf declares no parameters yet. The schema starts empty.",
  );
  await create(page).click();
  await expect(page.locator(".schema-count")).toHaveText(
    "0 parameters in 0 groups. Drag rows to reorder them.",
  );
  expect(await schemaFile(page)).toBeDefined();
});

test("F-720 QA-10: in Split at 1024 px a parameter row is narrow and nothing in it is cut off", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.setViewportSize({ width: 1024, height: 700 });
  await start(page, readProject(TEMPLATE));
  await openPage(page, "Params");
  await page.getByRole("radio", { name: "Split" }).click();
  const form = page.locator('[data-schema-state="ready"]');
  await form.getByRole("button", { name: "Add parameter" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill(LONG_NAME);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const row = form.locator(`[data-param="${LONG_NAME}"]`);
  await expect(row).toBeVisible();
  // a new parameter's row is open
  await row.getByLabel("Default").fill("GRCh38-with-alternate-contigs");
  await row.getByLabel("Default").press("Enter");
  await row.getByRole("button", { name: `Details of ${LONG_NAME}` }).click();
  await expect(row.locator(".schema-row-default")).toHaveText(
    "GRCh38-with-alternate-contigs",
  );
  const clipped = await form.evaluate((el) =>
    [
      ...el.querySelectorAll<HTMLElement>(
        ".schema-row-head, .schema-row-head *",
      ),
    ]
      .filter((e) => !e.closest(".visually-hidden, .tooltip-anchor, button"))
      .filter((e) => {
        const box = e.getBoundingClientRect();
        const card = e.closest(".schema-group") as Element;
        return (
          (e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0) ||
          box.right > card.getBoundingClientRect().right + 1
        );
      })
      .map((e) => `${e.className}: ${e.textContent}`),
  );
  expect(clipped).toEqual([]);
});

const CONFIG_CASE = join(REPO_ROOT, "tools/oracle/cases/f601-unknown");

const configFiles = (page: Page) =>
  page.getByRole("navigation", { name: "Config files" });

test("F-720 FI-01 FI-05: several config files are listed root first; an include opens on the page; a missing root offers Create, one undo step", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const watch = await watchForCspViolations(page);
  await start(page, readProject(CONFIG_CASE));
  await openPage(page, "Config");
  await expect(title(page)).toHaveText("Configuration");
  await expect(configFiles(page).getByRole("button")).toHaveText([
    "nextflow.config",
    "conf/extra.config",
  ]);
  await page.getByRole("button", { name: "Open conf/extra.config" }).click();
  await expect(page.locator(".page-path")).toHaveText("conf/extra.config");
  await expect(page.locator('[data-config-state="ready"]')).toBeVisible();
  await expect(
    page.getByRole("complementary", { name: "Details" }),
  ).toHaveCount(1);
  await expectNoAxeViolations(page, "the Configuration page with a list");

  await start(
    page,
    readProject(CONFIG_CASE).filter((f) => f.path !== "nextflow.config"),
  );
  await openPage(page, "Config");
  await expect(badge(page)).toHaveText("Not created yet");
  const createRoot = page.getByRole("button", {
    name: "Create nextflow.config",
  });
  await expectNoAxeViolations(page, "the Configuration page without a root");
  const before = await historyStatus(page);
  await createRoot.click();
  await expect(page.getByRole("radio", { name: "Form" })).toBeChecked();
  await expect(title(page)).toBeFocused();
  expect(
    (await engineFiles(page, ["nextflow.config"]))["nextflow.config"],
  ).toBe("");
  expect((await historyStatus(page)).undoCount).toBe(before.undoCount + 1);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(createRoot).toBeVisible();
  expect(await engineFiles(page, ["nextflow.config"])).toEqual({});
  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
});

test("F-720 QA-10: in Split at 1024 px with a list of config files, the form's fields stay usable and nothing is cut off", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.setViewportSize({ width: 1024, height: 700 });
  await start(
    page,
    readProject(join(REPO_ROOT, "tools/oracle/cases/f601-forms-after")).concat({
      path: "conf/base.config",
      text: "process {\n    cpus = 2\n}\n",
    }),
  );
  await openPage(page, "Config");
  await page.getByRole("radio", { name: "Split" }).click();
  const form = page.locator('[data-config-state="ready"]');
  await expect(form.locator('[data-option="description"] input')).toBeVisible();
  const problems = await form.evaluate((el) => {
    const right = el.getBoundingClientRect().left + el.clientWidth;
    const narrow = [...el.querySelectorAll("input")]
      .filter((i) => i.type === "text" && i.getBoundingClientRect().width < 80)
      .map((i) => `narrow: ${i.value}`);
    const past = [...el.querySelectorAll("button, input, label")]
      .filter((e) => e.getBoundingClientRect().right > right + 1)
      .map((e) => `past the edge: ${e.textContent}`);
    return [...narrow, ...past];
  });
  expect(problems).toEqual([]);
});

const MAP_FILES = [
  { path: MMD, text: goldenFile("samplesheet-multiqc", "mmd") },
  {
    path: SVG,
    text: markedSvg(
      goldenFile("samplesheet-multiqc", "svg"),
      goldenFile("samplesheet-multiqc", "mmd"),
    ),
  },
];
const SHEET = "assets/schema_input.json";
const EXTRA = "conf/extra.config";
/** The samplesheet template with a second config file and a drawn metro map: every page has its file. */
const allPageFiles = () => [
  ...readProject(TEMPLATE),
  { path: EXTRA, text: "process {\n    cpus = 2\n}\n" },
  ...MAP_FILES,
];
const current = (page: Page) =>
  page
    .getByRole("navigation", { name: "Project", exact: true })
    .locator('[aria-current="page"]');
const tabNames = (page: Page) =>
  page.locator(".tab-strip [role=tab]").allTextContents();
const radio = (page: Page, name: string) =>
  page.getByRole("radio", { name, exact: true });
const metroImage = (page: Page) =>
  page.locator(".metro-pane img.metro-map-image");

test("F-720 step 1 UX-16 UX-20 ADR-0131: each page file opens on its page from the rail, from Files and from file search, never as a tab", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await start(page, allPageFiles());
  const tabs = await tabNames(page);
  const pages = [
    [SCHEMA, "Parameters", "Params"],
    [SHEET, "Samplesheets", "Samplesheet"],
    ["nextflow.config", "Configuration", "Config"],
    [EXTRA, "Configuration", null],
    [MMD, "Metro map", "Metro map"],
  ] as const;
  const onPage = async (path: string, heading: string, item: string) => {
    await expect(title(page)).toHaveText(heading);
    await expect(page.locator(".page-path")).toHaveText(path);
    await expect(current(page)).toHaveAccessibleName(item);
    await openPage(page, "Workflow");
    await expect(page.locator(".tab-strip")).toBeVisible();
    expect(await tabNames(page)).toEqual(tabs);
  };
  const search = page.getByRole("searchbox", { name: "Search files" });
  for (const [path, heading, item] of pages) {
    const name = item ?? "Config";
    if (item !== null) {
      await openPage(page, item);
      await onPage(path, heading, name);
    }
    await showFiles(page);
    await search.fill("");
    await expandPath(page, path);
    await treeRow(page, path).click();
    await onPage(path, heading, name);
    await showFiles(page);
    await search.fill(path);
    await treeRow(page, path).click();
    await onPage(path, heading, name);
  }
});

test("F-720 step 1 UX-03 FI-52: a metro map problem in the problems panel opens the Metro map page and no tab", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openMetroFixture(page, { outOfDate: true });
  const tabs = await tabNames(page);
  await expect(problemsReady(page)).toBeVisible();
  await statusCount(page, "problems").click();
  await problemRow(page, "metro-out-of-date").locator(".problem-go").click();
  await expect(title(page)).toHaveText("Metro map");
  await expect(current(page)).toHaveAccessibleName("Metro map");
  await expect(radio(page, "Split")).toBeChecked();
  await openPage(page, "Workflow");
  await expect(page.locator(".tab-strip")).toBeVisible();
  expect(await tabNames(page)).toEqual(tabs);
});

test("F-720 QA-11: undoing the creation of the config file shown leaves the focus on the page title", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await start(page, readProject(TEMPLATE));
  await showFiles(page);
  await createInFiles(page, "file", "conf/x.config");
  await expect(page.locator(".page-path")).toHaveText("conf/x.config");
  const form = page.locator('[data-config-state="ready"]');
  await form.getByRole("button", { name: "Add scope…" }).first().focus();
  await page.keyboard.press("Control+z");
  await expect(page.locator(".page-path")).toHaveText("nextflow.config");
  await expect(title(page)).toBeFocused();
});

test("F-720 step 2 ADR-0132: file names on a missing page are in the app's mono font", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await start(page, [
    { path: "main.nf", text: "params.reads = 'r.csv'\n\nworkflow {\n}\n" },
  ]);
  const family = (selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((el) => getComputedStyle(el).fontFamily);
  for (const item of [
    "Params, not created yet",
    "Config",
    "Metro map, not created yet",
  ]) {
    await openPage(page, item);
    await expect(page.locator(".page-missing code").first()).toBeVisible();
    const mono = await page.evaluate(() =>
      getComputedStyle(document.documentElement)
        .getPropertyValue("--font-mono")
        .trim(),
    );
    const plain = (v: string) => v.replaceAll('"', "").replaceAll("'", "");
    expect(plain(await family(".page-missing code")), item).toBe(plain(mono));
  }
});

const rangeOf = async (page: Page, code: string): Promise<string> => {
  const found = (await engineDiagnostics(page)).find((d) => d.code === code);
  if (found === undefined) throw new Error(`no ${code}`);
  const r = found.range as typeof found.range & {
    endLine: number;
    endColumn: number;
  };
  return `${r.line}:${r.column}-${r.endLine}:${r.endColumn}`;
};

test("F-720 step 1 UX-03: a problem in a config file and one in the schema open the page in Split at the range; Describe opens the parameter's description in Form", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await start(
    page,
    readProject(join(REPO_ROOT, "tools/oracle/cases/f601-unknown")),
  );
  await expect(problemsReady(page)).toBeVisible();
  await statusCount(page, "problems").click();
  await problemRow(page, "config-unknown-option")
    .first()
    .locator(".problem-go")
    .click();
  await expect(title(page)).toHaveText("Configuration");
  await expect(radio(page, "Split")).toBeChecked();
  await expect
    .poll(() => editorSelection(page))
    .toBe(await rangeOf(page, "config-unknown-option"));

  const invalid = readProject(TEMPLATE).map((f) => {
    if (f.path !== SCHEMA) return f;
    const schema = JSON.parse(f.text) as {
      $defs: {
        input_output_options: {
          properties: Record<string, Record<string, unknown>>;
        };
      };
    };
    const input = schema.$defs.input_output_options.properties["input"];
    if (input === undefined) throw new Error("no input param");
    input["minLength"] = "one";
    return { path: f.path, text: `${JSON.stringify(schema, null, 2)}\n` };
  });
  await start(page, invalid);
  await expect(problemsReady(page)).toBeVisible();
  await statusCount(page, "problems").click();
  await problemRow(page, "schema-invalid").locator(".problem-go").click();
  await expect(title(page)).toHaveText("Parameters");
  await expect(radio(page, "Split")).toBeChecked();
  await expect
    .poll(() => editorSelection(page))
    .toBe(await rangeOf(page, "schema-invalid"));

  // Describe leads to a form field only in a valid schema
  await start(
    page,
    readProject(TEMPLATE).map((f) =>
      f.path === SCHEMA
        ? {
            path: f.path,
            text: f.text.replace(/,\s*"description": "The sample[^"]*"/, ""),
          }
        : f,
    ),
  );
  await expect(problemsReady(page)).toBeVisible();
  await statusCount(page, "suggestions").click();
  await problemsPanel(page)
    .locator(".problem-row")
    .filter({ hasText: "undocumented-param" })
    // the describe action of a schema parameter is worded as any that isn't a popup
    .getByRole("button", { name: "Show in code" })
    .click();
  await expect(title(page)).toHaveText("Parameters");
  await expect(radio(page, "Form")).toBeChecked();
  await expect(
    page.locator('[data-param="input"]').getByLabel("Description"),
  ).toBeFocused();
});

test("F-720 step 1 UX-20: Workflow keeps its tabs, mode, selection and viewport after a page file opens", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await start(page, allPageFiles());
  await radio(page, "Split").click();
  await canvasReady(page);
  const first = page.locator(".react-flow__node").first();
  await first.click();
  await expect(first).toHaveClass(/selected/);
  await canvasStill(page);
  const viewport = () =>
    page.locator(".react-flow__viewport").getAttribute("style");
  const before = await viewport();
  const tabs = await tabNames(page);
  await showFiles(page);
  await treeRow(page, "nextflow.config").click();
  await expect(title(page)).toHaveText("Configuration");
  await openPage(page, "Workflow");
  await canvasReady(page);
  expect(await tabNames(page)).toEqual(tabs);
  await expect(radio(page, "Split")).toBeChecked();
  await expect(page.locator(".react-flow__node").first()).toHaveClass(
    /selected/,
  );
  await expect.poll(viewport).toBe(before);
});

test("F-720 UX-27 ADR-0127: G, S and C work on a page; each file keeps its mode; a new page file opens in the last chosen mode", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await start(page, allPageFiles());
  await openPage(page, "Config");
  await expect(radio(page, "Form")).toBeChecked();
  await page.keyboard.press("s");
  await expect(radio(page, "Split")).toBeChecked();
  await openPage(page, "Metro map");
  await expect(radio(page, "Split")).toBeChecked();
  await page.keyboard.press("c");
  await expect(radio(page, "Code")).toBeChecked();
  await expect(page.locator(".metro-pane")).toHaveCount(0);
  await openPage(page, "Config");
  await expect(radio(page, "Split")).toBeChecked();
  await openPage(page, "Params");
  await expect(radio(page, "Code")).toBeChecked();
  await openPage(page, "Metro map");
  await expect(radio(page, "Code")).toBeChecked();
  await page.keyboard.press("g");
  await expect(radio(page, "Map")).toBeChecked();
  await expect(metroImage(page)).toBeVisible();
});

test("F-720 step 3 FI-50 FI-53 FI-54: Add metro map uses the typed title, leaves README.md alone when unticked, and shows the drawn map", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  test.setTimeout(210_000);
  const watch = await watchForCspViolations(page);
  await page.goto("./");
  await appStarted(page);
  await createFromTemplate(page, "Hello world", "metro-add");
  await canvasReady(page);
  await layoutSettled(page);
  const readme = await readFile(page, "README.md");
  await openPage(page, "Metro map, not created yet");
  await expect(badge(page)).toHaveText("Not created yet");
  const name = page.getByLabel("Title");
  await expect(name).toHaveValue("metro-add");
  const option = page.getByRole("checkbox", { name: "Show it in the README" });
  await expect(option).toBeChecked();
  await name.fill("Greetings");
  await option.uncheck();
  const before = await historyStatus(page);
  await page.getByRole("button", { name: "Add metro map" }).click();
  await expect(radio(page, "Map")).toBeChecked();
  await expect(title(page)).toBeFocused();
  await expect(badge(page)).toHaveText("Follows the workflow");
  expect((await historyStatus(page)).undoCount).toBe(before.undoCount + 1);
  expect(await readFile(page, "README.md")).toBe(readme);
  expect(await readFile(page, MMD)).toContain("%%metro title: Greetings");
  expect(await readFile(page, "nextflow.config")).toContain(
    "name = 'Greetings'",
  );
  await expect(metroImage(page)).toBeVisible({ timeout: 150_000 });
  await expect
    .poll(() =>
      metroImage(page).evaluate((el: HTMLImageElement) => el.naturalWidth),
    )
    .toBeGreaterThan(0);
  await expect(railItem(page, "Metro map")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Add metro map" }),
  ).toBeVisible();
  expect(await readFile(page, MMD)).toBeNull();
  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
});

const DOCS = [
  ".github/workflows/docs.yml",
  "docs/output.md",
  "docs/usage.md",
] as const;
const OWN_USAGE = "# My own usage notes\r\n\r\nKept.\r\n";
const addDocs = (page: Page) =>
  page.getByRole("button", { name: /^Add \d+ files?$/ });

/** Once `docs.yml` is in the project the page is the preview, with the files under Publishing (F-726). */
const openPublishing = (page: Page) =>
  page
    .getByRole("navigation", { name: "Documentation" })
    .getByRole("button", { name: "Publishing", exact: true })
    .click();

test("F-720 step 4 FI-42 FI-43 AR-23: Docs site adds only the missing files in one undo step", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const watch = await watchForCspViolations(page);
  await start(page, [
    ...readProject(TEMPLATE).filter(
      (f) => !(DOCS as readonly string[]).includes(f.path),
    ),
    { path: "docs/usage.md", text: OWN_USAGE },
  ]);
  await openPage(page, "Docs site, not created yet");
  await expect(badge(page)).toHaveText("Not created yet");
  await expect(
    page.locator(".docs-files li").filter({ hasText: "docs/usage.md" }),
  ).toContainText("Kept as it is");
  const before = await historyStatus(page);
  await addDocs(page).click();
  await expect(badge(page)).toHaveText("Set up");
  await expect(title(page)).toBeFocused();
  await expect(railItem(page, "Docs site")).toBeVisible();
  await openPublishing(page);
  await expect(
    page.getByText(
      "In the repository's Settings → Pages, set Source to GitHub Actions.",
    ),
  ).toBeVisible();
  const files = await engineFiles(page, [...DOCS]);
  expect(Object.keys(files).sort()).toEqual([...DOCS].sort());
  expect(files["docs/usage.md"]).toBe(OWN_USAGE);
  expect((await historyStatus(page)).undoCount).toBe(before.undoCount + 1);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(addDocs(page)).toBeVisible();
  expect(Object.keys(await engineFiles(page, [...DOCS]))).toEqual([
    "docs/usage.md",
  ]);
  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
});

test("F-720 step 4: a docs file opens from the page in a tab on Workflow", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await start(page, readProject(TEMPLATE));
  await openPage(page, /^Docs site/);
  await addDocs(page).click();
  await openPublishing(page);
  await page.getByRole("button", { name: "docs/usage.md" }).click();
  await expect(current(page)).toHaveAccessibleName("Workflow");
  await expect(page.getByRole("tab", { name: "usage.md" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
});

test("F-720 step 5 FI-55 QA-10 at 1440, 1200 and 1024 px: the metro map fills the page, with no details column", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await start(page, allPageFiles());
  await openPage(page, "Metro map");
  await expect(metroImage(page)).toBeVisible();
  for (const width of [1440, 1200, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    const box = async (selector: string) => {
      const found = await page.locator(selector).boundingBox();
      if (found === null) throw new Error(`no box for ${selector}`);
      return found;
    };
    const main = await box("main.page");
    const pane = await box(".metro-pane");
    expect(pane.width, `${width} px`).toBe(main.width);
    await expect(
      page.getByRole("complementary", { name: "Details" }),
    ).toHaveCount(0);
    expect(await horizontalOverflow(page), `${width} px`).toBe(0);
  }
});

test("F-720 FI-13: with no samplesheet the page says that's fine; with one it opens in rows mode", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.goto("./");
  await openProject(page, [{ path: "main.nf", text: "workflow {\n}\n" }]);
  await openPage(page, "Samplesheet");
  await expect(badge(page)).toHaveText("None");
  // no param takes a file, so the form asks for one first (F-721)
  await expect(page.locator(".page-missing h3")).toHaveText(
    "Add a parameter first",
  );
  const reads = "params {\n    reads: Path\n}\n\nworkflow {\n}\n";
  await start(page, [{ path: "main.nf", text: reads }]);
  await openPage(page, "Samplesheet");
  await expect(page.locator(".page-missing h3")).toHaveText(
    "No samplesheets in this pipeline",
  );
  await expect(
    page.getByRole("button", { name: "Add samplesheet" }),
  ).toBeEnabled();
  await start(page, readProject(TEMPLATE));
  await openPage(page, "Samplesheet");
  await expect(page.locator(".page-path")).toHaveText(SHEET);
  await expect(page.locator(".schema-columns")).toBeVisible();
});

test("F-720 UX-04 at 1023 px: no page shows, opening nextflow.config says why, and widening shows it", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await start(page, readProject(TEMPLATE));
  await page.setViewportSize({ width: 1023, height: 800 });
  await expect(readOnlyNote(page)).toBeVisible();
  expect(await openPathInUi(page, "nextflow.config")).toBe("page");
  await expect(title(page)).toHaveCount(0);
  await expect(
    page.getByText("nextflow.config opens on screens 1024 px or wider."),
  ).toBeVisible();
  await page.setViewportSize({ width: 1024, height: 800 });
  await expect(title(page)).toHaveText("Configuration");
  await expect(page.locator(".page-path")).toHaveText("nextflow.config");
});

test("F-720 QA-01: the Params, Metro map and Docs site pages load no Monaco", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const requested: string[] = [];
  page.on("request", (r) => requested.push(new URL(r.url()).pathname));
  const chunks = monacoChunks().map((f) => `/${f}`);
  const loaded = () =>
    requested.filter((p) => chunks.some((c) => p.endsWith(c)));
  await start(page, allPageFiles());
  for (const item of ["Params", "Metro map", /^Docs site/] as const) {
    await openPage(page, item);
    await expect(page.locator(".page-body > *").first()).toBeVisible();
  }
  await expect(page.locator(".page-missing > h3")).toBeVisible();
  expect(loaded()).toEqual([]);
});

/** Each page's states, present and missing, with what shows that it is drawn. */
const STATES: readonly {
  readonly name: string;
  readonly files: () => { path: string; text: string }[];
  readonly item: string | RegExp;
  readonly ready: string;
  readonly shot: boolean;
}[] = [
  {
    name: "params",
    files: allPageFiles,
    item: /^Params/,
    ready: '[data-param="input"]',
    shot: true,
  },
  {
    name: "params-missing",
    files: () => readProject(TEMPLATE).filter((f) => f.path !== SCHEMA),
    item: /^Params/,
    ready: ".params-card li",
    shot: true,
  },
  {
    name: "samplesheets-none",
    files: () => [{ path: "main.nf", text: "workflow {\n}\n" }],
    item: /^Samplesheet/,
    ready: ".page-missing > h3",
    shot: true,
  },
  {
    name: "config",
    files: allPageFiles,
    item: /^Config/,
    // the form loads after the page is ready
    ready: ".config-card.is-card",
    shot: true,
  },
  {
    name: "config-missing",
    files: () =>
      readProject(TEMPLATE).filter((f) => f.path !== "nextflow.config"),
    item: /^Config/,
    ready: ".page-missing > h3",
    shot: false,
  },
  {
    name: "metro",
    files: allPageFiles,
    item: /^Metro map/,
    ready: ".metro-pane img.metro-map-image",
    shot: true,
  },
  {
    name: "metro-missing",
    files: () => readProject(TEMPLATE),
    item: /^Metro map/,
    ready: ".page-card input[type=text]",
    shot: true,
  },
  {
    name: "docs",
    files: () => [
      ...readProject(TEMPLATE),
      { path: ".github/workflows/docs.yml", text: "on: push\n" },
      { path: "docs/usage.md", text: "# Usage\n" },
      { path: "docs/output.md", text: "# Output\n" },
      {
        path: "README.md",
        text: "# Pipeline\n\nOne-time setup: in the repository's Settings → Pages, set Source to GitHub Actions.\n",
      },
    ],
    item: /^Docs site/,
    ready: '.rt-content[aria-label="README"]',
    shot: true,
  },
  {
    name: "docs-missing",
    files: () =>
      readProject(TEMPLATE).filter(
        (f) => !(DOCS as readonly string[]).includes(f.path),
      ),
    item: /^Docs site/,
    ready: ".docs-files li",
    shot: true,
  },
];

async function showState(
  page: Page,
  state: (typeof STATES)[number],
): Promise<void> {
  await page.goto("./");
  await openProject(page, state.files());
  await openPage(page, state.item);
  await expect(page.locator(state.ready).first()).toBeVisible();
}

for (const scheme of SCHEMES)
  test(`F-720 QA-10 QA-14 in ${scheme}: axe on every page, present and missing`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme: scheme });
    for (const state of STATES) {
      await showState(page, state);
      await expectNoAxeViolations(page, `the ${state.name} page, ${scheme}`);
    }
  });

test(
  "F-720 @visual: pages in light and dark",
  { tag: VISUAL_TAG },
  async ({ browser }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    test.setTimeout(180_000);
    const { baseline, assertNone } = baselineCollector();
    for (const scheme of SCHEMES) {
      const page = await freshPage(browser, testInfo, scheme, {
        width: 1440,
        height: 900,
      });
      for (const state of STATES.filter((s) => s.shot)) {
        await showState(page, state);
        await page.evaluate(() =>
          (document.activeElement as HTMLElement | null)?.blur(),
        );
        await page.mouse.move(0, 0);
        await expect(problemsReady(page)).toBeVisible();
        await baseline(page, testInfo, `f720-${state.name}-${scheme}.png`);
      }
      await page.context().close();
    }
    assertNone();
  },
);
