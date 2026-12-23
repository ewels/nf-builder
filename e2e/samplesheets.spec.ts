// The Samplesheets page with none, one or several samplesheet schemas (F-721, FI-13, ADR 0131). The project is oracle
// case f721-samplesheets: `reads` and `contrasts` each name a schema, and assets/schema_input.json is named by none.
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { expectNoAxeViolations } from "./a11y.ts";
import { VISUAL_TAG } from "./browsers.ts";
import { canvasReady, layoutSettled, openProject } from "./canvas.ts";
import { radio } from "./code-view.ts";
import { chooseOption } from "./controls.ts";
import { watchForCspViolations } from "./csp.ts";
import {
  baselineCollector,
  freshPage,
  grantPersistence,
  overflowingText,
  SCHEMES,
} from "./design.ts";
import { readProject } from "./engine.ts";
import { engineFiles, historyStatus } from "./history.ts";
import {
  engineDiagnostics,
  problemsPanel,
  problemsReady,
  statusCount,
} from "./problems.ts";
import { openPage, railItem } from "./rail.ts";
import { horizontalOverflow } from "./read-only.ts";

const FIXTURE = join(REPO_ROOT, "tools/oracle/cases/f721-samplesheets");
const PARAMS = "nextflow_schema.json";
const FUBAR = "assets/schema_fubar.json";
const CONTRASTS = "assets/schema_contrasts.json";
const UNLINKED = "assets/schema_input.json";

type Files = { path: string; text: string }[];
const project = (): Files => readProject(FIXTURE);
/** The fixture with no samplesheet schema and no parameter schema: its two params still read records. */
const without = (): Files =>
  project().filter(
    (f) => f.path !== PARAMS && !f.path.startsWith("assets/schema_"),
  );
/** `reads` names a file that isn't in the project. */
const missing = (): Files => project().filter((f) => f.path !== FUBAR);
const textOf = (files: Files, path: string): string =>
  files.find((f) => f.path === path)?.text as string;

const title = (page: Page) => page.locator("#page-title");
const badge = (page: Page) => page.locator(".page-bar .badge");
const pagePath = (page: Page) => page.locator(".page-path");
const list = (page: Page) =>
  page.getByRole("navigation", { name: "Samplesheet schemas" });
const row = (page: Page, param: string) =>
  list(page).locator(`[data-sheet-param="${param}"]`);
const sheet = (page: Page, path: string) =>
  page.getByRole("region", { name: `Schema form of ${path}` });
const columns = (page: Page, path: string) =>
  sheet(page, path).locator("tbody[data-param]");
const heading = (page: Page) => page.locator(".page-body .sheet-form h3");
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const addButton = (page: Page) =>
  page
    .locator(".page-actions")
    .getByRole("button", { name: "Add samplesheet" });
const formAdd = (page: Page) =>
  page.locator(".sheet-form").getByRole("button", { name: "Add samplesheet" });
const paramSelect = (page: Page) =>
  page.getByRole("combobox", { name: "Checks the file given to" });
const fileField = (page: Page) =>
  page.getByRole("textbox", { name: "File", exact: true });
const linkIn = (page: Page) =>
  page.getByRole("dialog").getByRole("button", { name: "Link", exact: true });

/** The engine's text of the fixture's JSON files, of those that exist. */
const jsonFiles = (page: Page) =>
  engineFiles(page, [PARAMS, FUBAR, CONTRASTS, UNLINKED]);

async function start(page: Page, files: Files): Promise<void> {
  await page.goto("./");
  await openProject(page, files);
  await canvasReady(page);
  await layoutSettled(page);
  await openPage(page, "Samplesheet");
}

/** The page with a samplesheet schema's table drawn. */
async function startOnSheet(page: Page, files = project()): Promise<void> {
  await start(page, files);
  await expect(columns(page, FUBAR).first()).toBeVisible();
  await expect(paramSelect(page)).toBeVisible();
}

/** Types a new column's name under the table. */
async function addColumn(page: Page, path: string): Promise<void> {
  await sheet(page, path).getByRole("button", { name: "Add column" }).click();
  await page.keyboard.type("added");
  await page.keyboard.press("Enter");
}

const onlyChromium = (testInfo: { project: { name: string } }) =>
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");

