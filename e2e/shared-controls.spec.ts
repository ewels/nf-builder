// F-707: the shared controls (ADR 0098, ADR 0100). Step 1: the Select and the Combobox work by keyboard. Step 2: no
// native <select> is left, and each select offers the options of its source list. Step 3: icon-only buttons have a name
// and a tooltip, and the segmented controls move with the arrow keys.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { canvasReady, layoutSettled, node } from "./canvas.ts";
import { radio } from "./code-view.ts";
import {
  addOption,
  addScope,
  configCard,
  F601_CONFIG,
  openConfigPage,
  optionField,
  projectFile,
} from "./config.ts";
import { chooseOption, expectSelected, selectOptions } from "./controls.ts";
import { watchForCspViolations } from "./csp.ts";
import { expandPath, rowMenu, showFiles, treeRow } from "./files.ts";
import { openStoredFixture } from "./history.ts";
import { openPathInUi } from "./markdown.ts";
import {
  CONFIGURE_START,
  directiveNames,
  GREET_NODE,
  openPopupByDoubleClick,
  popup,
} from "./popup.ts";
import { appStarted, clickNewProject, createProjectInUi } from "./projects.ts";
import { openSettings } from "./rail.ts";
import { createFromTemplate } from "./templates.ts";

const CASES = join(REPO_ROOT, "tools/oracle/cases");
const LEGACY_START = join(CASES, "f306-start");
const LEGACY_NODE = "main.nf#/legacy_out";
const META_START = join(CASES, "f604-start");
const META = "modules/local/legacy_count/meta.yml";
const SCHEMA_START = join(CASES, "f602-start");
const SCHEMA = "nextflow_schema.json";
const SAY_HELLO = "modules/local/say_hello/main.nf";

// the lists the selects are built from, kept in step with the sources named here
/** `TYPES` and `FORMATS` of apps/web/src/schema/schema-param-editor.tsx. */
const SCHEMA_TYPES = [
  "string",
  "integer",
  "number",
  "boolean",
  "object",
  "array",
];
const SCHEMA_FORMATS = [
  "",
  "file-path",
  "directory-path",
  "path",
  "file-path-pattern",
];
/** `SPEC_TYPES` of apps/web/src/module-spec/param-rows.tsx. */
const SPEC_TYPES = [
  "boolean",
  "float",
  "integer",
  "string",
  "list",
  "map",
  "file",
  "directory",
  "channel",
  "value",
  "record",
];

interface Named {
  name: string;
  deprecated?: boolean;
}
/** The current process input and output qualifiers of the pinned pack's catalogue (what the legacy popup offers). */
function qualifiers(side: "inputs" | "outputs"): string[] {
  const catalogue = JSON.parse(
    readFileSync(
      join(REPO_ROOT, "packages/lang-2610/catalogue/script.json"),
      "utf8",
    ),
  ) as { processSections: Record<"inputs" | "outputs", Named[]> };
  return catalogue.processSections[side]
    .filter((q) => !q.deprecated)
    .map((q) => q.name);
}
/** The installed pack's `major.minor`, from the pin. */
function packVersion(): string {
  const pin = JSON.parse(
    readFileSync(join(REPO_ROOT, "packages/lang-2610/upstream.json"), "utf8"),
  ) as { nextflow: { version: string } };
  return pin.nextflow.version.split(".").slice(0, 2).join(".");
}

const noNativeSelect = (page: Page): Promise<void> =>
  expect(page.locator("select")).toHaveCount(0);

/** The `data-value` of the option a Select reports as active. */
async function activeValue(trigger: Locator): Promise<string | null> {
  const id = await trigger.getAttribute("aria-activedescendant");
  if (id === null) return null;
  return trigger.page().locator(`[id="${id}"]`).getAttribute("data-value");
}

async function hello(page: Page, name: string): Promise<void> {
  await page.goto("./");
  await appStarted(page);
  await createFromTemplate(page, "Hello world", name);
  await canvasReady(page);
  await layoutSettled(page);
}

