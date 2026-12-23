// F-715 end-to-end checks of the schema builder on the Schema artboard (ADR 0103, ADR 0109, FI-10 to FI-13). Values come
// from tokens.
import { join } from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { expectNoAxeViolations } from "./a11y.ts";
import { VISUAL_TAG } from "./browsers.ts";
import {
  canvasReady,
  expectBaseline,
  layoutSettled,
  openProject,
} from "./canvas.ts";
import {
  configCard,
  F601_FORMS_AFTER,
  openConfigPage,
  projectFile,
} from "./config.ts";
import { chooseOption } from "./controls.ts";
import {
  freshPage,
  openSchemaForm,
  overflowingText,
  SCHEMES,
  style,
} from "./design.ts";
import { readProject } from "./engine.ts";
import { expandPath, showFiles, treeRow } from "./files.ts";
import { historyStatus } from "./history.ts";
import { openPage, railItem } from "./rail.ts";
import { tokenColour } from "./tokens.ts";

const TEMPLATE = join(
  REPO_ROOT,
  "packages/lang-2610/templates/samplesheet-multiqc",
);
const SCHEMA = "nextflow_schema.json";
const SHEET = "assets/schema_input.json";

/** Opens a schema file of the Samplesheet to MultiQC template in its form, past the lazy chunk's fallback. */
async function openTemplateSchema(page: Page, path: string): Promise<Locator> {
  await page.goto("./");
  await openProject(page, readProject(TEMPLATE));
  await canvasReady(page);
  await layoutSettled(page);
  await showFiles(page);
  if (path !== SCHEMA) await expandPath(page, path);
  await treeRow(page, path).click();
  const form = page.locator('[data-schema-state="ready"]');
  await expect(form).toBeVisible();
  await expect(form.getByText("Loading the form…")).toHaveCount(0);
  await expect(form.locator("[data-param]").first()).toBeVisible();
  return form;
}

const heading = (page: Page): Locator => page.locator("#page-title");

const box = async (locator: Locator) => {
  const b = await locator.boundingBox();
  if (b === null) throw new Error("element has no box");
  return b;
};

for (const scheme of SCHEMES) {
  test(`F-715 step 1 FI-10 FI-12 ADR-0103 in ${scheme}: the toolbar, group heads and parameter rows follow the Schema artboard`, async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    let page = await freshPage(browser, testInfo, scheme);
    const schema = await openSchemaForm(page, `design-schema-1-${scheme}`);

    // the page bar: the path in mono and the status badge in the success tint
    const bar = page.locator(".page-bar");
    await expect(bar.locator(".page-path")).toHaveText(SCHEMA);
    await expect(bar.locator(".page-path")).toHaveClass(/mono/);
    const badge = bar.locator(".badge", { hasText: "Valid 2020-12" });
    await expect(badge).toHaveClass(/badge-success/);
    await expect(badge).toHaveCSS(
      "background-color",
      await tokenColour(page, "--success-subtle"),
    );

    // the count sentence and Add group share a row; there is no switch between the files and no filter
    const toolbar = schema.locator(".schema-toolbar");
    const count = toolbar.locator(".schema-count");
    await expect(count).toHaveText(
      "2 parameters in 1 group. Drag rows to reorder them.",
    );
    const add = toolbar.getByRole("button", { name: "Add group" });
    const middle = async (l: Locator) => {
      const b = await box(l);
      return b.y + b.height / 2;
    };
    expect(Math.abs((await middle(count)) - (await middle(add)))).toBeLessThan(
      12,
    );
    await expect(schema.getByRole("radiogroup")).toHaveCount(0);
    await expect(schema.getByRole("searchbox")).toHaveCount(0);
    await expect(schema.getByPlaceholder(/filter/i)).toHaveCount(0);

    // group heads are text with a grip, Edit and More
    const head = schema.locator(".schema-group-head").first();
    await expect(head.getByRole("textbox")).toHaveCount(0);
    await expect(head.locator("[data-group-handle] svg")).toBeVisible();
    await expect(
      head.getByRole("button", { name: /^Edit group / }),
    ).toBeVisible();
    await expect(
      head.getByRole("button", { name: /^More for group / }),
    ).toBeVisible();

    // type badges share one x; rows are at most 40 px high
    const types = schema.locator(".schema-row-type");
    expect(await types.count()).toBeGreaterThan(1);
    const xs = await types.evaluateAll((els) =>
      els.map((el) => Math.round(el.getBoundingClientRect().x)),
    );
    expect(new Set(xs).size).toBe(1);
    for (const height of await schema
      .locator(".schema-row-head")
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height)))
      expect(height).toBeLessThanOrEqual(40);
    expect(await overflowingText(schema)).toEqual([]);

    // the required marker is the danger colour; Add parameter is transparent in the accent colour
    page = await freshPage(browser, testInfo, scheme);
    const template = await openTemplateSchema(page, SCHEMA);
    await expect(template.locator(".schema-row .req").first()).toHaveCSS(
      "color",
      await tokenColour(page, "--danger"),
    );
    const addParam = template.getByRole("button", { name: "Add parameter" });
    await expect(addParam).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(addParam).toHaveCSS(
      "color",
      await tokenColour(page, "--accent"),
    );
  });
}