test("F-721 step 1 FI-13 ADR-0131: a param that links assets/schema_fubar.json opens it from the rail", async ({
  page,
}, testInfo) => {
  onlyChromium(testInfo);
  const watch = await watchForCspViolations(page);
  await startOnSheet(page);
  await expect(title(page)).toHaveText("Samplesheets");
  await expect(pagePath(page)).toHaveText(FUBAR);
  await expect(badge(page)).toHaveText("Valid 2020-12");
  await expect(row(page, "reads")).toHaveAttribute("aria-current", "true");
  await expect(row(page, "reads")).toContainText("4 columns");
  await expect(columns(page, FUBAR)).toHaveCount(4);
  await expect(paramSelect(page)).toHaveText("--reads");
  await expect(page.locator(".sheet-status")).toHaveText(
    "Matches record Sample",
  );
  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
});

test("F-721 step 2 FI-13: two linked schemas and one unlinked are in the right groups, and each can be edited", async ({
  page,
}, testInfo) => {
  onlyChromium(testInfo);
  await startOnSheet(page);
  const groups = list(page).locator("section");
  await expect(groups.locator("h3")).toHaveText([
    "Linked to a parameter",
    "Not linked",
  ]);
  await expect(groups.nth(0).locator(".sheet-param")).toHaveText([
    "--reads",
    "--contrasts",
  ]);
  await expect(groups.nth(1).locator(".sheet-file")).toHaveText([UNLINKED]);

  const picks = [
    [FUBAR, () => row(page, "reads").click()],
    [CONTRASTS, () => row(page, "contrasts").click()],
    [UNLINKED, () => list(page).locator(".sheet-file").click()],
  ] as const;
  for (const [path, pick] of picks) {
    await pick();
    await expect(pagePath(page)).toHaveText(path);
    await expect(columns(page, path).first()).toBeVisible();
    const before = await jsonFiles(page);
    await addColumn(page, path);
    await expect
      .poll(async () => (await jsonFiles(page))[path])
      .not.toBe(before[path]);
    const after = await jsonFiles(page);
    expect({ ...after, [path]: before[path] }).toEqual(before);
  }
});

test("F-721 step 3 FI-13: with none the page says that's fine, the rail has no + and no problem is reported", async ({
  page,
}, testInfo) => {
  onlyChromium(testInfo);
  await start(page, without());
  await expect(badge(page)).toHaveText("None");
  await expect(heading(page)).toHaveText("No samplesheets in this pipeline");
  await expect(page.locator(".page-body")).toContainText(
    "That's fine if it doesn't read one.",
  );
  await expect(railItem(page, "Samplesheet")).toHaveAccessibleName(
    "Samplesheet",
  );
  await expect(
    railItem(page, "Samplesheet").locator(".rail-missing"),
  ).toHaveCount(0);
  await expect(problemsReady(page)).toBeVisible();
  expect(
    (await engineDiagnostics(page)).filter((d) =>
      d.code.startsWith("samplesheet"),
    ),
  ).toEqual([]);

  // an empty workflow draws no canvas to wait for
  await page.goto("./");
  await openProject(page, [{ path: "main.nf", text: "workflow {\n}\n" }]);
  await openPage(page, "Samplesheet");
  await expect(heading(page)).toHaveText("Add a parameter first");
  await button(page, "Go to Workflow").click();
  await expect(page.locator(".tab-strip")).toBeVisible();
});

test("F-721 step 4 FI-13 AR-23: Add samplesheet from a record creates the file, the link and nextflow_schema.json; one undo reverts all of it", async ({
  page,
}, testInfo) => {
  onlyChromium(testInfo);
  const made = "assets/schema_reads.json";
  await start(page, without());
  await expect(fileField(page)).toHaveValue(made);
  await expect(
    page.getByRole("radio", { name: "From record Sample (4 columns)" }),
  ).toBeChecked();
  const before = await historyStatus(page);
  await formAdd(page).click();
  await expect(title(page)).toBeFocused();
  await expect(pagePath(page)).toHaveText(made);
  await expect(columns(page, made)).toHaveCount(4);
  await expect(page.locator(".sheet-status")).toHaveText(
    "Matches record Sample",
  );
  const after = await engineFiles(page, [PARAMS, made]);
  expect(Object.keys(after)).toEqual([made, PARAMS]);
  expect(
    Object.keys(JSON.parse(after[made] as string).items.properties),
  ).toEqual(["id", "fastq_1", "fastq_2", "strandedness"]);
  expect(after[PARAMS]).toContain(`"schema": "${made}"`);
  expect((await historyStatus(page)).undoCount).toBe(before.undoCount + 1);

  await button(page, "Undo").click();
  await expect(heading(page)).toHaveText("No samplesheets in this pipeline");
  expect(await engineFiles(page, [PARAMS, made])).toEqual({});
  await button(page, "Redo").click();
  await expect(columns(page, made)).toHaveCount(4);
  expect(await engineFiles(page, [PARAMS, made])).toEqual(after);
});