test("F-707 step 1 QA-10: the Move to select works by keyboard: Enter opens on the selected, arrows skip the disabled folder, Escape closes and the dialog stays, Space, Alt+ArrowDown and a letter work, Enter chooses", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const watch = await watchForCspViolations(page);
  await hello(page, "shared-select");
  await showFiles(page);
  await expandPath(page, SAY_HELLO);
  const menu = await rowMenu(page, SAY_HELLO);
  await menu.getByRole("menuitem", { name: /^Move to…/ }).click();
  const dialog = page.getByRole("dialog", { name: /^Move / });
  // by role: while the list is open its listbox carries the same name
  const trigger = dialog.getByRole("combobox", { name: "Move to" });
  await trigger.focus();
  const before = await trigger.getAttribute("data-value");

  // Enter opens with the selected option active
  await page.keyboard.press("Enter");
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  expect(await activeValue(trigger)).toBe(before);

  // ArrowDown from the option before the current folder skips it (it is disabled)
  const all = await selectOptions(trigger);
  const disabled = await dialog
    .locator('[role="option"][aria-disabled="true"]')
    .getAttribute("data-value");
  const at = all.indexOf(disabled ?? "");
  expect(at).toBeGreaterThan(0);
  await page.keyboard.press("Home");
  for (let i = 0; i < at - 1; i++) await page.keyboard.press("ArrowDown");
  expect(await activeValue(trigger)).toBe(all[at - 1]);
  await page.keyboard.press("ArrowDown");
  expect(await activeValue(trigger)).toBe(all[at + 1] ?? all[at - 1]);

  // Escape closes the list, not the dialog; focus stays and the value is unchanged
  await page.keyboard.press("Escape");
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(dialog).toBeVisible();
  await expect(trigger).toBeFocused();
  expect(await trigger.getAttribute("data-value")).toBe(before);

  // Space opens, Escape closes; Alt+ArrowDown opens
  await page.keyboard.press("Space");
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Alt+ArrowDown");
  await expect(trigger).toHaveAttribute("aria-expanded", "true");

  // a letter jumps to the option starting with it ("Top of the project"); Enter chooses it and closes
  await page.keyboard.press("t");
  expect(await activeValue(trigger)).toBe("");
  await page.keyboard.press("Enter");
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expectSelected(trigger, "");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await noNativeSelect(page);
  expect(await watch.violations()).toEqual([]);
});

test("F-707 step 1 QA-10: the directive picker is a combobox: typing filters, ArrowDown and Enter add the directive, Escape clears the text and the popup stays", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openStoredFixture(page, "shared-combobox", CONFIGURE_START);
  await expect(node(page, GREET_NODE)).toBeVisible();
  await openPopupByDoubleClick(page, GREET_NODE);
  const dialog = popup(page);
  await dialog
    .getByRole("button", { name: "Add directive", exact: true })
    .click();
  const combo = dialog.getByRole("combobox", { name: "Add a directive" });
  await expect(combo).toHaveAttribute("aria-autocomplete", "list");
  await combo.fill("cpu");
  const names = await directiveNames(page);
  expect(names.length).toBeGreaterThan(0);
  for (const n of names) expect(n.length).toBeGreaterThan(0);
  const second = names[1] ?? names[0];
  await page.keyboard.press("ArrowDown");
  const active = dialog.getByRole("option", { selected: true });
  await expect(active).toHaveCount(1);
  await expect(active.locator(".directive-name")).toHaveText(second as string);
  await page.keyboard.press("Enter");
  await expect(
    dialog.locator('[data-field^="directives."]').first(),
  ).toBeVisible();
  await expect(dialog.locator(".form-row label code").first()).toHaveText(
    second as string,
  );
  // Escape with text clears it and the popup stays open (the picker closed when it added the directive)
  await dialog
    .getByRole("button", { name: "Add directive", exact: true })
    .click();
  await combo.fill("cp");
  await combo.press("Escape");
  await expect(combo).toHaveValue("");
  await expect(dialog).toBeVisible();
});