test("F-715 step 1 FI-13: Edit samplesheet opens the Samplesheets page in rows mode, and the rail's Params goes back", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const params = await openTemplateSchema(page, SCHEMA);
  await params.getByRole("button", { name: "Details of input" }).click();
  await params.getByRole("button", { name: "Edit samplesheet" }).click();
  const sheet = page.getByRole("region", { name: `Schema form of ${SHEET}` });
  await expect(sheet).toBeVisible();
  await expect(sheet.locator(".sheet-head")).toBeVisible();
  await expect(heading(page)).toHaveText("Samplesheets");
  await expect(railItem(page, "Samplesheet")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await openPage(page, "Params");
  await expect(
    page.getByRole("region", { name: `Schema form of ${SCHEMA}` }),
  ).toBeVisible();
  await expect(heading(page)).toHaveText("Parameters");
});

test("F-715 step 1 FI-10 QA-11 UX-70: More menus move a parameter by keyboard in one undo step, Escape returns focus, a group with parameters can't be removed, and Add parameter works from the keyboard", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const schema = await openSchemaForm(page, "design-schema-keys");
  const order = async (): Promise<string[]> => {
    const json = JSON.parse((await projectFile(page, SCHEMA)) ?? "{}");
    return Object.keys(json.$defs.greeting_options.properties);
  };
  expect(await order()).toEqual(["greeting", "suffix"]);
  const more = schema.getByRole("button", { name: "More for suffix" });
  await more.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(more).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter"); // the first item: Move up
  await expect.poll(order).toEqual(["suffix", "greeting"]);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(order).toEqual(["greeting", "suffix"]);

  // keyboard path to another group: open the menu, arrow down to Move to Ungrouped parameters, Enter
  const ungrouped = async (): Promise<string[]> =>
    Object.keys(
      JSON.parse((await projectFile(page, SCHEMA)) ?? "{}").properties ?? {},
    );
  await schema.getByRole("button", { name: "More for suffix" }).focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(
    page.getByRole("menuitem", { name: "Move to Ungrouped parameters" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(ungrouped).toEqual(["suffix"]);
  await expect.poll(order).toEqual(["greeting"]);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(order).toEqual(["greeting", "suffix"]);
  await expect.poll(ungrouped).toEqual([]);

  // a group that has parameters can't be removed, and says why
  await schema
    .getByRole("button", { name: "More for group Greeting options" })
    .click();
  const remove = page.getByRole("menuitem", { name: /^Remove group/ });
  await expect(remove).toHaveAttribute("aria-disabled", "true");
  await expect(remove).toContainText("Move or remove its parameters first.");
  await page.keyboard.press("Escape");

  // Add parameter by keyboard
  const addParam = schema.getByRole("button", { name: "Add parameter" });
  await addParam.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.type("threads");
  await page.keyboard.press("Enter");
  await expect(schema.locator('[data-param="threads"]')).toBeVisible();
  await expect.poll(order).toEqual(["greeting", "suffix", "threads"]);
});

test("F-715 step 2 FI-10: the expanded input of the Samplesheet to MultiQC template is form rows, and every FI-10 field still writes", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const schema = await openTemplateSchema(page, SCHEMA);
  await schema.getByRole("button", { name: "Details of input" }).click();
  const editor = schema.getByRole("group", { name: "Edit input" });
  await expect(editor).toBeVisible();

  // labels are 132 px wide; Type opens a listbox; the Pattern hint is visible
  const labels = editor.locator(".form-row > label");
  expect(
    await labels.evaluateAll((els) =>
      els.map((el) => Math.round(el.getBoundingClientRect().width)),
    ),
  ).toEqual(Array(await labels.count()).fill(132));
  await editor.getByLabel("Type", { exact: true }).click();
  await expect(page.getByRole("listbox")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    editor.getByText("A JSON Schema 2020-12 regular expression."),
  ).toBeVisible();

  // Schema is read-only, and Edit samplesheet opens that tab
  await expect(editor.getByLabel("Schema", { exact: true })).toHaveValue(SHEET);
  await expect(editor.getByLabel("Schema", { exact: true })).toHaveJSProperty(
    "readOnly",
    true,
  );

  // Required and Hidden share one row's top
  const required = await box(editor.getByLabel("Required"));
  const hidden = await box(editor.getByLabel("Hidden"));
  expect(Math.abs(required.y - hidden.y)).toBeLessThan(2);

  // every FI-10 field still writes
  const set = async (label: string, text: string): Promise<void> => {
    const field = editor.getByLabel(label, { exact: true });
    await field.fill(text);
    await field.blur();
  };
  await set("Default", "samples.csv");
  await set("Help text", "Where the rows are.");
  await set("Allowed values", "samples.csv\nother.csv");
  await chooseOption(editor.getByLabel("Format", { exact: true }), "path");
  await expect
    .poll(async () => (await projectFile(page, SCHEMA)) ?? "")
    .toContain('"help_text": "Where the rows are."');
  const text = (await projectFile(page, SCHEMA)) ?? "";
  expect(text).toContain('"default": "samples.csv"');
  expect(text).toContain('"enum"');
  expect(text).toContain('"format": "path"');

  await editor.getByRole("button", { name: "Edit samplesheet" }).click();
  await expect(
    page.getByRole("region", { name: `Schema form of ${SHEET}` }),
  ).toBeVisible();
});

test("F-715 step 3 FI-13: rows mode is a table with Column, Type, Format, Meta and Required; Add column writes a column; a chevron opens its editor", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openTemplateSchema(page, SCHEMA);
  await openPage(page, "Samplesheet");
  const sheet = page.getByRole("region", { name: `Schema form of ${SHEET}` });
  await expect(sheet.locator("table.schema-columns")).toBeVisible();
  await expect(sheet.locator("thead th")).toContainText([
    "",
    "Column",
    "Type",
    "Format",
    "Meta",
    "Required",
  ]);
  const id = sheet.locator('[data-param="id"]');
  await expect(id.locator('[data-col="type"]')).toHaveText("string");
  await expect(id.locator('[data-col="required"]')).toHaveText("Yes");
  await expect(
    sheet.locator('[data-param="fastq_1"] [data-col="format"]'),
  ).toHaveText("file-path");
  await expect(
    sheet.locator('[data-param="fastq_2"] [data-col="required"]'),
  ).toHaveText("No");

  await sheet.getByRole("button", { name: "Add column" }).click();
  await sheet.getByLabel("New column name").fill("strandedness");
  await sheet.getByLabel("New column name").press("Enter");
  await expect(sheet.locator('[data-param="strandedness"]')).toBeVisible();
  await expect
    .poll(async () => (await projectFile(page, SHEET)) ?? "")
    .toContain('"strandedness"');

  await sheet.getByRole("button", { name: "Details of fastq_2" }).click();
  await expect(
    sheet.getByRole("group", { name: "Edit fastq_2" }),
  ).toBeVisible();
  await expect(sheet.getByRole("table")).toHaveCount(1);
});