test("F-721 step 4 FI-13: Add samplesheet with some already there; a taken file name is refused and the form keeps its values", async ({
  page,
}, testInfo) => {
  onlyChromium(testInfo);
  await startOnSheet(page);
  await button(page, `Unlink ${FUBAR} from --reads`).click();
  await expect(paramSelect(page)).toHaveText("Choose a parameter");
  await addButton(page).click();
  await expect(heading(page)).toHaveText("Add a samplesheet");
  await expect(heading(page)).toBeFocused();
  const before = await jsonFiles(page);
  await fileField(page).fill(FUBAR);
  await formAdd(page).click();
  await expect(page.locator(".sheet-form [role=alert]")).toContainText(FUBAR);
  await expect(fileField(page)).toHaveValue(FUBAR);
  await expect(fileField(page)).toHaveAttribute("aria-invalid", "true");
  expect(await jsonFiles(page)).toEqual(before);
  await fileField(page).fill("sheets/reads.json");
  await page.getByRole("radio", { name: "Start blank" }).check();
  await formAdd(page).click();
  await expect(pagePath(page)).toHaveText("sheets/reads.json");
  await expect(row(page, "reads")).toHaveAttribute("aria-current", "true");
});

test("F-721 step 5 FI-13: Link… moves an unlinked file to the linked group and changes only the schema key", async ({
  page,
}, testInfo) => {
  onlyChromium(testInfo);
  await startOnSheet(page);
  await button(page, `Unlink ${FUBAR} from --reads`).click();
  await expect(row(page, "reads")).toHaveCount(0);
  const before = await jsonFiles(page);
  await button(page, `Link… ${UNLINKED}`).click();
  const dialog = page.getByRole("dialog", { name: "Link samplesheet" });
  await expect(dialog.locator(".sheet-dialog-file")).toHaveText(UNLINKED);
  await linkIn(page).click();
  await expect(dialog).toHaveCount(0);
  await expect(row(page, "reads")).toHaveAttribute("aria-current", "true");
  await expect(row(page, "reads")).toBeFocused();
  await expect(row(page, "reads")).toContainText(UNLINKED);
  const after = await jsonFiles(page);
  expect({ ...after, [PARAMS]: "" }).toEqual({ ...before, [PARAMS]: "" });
  const schema = JSON.parse(after[PARAMS] as string);
  const properties = schema.$defs.input_output_options.properties;
  expect(properties.reads.schema).toBe(UNLINKED);
  delete properties.reads.schema;
  expect(schema).toEqual(JSON.parse(before[PARAMS] as string));
});

test("F-721 FI-13: choosing another parameter moves the link in one undo step; Unlink keeps the file", async ({
  page,
}, testInfo) => {
  onlyChromium(testInfo);
  await startOnSheet(page);
  await row(page, "contrasts").click();
  await expect(paramSelect(page)).toHaveText("--contrasts");
  await button(page, `Unlink ${CONTRASTS} from --contrasts`).click();
  await expect(paramSelect(page)).toBeFocused();
  await expect(pagePath(page)).toHaveText(CONTRASTS);
  expect(Object.keys(await jsonFiles(page))).toContain(CONTRASTS);
  await row(page, "reads").click();
  await expect(paramSelect(page)).toHaveText("--reads");
  const before = await historyStatus(page);
  const text = (await jsonFiles(page))[PARAMS];
  await chooseOption(paramSelect(page), { value: "contrasts" });
  await expect(row(page, "contrasts")).toHaveAttribute("aria-current", "true");
  await expect(row(page, "reads")).toHaveCount(0);
  await expect(paramSelect(page)).toBeFocused();
  expect((await historyStatus(page)).undoCount).toBe(before.undoCount + 1);
  await button(page, "Undo").click();
  await expect(row(page, "reads")).toBeVisible();
  expect((await jsonFiles(page))[PARAMS]).toBe(text);
});