test("F-707 step 2 QA-10: the New project dialog, the header and Settings have no native select, and the version selects list the installed pack", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.goto("./");
  await createProjectInUi(page, "Selects");
  await noNativeSelect(page);
  await clickNewProject(page);
  const dialog = page.getByRole("dialog", { name: "New project" });
  await expect(dialog).toBeVisible();
  await noNativeSelect(page);
  const dialogVersion = dialog.getByLabel("Nextflow version");
  expect(await selectOptions(dialogVersion)).toEqual([packVersion()]);
  // F-719: the project's version selector is in Settings
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  await openSettings(page);
  await noNativeSelect(page);
  const settings = page.getByRole("combobox", { name: "Nextflow version" });
  expect(await selectOptions(settings)).toEqual([packVersion()]);
});

test("F-707 step 2 QA-10: the config form has no native select; Kind lists withName and withLabel and the boolean lists Not set, true, false, and choosing them edits the file", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.goto("./");
  await openConfigPage(page, F601_CONFIG);
  await noNativeSelect(page);
  // the process card exists once it is added, and offers Add selector… once it has a row, as in F-601's steps
  await addScope(page, "process");
  await addOption(page, configCard(page, "process"), "process", "memory");
  await configCard(page, "process")
    .getByRole("button", { name: "Add selector…" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Add selector" });
  const kind = dialog.getByLabel("Kind");
  expect(await selectOptions(kind)).toEqual(["withName", "withLabel"]);
  await noNativeSelect(page);
  await chooseOption(kind, "withLabel");
  await dialog.getByLabel("Pattern").fill("big_mem");
  await dialog.getByRole("button", { name: "Add" }).click();
  await dialog.waitFor({ state: "hidden" });
  await expect
    .poll(() => projectFile(page, "nextflow.config"))
    .toContain("withLabel: big_mem");

  await addScope(page, "docker");
  await addOption(page, configCard(page, "docker"), "docker", "enabled");
  const enabled = optionField(configCard(page, "docker"), "enabled");
  expect(await selectOptions(enabled)).toEqual(["", "true", "false"]);
  await chooseOption(enabled, "true");
  await expect
    .poll(() => projectFile(page, "nextflow.config"))
    .toContain("enabled = true");
  await noNativeSelect(page);
});

test("F-707 step 2 QA-10: the schema form has no native select; Type, Format and Default list their sources, and choosing one edits the schema", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openStoredFixture(page, "shared-schema", SCHEMA_START);
  await expect(node(page, "main.nf#/:params")).toBeVisible();
  await showFiles(page);
  await treeRow(page, SCHEMA).click();
  await expect(page.locator('[data-schema-state="ready"]')).toBeVisible();
  const row = page.locator('[data-param="greeting"]');
  await row.locator(".schema-row-toggle").click();
  const editor = row.getByRole("group", { name: "Edit greeting" });
  await expect(editor).toBeVisible();
  await noNativeSelect(page);
  const type = editor.getByLabel("Type", { exact: true });
  const format = editor.getByLabel("Format", { exact: true });
  expect(await selectOptions(type)).toEqual(SCHEMA_TYPES);
  expect(await selectOptions(format)).toEqual(SCHEMA_FORMATS);
  // ADR 0103: the group move is in the More menu now, not a select
  await row.getByRole("button", { name: "More for greeting" }).click();
  await expect(
    page.getByRole("menuitem", { name: "Move to Ungrouped parameters" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await chooseOption(format, "path");
  await expect
    .poll(async () => (await projectFile(page, SCHEMA)) ?? "")
    .toContain('"format": "path"');
  await chooseOption(type, "integer");
  await expect
    .poll(async () => (await projectFile(page, SCHEMA)) ?? "")
    .toContain('"type": "integer"');
});

test("F-707 step 2 QA-10: meta.yml's Type selects list the spec types, and choosing one edits the file", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openStoredFixture(page, "shared-meta", META_START);
  await expect(node(page, "main.nf#/legacy_out")).toBeVisible();
  expect(await openPathInUi(page, META)).toBe("file");
  await expect(page.locator('[data-spec-state="ready"]')).toBeVisible();
  await noNativeSelect(page);
  const type = page.getByLabel(/^Type of /).first();
  expect(await selectOptions(type)).toEqual(SPEC_TYPES);
  const before = await projectFile(page, META);
  const current = await type.getAttribute("data-value");
  const other = SPEC_TYPES.find((t) => t !== current) as string;
  await chooseOption(type, other);
  await expect.poll(() => projectFile(page, META)).not.toBe(before);
});

test("F-707 step 2 QA-10: the legacy popup's qualifier select lists the catalogue's current qualifiers and choosing one changes the row", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openStoredFixture(page, "shared-qualifier", LEGACY_START);
  await expect(node(page, LEGACY_NODE)).toBeVisible();
  await openPopupByDoubleClick(page, LEGACY_NODE);
  const dialog = page.getByRole("dialog", {
    name: "Edit process LEGACY_COUNT",
  });
  await expect(dialog).toBeVisible();
  await noNativeSelect(page);
  const qualifier = dialog.locator('[data-field="inputs.0.qualifier"]');
  expect(await selectOptions(qualifier)).toEqual(qualifiers("inputs"));
  const output = dialog.locator('[data-field="outputs.0.qualifier"]');
  expect(await selectOptions(output)).toEqual(qualifiers("outputs"));
  await expectSelected(qualifier, "tuple");
  await dialog.getByRole("button", { name: "Add input", exact: true }).click();
  const second = dialog.locator('[data-field="inputs.1.qualifier"]');
  const before = await second.getAttribute("data-value");
  const other = qualifiers("inputs").find((q) => q !== before) as string;
  await chooseOption(second, other);
  await expectSelected(second, other);
});

test("F-707 step 3 QA-10 UX-21: icon-only buttons have a name and show a tooltip with it on focus", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await hello(page, "shared-icons");
  await showFiles(page);
  // a key first: script focus after a mouse click isn't :focus-visible
  await page.keyboard.press("Shift");
  for (const name of [
    "Collapse components and files",
    "New file",
    "New folder",
    "Upload files",
  ]) {
    const button = page.getByRole("button", { name, exact: true });
    await button.focus();
    await expect(page.getByRole("tooltip")).toHaveText(name);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("tooltip")).toHaveCount(0);
  }
});

test("F-707 step 3 QA-10: ArrowRight moves the view mode, the sidebar switch and a value mode in the popup", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openStoredFixture(page, "shared-segments", CONFIGURE_START);
  await expect(node(page, GREET_NODE)).toBeVisible();
  // view mode: Graph, Split, Code
  await radio(page, "Graph").focus();
  await page.keyboard.press("ArrowRight");
  await expect(radio(page, "Split")).toBeChecked();
  await page.keyboard.press("ArrowLeft");
  await expect(radio(page, "Graph")).toBeChecked();
  // the sidebar switch is a tablist: ArrowRight selects Files
  const components = page.getByRole("tab", { name: "Components" });
  await components.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Files" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  // a value mode in the popup
  await openPopupByDoubleClick(page, GREET_NODE);
  const mode = popup(page).locator('[data-field="outputs.0.value.mode"]');
  await expect(mode).toHaveAttribute("role", "radiogroup");
  const checked = mode.getByRole("radio", { checked: true });
  const first = await checked.textContent();
  await checked.focus();
  await page.keyboard.press("ArrowRight");
  await expect(mode.getByRole("radio", { checked: true })).not.toHaveText(
    first as string,
  );
});