for (const scheme of SCHEMES) {
  test(`F-715 step 5 FI-01 FI-02 QA-10 in ${scheme}: the config form is form rows with ghost add buttons and × icon buttons`, async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    const page = await freshPage(browser, testInfo, scheme);
    await page.goto("./");
    await openConfigPage(page, F601_FORMS_AFTER);
    const config = page.locator('[data-config-state="ready"]');
    await expect(config).toBeVisible();
    const accent = await tokenColour(page, "--accent");

    // option rows are form rows with a 132 px label column
    const manifest = configCard(page, "manifest");
    const row = manifest.locator('[data-option="description"] .form-row');
    await expect(row).toBeVisible();
    const label = row.locator("> label");
    expect(Math.round((await box(label)).width)).toBe(132);

    // Add scope… sits in the toolbar and Add option… in the card head, both ghost buttons in the accent colour
    const addScope = config
      .locator(".config-toolbar")
      .getByRole("button", { name: "Add scope…" });
    const addOption = manifest
      .locator(".config-card-head")
      .getByRole("button", { name: "Add option…" });
    for (const button of [addScope, addOption]) {
      await expect(button).toHaveClass(/btn-ghost/);
      await expect(button).toHaveCSS("color", accent);
      await expect(button).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(button.locator("svg")).toBeVisible();
    }

    // Remove is an icon button with a tooltip, and removes the option in one undo step
    const remove = manifest.getByRole("button", {
      name: "Remove manifest.description",
    });
    await expect(remove).toHaveClass(/icon-btn/);
    await expect(remove.locator("svg")).toBeVisible();
    await remove.hover();
    await expect(page.getByRole("tooltip")).toContainText(
      "Remove manifest.description",
    );
    const before = (await historyStatus(page)).undoCount;
    await remove.click();
    await expect(manifest.locator('[data-option="description"]')).toHaveCount(
      0,
    );
    await expect
      .poll(async () => (await historyStatus(page)).undoCount)
      .toBe(before + 1);

    expect(await overflowingText(config)).toEqual([]);
  });
}