test("F-721 FI-13: a missing file says so and Create file makes it; Use a file in the project links one", async ({
  page,
}, testInfo) => {
  onlyChromium(testInfo);
  await start(page, missing());
  await expect(badge(page)).toHaveText("File missing");
  await expect(heading(page)).toHaveText("Samplesheet schema not found");
  await expect(row(page, "reads")).toContainText("File missing");
  await button(page, "Create file").click();
  await expect(title(page)).toBeFocused();
  await expect(columns(page, FUBAR)).toHaveCount(4);
  await expect(badge(page)).toHaveText("Valid 2020-12");

  // a schema no param names, and no parameter schema: Add samplesheet offers the file
  const mine = "sheets/mine.json";
  await start(page, [
    ...without(),
    { path: mine, text: textOf(project(), UNLINKED) },
  ]);
  await expect(list(page).locator(".sheet-file")).toHaveText([mine]);
  await addButton(page).click();
  await button(page, "Use a file in the project…").click();
  const dialog = page.getByRole("dialog", {
    name: "Use a file in the project",
  });
  await expect(dialog.getByRole("combobox", { name: "File" })).toHaveText(mine);
  await linkIn(page).click();
  await expect(row(page, "reads")).toContainText(mine);
  await expect(row(page, "reads")).toBeFocused();
});

test("F-721 FI-13: with a nextflow_schema.json that can't be read, the files are listed as not linked and stay editable", async ({
  page,
}, testInfo) => {
  onlyChromium(testInfo);
  await start(
    page,
    project().map((f) => (f.path === PARAMS ? { ...f, text: "{" } : f)),
  );
  await expect(list(page).locator(".sheet-file")).toHaveText([
    CONTRASTS,
    FUBAR,
    UNLINKED,
  ]);
  await list(page).locator(".sheet-file").nth(1).click();
  await expect(columns(page, FUBAR)).toHaveCount(4);
  await expect(paramSelect(page)).toBeDisabled();
  await addColumn(page, FUBAR);
  await expect(columns(page, FUBAR)).toHaveCount(5);
});

test("F-721 FI-13 ADR-0131: choosing a problem in the file already chosen closes Add samplesheet", async ({
  page,
}, testInfo) => {
  onlyChromium(testInfo);
  await startOnSheet(
    page,
    project().map((f) =>
      f.path === FUBAR
        ? {
            ...f,
            text: f.text.replace(
              "https://json-schema.org/draft/2020-12/schema",
              "http://json-schema.org/draft-07/schema",
            ),
          }
        : f,
    ),
  );
  await addButton(page).click();
  await expect(heading(page)).toHaveText("Add a samplesheet");
  await expect(problemsReady(page)).toBeVisible();
  await statusCount(page, "problems").click();
  await problemsPanel(page).locator(".problem-go").first().click();
  await expect(pagePath(page)).toHaveText(FUBAR);
  await expect(columns(page, FUBAR).first()).toBeVisible();
});

test("F-721 QA-11: a refused Add samplesheet by keyboard says why and puts the focus on File", async ({
  page,
}, testInfo) => {
  onlyChromium(testInfo);
  await startOnSheet(page);
  await button(page, `Unlink ${FUBAR} from --reads`).click();
  await addButton(page).click();
  await fileField(page).fill(FUBAR);
  await formAdd(page).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".sheet-form [role=alert]")).toContainText(FUBAR);
  await expect(fileField(page)).toBeFocused();
});

test("F-721 QA-11: a refused Link by keyboard says why in the dialog and keeps the focus on Link", async ({
  page,
}, testInfo) => {
  onlyChromium(testInfo);
  await start(
    page,
    project().map((f) =>
      f.path === PARAMS
        ? { ...f, text: f.text.replace(`"schema": "${CONTRASTS}",`, "") }
        : f,
    ),
  );
  await button(page, `Link… ${CONTRASTS}`).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  // the file goes while the dialog is open
  await page.evaluate(async (path) => {
    const engine = (
      window as unknown as {
        nfBuilderWorkspace: {
          apply(command: unknown): Promise<unknown>;
        };
      }
    ).nfBuilderWorkspace;
    await engine.apply({ kind: "deleteFile", path });
  }, CONTRASTS);
  await linkIn(page).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    CONTRASTS,
  );
  await expect(linkIn(page)).toBeFocused();
});

test("F-721 QA-11 AR-23: redo of a create or a link shows that file and keeps the focus on the page", async ({
  page,
}, testInfo) => {
  onlyChromium(testInfo);
  const made = "assets/schema_contrasts_2.json";
  await startOnSheet(page);
  await row(page, "contrasts").click();
  await button(page, `Unlink ${CONTRASTS} from --contrasts`).click();
  await expect(paramSelect(page)).toHaveText("Choose a parameter");
  await row(page, "reads").click();
  await addButton(page).click();
  await formAdd(page).click();
  await expect(pagePath(page)).toHaveText(made);
  await button(page, "Undo").click();
  await expect(row(page, "contrasts")).toHaveCount(0);
  await expect(pagePath(page)).not.toHaveText(made);
  await button(page, "Redo").click();
  await expect(pagePath(page)).toHaveText(made);
  await expect(row(page, "contrasts")).toHaveAttribute("aria-current", "true");
  await expect(title(page)).toBeFocused();

  await button(page, "Undo").click();
  await button(page, `Link… ${UNLINKED}`).click();
  await linkIn(page).click();
  await expect(row(page, "contrasts")).toContainText(UNLINKED);
  await button(page, "Undo").click();
  await row(page, "reads").click();
  await expect(pagePath(page)).toHaveText(FUBAR);
  await button(page, "Redo").click();
  await expect(pagePath(page)).toHaveText(UNLINKED);
  await expect(row(page, "contrasts")).toHaveAttribute("aria-current", "true");
  expect(
    await page.evaluate(() => document.activeElement === document.body),
  ).toBe(false);
});

test("F-721 AR-23: redo leaves Add samplesheet open with the file name typed in it", async ({
  page,
}, testInfo) => {
  onlyChromium(testInfo);
  await startOnSheet(page);
  await button(page, `Unlink ${FUBAR} from --reads`).click();
  await addButton(page).click();
  await formAdd(page).click();
  await expect(pagePath(page)).toHaveText("assets/schema_reads.json");
  await button(page, "Undo").click();
  await expect(row(page, "reads")).toHaveCount(0);
  await addButton(page).click();
  await fileField(page).fill("sheets/draft.json");
  await button(page, "Redo").click();
  await expect(row(page, "reads")).toBeVisible();
  await expect(heading(page)).toHaveText("Add a samplesheet");
  await expect(fileField(page)).toHaveValue("sheets/draft.json");
});

/** `reads` names a file that doesn't end in .json, so moving its link is refused. */
const notJson = (): Files =>
  project().map((f) =>
    f.path === PARAMS
      ? {
          ...f,
          text: f.text
            .replace(FUBAR, "assets/schema_fubar.txt")
            .replace(`"schema": "${CONTRASTS}",`, ""),
        }
      : f.path === FUBAR
        ? { ...f, path: "assets/schema_fubar.txt" }
        : f,
  );

test("F-721 QA-11: a refused link is said under the line above the table", async ({
  page,
}, testInfo) => {
  onlyChromium(testInfo);
  await start(page, notJson());
  await chooseOption(paramSelect(page), { value: "contrasts" });
  await expect(page.locator(".sheet-head [role=alert]")).toContainText(
    "ends in .json",
  );
  await expect(paramSelect(page)).toHaveText("--reads");
  await expect(paramSelect(page)).toBeFocused();
});

test("F-721 step 6 FI-12: a created schema shows Valid 2020-12 and no problems", async ({
  page,
}, testInfo) => {
  onlyChromium(testInfo);
  await start(page, without());
  await formAdd(page).click();
  await expect(badge(page)).toHaveText("Valid 2020-12");
  await expect(problemsReady(page)).toBeVisible();
  await expect
    .poll(async () =>
      (await engineDiagnostics(page)).filter(
        (d) =>
          d.severity !== "suggestion" &&
          (d.path === PARAMS || d.path === "assets/schema_reads.json"),
      ),
    )
    .toEqual([]);
});