test("F-715 step 4 FI-10 FI-13: each schema page says what its file is and holds, with no details column", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const params = await openTemplateSchema(page, SCHEMA);
  const path = page.locator(".page-path");
  const badge = page.locator(".page-bar .badge");
  await expect(heading(page)).toHaveText("Parameters");
  await expect(path).toHaveText(SCHEMA);
  await expect(badge).toHaveText("Valid 2020-12");
  await expect(params.locator(".schema-count")).toHaveText(
    "1 parameter in 1 group. Drag rows to reorder them.",
  );
  await expect(params.locator(".schema-row .req")).toHaveCount(1);
  await expect(
    page.getByRole("complementary", { name: "Details" }),
  ).toHaveCount(0);

  await openPage(page, "Samplesheet");
  const sheet = page.getByRole("region", { name: `Schema form of ${SHEET}` });
  await expect(heading(page)).toHaveText("Samplesheets");
  await expect(path).toHaveText(SHEET);
  await expect(badge).toHaveText("Valid 2020-12");
  await expect(sheet.locator("tbody[data-param]")).toHaveCount(3);
  await expect(
    sheet.locator('[data-col="required"]', { hasText: "Yes" }),
  ).toHaveCount(2);
  await expect(
    sheet.getByRole("combobox", { name: "Checks the file given to" }),
  ).toHaveText("--input");
  await expect(
    page.getByRole("complementary", { name: "Details" }),
  ).toHaveCount(0);
});

for (const scheme of SCHEMES) {
  test(`F-715 QA-10 QA-14: axe on the schema builder, an expanded row, an open More menu, samplesheet rows and the config form in ${scheme}`, async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    let page = await freshPage(browser, testInfo, scheme);
    const schema = await openTemplateSchema(page, SCHEMA);
    await expectNoAxeViolations(page, "the schema builder");
    await schema.getByRole("button", { name: "Details of input" }).click();
    await expect(
      schema.getByRole("group", { name: "Edit input" }),
    ).toBeVisible();
    await expectNoAxeViolations(page, "an expanded schema row");
    await schema.getByRole("button", { name: "More for input" }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    await expectNoAxeViolations(page, "an open More menu");
    await page.keyboard.press("Escape");
    await openPage(page, "Samplesheet");
    await expect(
      page
        .getByRole("region", { name: `Schema form of ${SHEET}` })
        .locator("table"),
    ).toBeVisible();
    await expectNoAxeViolations(page, "samplesheet rows");

    page = await freshPage(browser, testInfo, scheme);
    await page.goto("./");
    await openConfigPage(page, F601_FORMS_AFTER);
    await expect(page.locator('[data-config-state="ready"]')).toBeVisible();
    await expectNoAxeViolations(page, "the config form");
  });
}

test(
  "F-715 step 6 @visual: schema builder and config form in light and dark",
  { tag: VISUAL_TAG },
  async ({ browser }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    // Collect every mismatch so one CI run yields every -actual.png (ADR 0021).
    const failures: string[] = [];
    const baseline = async (
      ...args: Parameters<typeof expectBaseline>
    ): Promise<void> => {
      try {
        await expectBaseline(...args);
      } catch (error) {
        failures.push(String(error));
      }
    };
    /** No focused control may show a tooltip in the shot. */
    const settle = async (page: Page): Promise<void> => {
      await page.mouse.move(0, 0);
      await page.evaluate(() => (document.activeElement as HTMLElement).blur());
      await expect(page.getByRole("tooltip")).toHaveCount(0);
    };
    for (const scheme of SCHEMES) {
      let page = await freshPage(browser, testInfo, scheme);
      let schema = await openTemplateSchema(page, SCHEMA);
      await settle(page);
      await baseline(page, testInfo, `schema-params-${scheme}.png`, {
        target: page.locator(".page-panel"),
      });
      await schema.getByRole("button", { name: "Details of input" }).click();
      await expect(
        schema.getByRole("group", { name: "Edit input" }),
      ).toBeVisible();
      await settle(page);
      await baseline(page, testInfo, `schema-expanded-${scheme}.png`, {
        target: page.locator(".page-panel"),
      });

      page = await freshPage(browser, testInfo, scheme);
      schema = await openTemplateSchema(page, SHEET);
      await expect(schema.locator("table.schema-columns")).toBeVisible();
      await settle(page);
      await baseline(page, testInfo, `schema-rows-${scheme}.png`, {
        target: page.locator(".page-panel"),
      });

      page = await freshPage(browser, testInfo, scheme);
      await page.goto("./");
      await openConfigPage(page, F601_FORMS_AFTER);
      await expect(page.locator('[data-config-state="ready"]')).toBeVisible();
      await expect(page.getByText("Loading the form…")).toHaveCount(0);
      await settle(page);
      await baseline(page, testInfo, `config-design-${scheme}.png`, {
        target: page.locator(".page-panel"),
      });
    }
    expect(failures, failures.join("\n")).toEqual([]);
  },
);