test("F-721 QA-10 QA-11: add, link and unlink by keyboard, with the focus of plan 2.8", async ({
  page,
}, testInfo) => {
  onlyChromium(testInfo);
  await startOnSheet(page);
  // Add samplesheet and back: Escape gives the focus back to the button
  await addButton(page).focus();
  await page.keyboard.press("Enter");
  await expect(heading(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(addButton(page)).toBeFocused();
  // Unlink leaves the focus on the Select
  await button(page, `Unlink ${FUBAR} from --reads`).focus();
  await page.keyboard.press("Enter");
  await expect(paramSelect(page)).toBeFocused();
  await expect(paramSelect(page)).toHaveText("Choose a parameter");
  // choosing a parameter stays on it: the list opens on the first enabled option
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(row(page, "reads")).toHaveAttribute("aria-current", "true");
  await expect(paramSelect(page)).toBeFocused();
  // the dialog: cancelled, the focus goes back to what opened it
  await button(page, `Unlink ${FUBAR} from --reads`).focus();
  await page.keyboard.press("Enter");
  await expect(row(page, "reads")).toHaveCount(0);
  const link = button(page, `Link… ${UNLINKED}`);
  await link.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  // closed and gone, not only hidden
  await expect(page.locator("dialog.dialog")).toHaveCount(0);
  await expect(link).toBeFocused();
  await page.keyboard.press("Enter");
  await linkIn(page).focus();
  await page.keyboard.press("Enter");
  await expect(row(page, "reads")).toBeFocused();
});

test("F-721 QA-10 at 1440, 1200 and 1024 px: nothing overflows the page, in Form and Split", async ({
  page,
}, testInfo) => {
  onlyChromium(testInfo);
  test.setTimeout(90_000);
  await startOnSheet(page);
  const check = async () => {
    for (const width of [1440, 1200, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(list(page)).toBeVisible();
      await expect.poll(() => horizontalOverflow(page)).toBe(0);
      expect(await overflowingText(page.locator(".page"))).toEqual([]);
    }
  };
  await check();
  await radio(page, "Split").click();
  await expect(page.locator(".monaco-editor")).toBeVisible();
  await check();
  await radio(page, "Form").click();
});

/** The states of the page, each with what opens it. */
const STATES = [
  { name: "list", open: (page: Page) => startOnSheet(page) },
  {
    name: "none",
    open: async (page: Page) => {
      await start(page, without());
      await expect(fileField(page)).toBeVisible();
    },
  },
  {
    name: "adding",
    open: async (page: Page) => {
      await startOnSheet(page);
      await addButton(page).click();
      await expect(fileField(page)).toBeVisible();
    },
  },
  {
    name: "missing",
    open: async (page: Page) => {
      await start(page, missing());
      await expect(button(page, "Create file")).toBeVisible();
    },
  },
  {
    name: "dialog",
    open: async (page: Page) => {
      await startOnSheet(page);
      await button(page, `Link… ${UNLINKED}`).click();
      await expect(page.getByRole("dialog")).toBeVisible();
    },
  },
];

for (const scheme of SCHEMES)
  test(`F-721 QA-10 QA-14 in ${scheme}: axe on list, none, adding, missing and the dialog`, async ({
    page,
  }, testInfo) => {
    onlyChromium(testInfo);
    test.setTimeout(90_000);
    await page.emulateMedia({ colorScheme: scheme });
    for (const state of STATES) {
      await state.open(page);
      await expectNoAxeViolations(
        page,
        `samplesheets ${state.name}, ${scheme}`,
      );
    }
  });

test(
  "F-721 @visual: list and none in light and dark",
  { tag: VISUAL_TAG },
  async ({ browser }, testInfo) => {
    onlyChromium(testInfo);
    test.setTimeout(90_000);
    const { baseline, assertNone } = baselineCollector();
    for (const scheme of SCHEMES)
      for (const state of STATES.slice(0, 2)) {
        const page = await freshPage(browser, testInfo, scheme, {
          width: 1440,
          height: 900,
        });
        await grantPersistence(page);
        await state.open(page);
        await page.evaluate(() =>
          (document.activeElement as HTMLElement | null)?.blur(),
        );
        await page.mouse.move(0, 0);
        await expect(problemsReady(page)).toBeVisible();
        await baseline(page, testInfo, `f721-${state.name}-${scheme}.png`);
        await page.context().close();
      }
    assertNone();
  },
);
