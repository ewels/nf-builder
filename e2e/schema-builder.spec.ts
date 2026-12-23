// The nextflow_schema.json builder (F-602, FI-10 to FI-12): sync with the params block, the form's fields and drag, the
// validator's findings and the rename that follows. The start tree and the results are oracle cases (f602-*).
import { join } from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { layoutSettled, node, openProject } from "./canvas.ts";
import { chooseOption, chooseSegment } from "./controls.ts";
import { watchForCspViolations } from "./csp.ts";
import { readProject } from "./engine.ts";
import { showFiles, treeRow } from "./files.ts";
import { engineFiles, historyStatus, openStoredFixture } from "./history.ts";
import { openPopupByDoubleClick } from "./popup.ts";
import {
  engineDiagnostics,
  problemRow,
  problemsPanel,
  problemsReady,
  statusCount,
} from "./problems.ts";

const CASES = join(REPO_ROOT, "tools/oracle/cases");
const START = join(CASES, "f602-start");
const ADDED = join(CASES, "f602-param-added");
const FIXED = join(CASES, "f602-type-fixed");
const RENAMED = join(CASES, "f602-renamed");
const PARAMS = "main.nf#/:params";
const SCHEMA = "nextflow_schema.json";

const textsOf = (dir: string): Record<string, string> =>
  Object.fromEntries(readProject(dir).map((f) => [f.path, f.text]));

/** The project's files at the paths of oracle case `dir`. */
async function filesOf(
  page: Page,
  dir: string,
): Promise<Record<string, string>> {
  return engineFiles(page, Object.keys(textsOf(dir)));
}

const undoButton = (page: Page): Locator =>
  page.getByRole("button", { name: "Undo", exact: true });

async function start(page: Page, name: string): Promise<void> {
  await openStoredFixture(page, name, START);
  await expect(node(page, PARAMS)).toBeVisible();
  await layoutSettled(page);
}

async function applyPopup(page: Page, form: Locator): Promise<void> {
  await form.getByRole("button", { name: "Apply" }).click();
  await expect(form).toHaveCount(0);
  await layoutSettled(page);
}

/** Adds `times: Integer = 2` in the params popup. */
async function addTimes(page: Page): Promise<void> {
  await openPopupByDoubleClick(page, PARAMS);
  const form = page.getByRole("dialog", { name: "Edit params", exact: true });
  await expect(form).toBeVisible();
  await form.getByRole("button", { name: "Add param", exact: true }).click();
  await form.locator('[data-field="params.2.name"]').fill("times");
  await form.locator('[data-field="params.2.type"]').fill("Integer");
  await chooseSegment(
    form.locator('[data-field="params.2.value.mode"]'),
    "Expr",
  );
  await form.locator('[data-field="params.2.value"]').fill("2");
  await applyPopup(page, form);
}

/** Opens nextflow_schema.json from the Files view and waits for the form. */
async function openSchemaPage(page: Page): Promise<void> {
  await showFiles(page);
  await treeRow(page, SCHEMA).click();
  await expect(page.locator('[data-schema-state="ready"]')).toBeVisible();
}

const schemaPane = (page: Page): Locator =>
  page.getByRole("region", { name: `Schema form of ${SCHEMA}` });
const entry = (page: Page, name: string): Locator =>
  schemaPane(page).locator(`[data-param="${name}"]`);

interface Entry {
  [key: string]: unknown;
}
interface Group {
  properties?: Record<string, Entry>;
  required?: string[];
}
const schemaJson = async (
  page: Page,
): Promise<{ $defs: Record<string, Group>; allOf: { $ref: string }[] }> =>
  JSON.parse((await engineFiles(page, [SCHEMA]))[SCHEMA] ?? "{}");

/** Types into an editor field and leaves it, which commits. */
async function setField(editor: Locator, label: string, text: string) {
  const field = editor.getByLabel(label, { exact: true });
  await field.fill(text);
  await field.blur();
}

const codes = async (page: Page): Promise<string[]> =>
  (await engineDiagnostics(page)).map((d) => d.code);

test("F-602 step 1: adding a param in the params block offers its schema entry; Add writes oracle case f602-param-added in one undo step", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const watch = await watchForCspViolations(page);
  await start(page, "schema-step-1");
  expect(await filesOf(page, START)).toEqual(textsOf(START));
  await addTimes(page);
  await expect.poll(() => codes(page)).toContain("schema-missing-param");
  const afterPopup = await historyStatus(page);
  await openSchemaPage(page);
  const offers = schemaPane(page).getByRole("region", {
    name: "Not in the schema",
  });
  await expect(offers).toContainText("times");
  await offers.getByRole("button", { name: "Add times to the schema" }).click();
  await expect(offers).toHaveCount(0);
  await expect(entry(page, "times")).toBeVisible();
  expect(await filesOf(page, ADDED)).toEqual(textsOf(ADDED));
  await expect.poll(() => codes(page)).not.toContain("schema-missing-param");
  const after = await historyStatus(page);
  expect(after.undoCount).toBe(afterPopup.undoCount + 1);
  await undoButton(page).click();
  await expect
    .poll(async () => (await filesOf(page, ADDED))[SCHEMA])
    .toBe(textsOf(START)[SCHEMA]);
  expect((await filesOf(page, ADDED))["main.nf"]).toBe(
    textsOf(ADDED)["main.nf"],
  );
  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
});

test("F-602 step 2: changing a type in the schema puts a diagnostic with a quick fix on the params block, and the fix writes oracle case f602-type-fixed", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const watch = await watchForCspViolations(page);
  await start(page, "schema-step-2");
  await addTimes(page);
  await openSchemaPage(page);
  await schemaPane(page)
    .getByRole("button", { name: "Add times to the schema" })
    .click();
  // Add opened the new row
  const editor = entry(page, "times").getByRole("group", {
    name: "Edit times",
  });
  await chooseOption(editor.getByLabel("Type", { exact: true }), "number");
  await expect
    .poll(
      async () =>
        (await schemaJson(page)).$defs.greeting_options?.properties?.times
          ?.type,
    )
    .toBe("number");
  await expect.poll(() => codes(page)).toContain("schema-param-type");
  const found = (await engineDiagnostics(page)).find(
    (d) => d.code === "schema-param-type",
  );
  expect(found?.path).toBe("main.nf");
  expect(found?.fix?.title).toBe("Change `times` to Float");
  await expect(problemsReady(page)).toBeVisible();
  await statusCount(page, "problems").click();
  const row = problemRow(page, "schema-param-type");
  await expect(row).toHaveCount(1);
  await row.locator(".problem-fix").click();
  await expect.poll(() => codes(page)).not.toContain("schema-param-type");
  expect(await filesOf(page, FIXED)).toEqual(textsOf(FIXED));
  await expect(problemsPanel(page)).toContainText("Applied:");
  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
});

test("F-602 FI-10: drag reorders and regroups, and every property is editable", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const watch = await watchForCspViolations(page);
  await start(page, "schema-fi-10");
  await openSchemaPage(page);
  const order = async () =>
    Object.keys(
      (await schemaJson(page)).$defs.greeting_options?.properties ?? {},
    );
  expect(await order()).toEqual(["greeting", "suffix"]);

  await test.step("drag suffix before greeting", async () => {
    await entry(page, "suffix")
      .locator("[data-handle]")
      .dragTo(entry(page, "greeting"));
    await expect.poll(order).toEqual(["suffix", "greeting"]);
  });

  await test.step("a new group, and a drag into it with its required entry", async () => {
    await schemaPane(page).getByRole("button", { name: "Add group" }).click();
    await schemaPane(page).getByLabel("New group title").fill("Extra options");
    await schemaPane(page).getByLabel("New group title").press("Enter");
    const extra = schemaPane(page).locator('[data-group="extra_options"]');
    await expect(extra).toBeVisible();
    await expect
      .poll(async () => (await schemaJson(page)).allOf.map((r) => r.$ref))
      .toEqual(["#/$defs/greeting_options", "#/$defs/extra_options"]);
    await entry(page, "suffix")
      .locator("[data-handle]")
      .dragTo(extra.locator(".schema-rows"));
    await expect
      .poll(async () =>
        Object.keys(
          (await schemaJson(page)).$defs.extra_options?.properties ?? {},
        ),
      )
      .toEqual(["suffix"]);
    // keyboard: back again with Move to group, from the More menu
    await entry(page, "suffix")
      .getByRole("button", { name: "More for suffix" })
      .click();
    await page
      .getByRole("menuitem", { name: "Move to Greeting options" })
      .click();
    await expect.poll(order).toEqual(["greeting", "suffix"]);
    await extra
      .getByRole("button", { name: "More for group Extra options" })
      .click();
    await page.getByRole("menuitem", { name: "Remove group" }).click();
    await expect(extra).toHaveCount(0);
  });

  await test.step("every property of greeting", async () => {
    await entry(page, "greeting").locator(".schema-row-toggle").click();
    const editor = entry(page, "greeting").getByRole("group", {
      name: "Edit greeting",
    });
    await setField(editor, "Help text", "Said before anything else.");
    await setField(editor, "Description", "What to say.");
    await setField(editor, "Allowed values", "Hello, world!\nHi");
    await setField(editor, "Pattern", "^H");
    await chooseOption(editor.getByLabel("Format", { exact: true }), "path");
    await editor.getByLabel("Required").click();
    await editor.getByLabel("Hidden").click();
    await expect
      .poll(
        async () =>
          (await schemaJson(page)).$defs.greeting_options?.properties?.greeting,
      )
      .toMatchObject({
        type: "string",
        default: "Hello, world!",
        description: "What to say.",
        help_text: "Said before anything else.",
        enum: ["Hello, world!", "Hi"],
        pattern: "^H",
        format: "path",
        hidden: true,
      });
    expect((await schemaJson(page)).$defs.greeting_options?.required).toEqual([
      "greeting",
    ]);
    // the default fits every constraint, so the file has no schema problem
    await expect.poll(() => codes(page)).not.toContain("schema-default");
  });
  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
});

test("F-602 FI-12: an invalid schema shows Ajv errors in the problems panel and a read-only form", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const watch = await watchForCspViolations(page);
  const files = readProject(START);
  await page.goto("./");
  await openProject(
    page,
    files.map((f) =>
      f.path === SCHEMA
        ? {
            ...f,
            text: f.text.replace(
              '"type": "string",\n          "default": "Hello',
              '"type": "text",\n          "default": "Hello',
            ),
          }
        : f,
    ),
  );
  await expect(node(page, PARAMS)).toBeVisible();
  await expect.poll(() => codes(page)).toContain("schema-invalid");
  await expect(problemsReady(page)).toBeVisible();
  await statusCount(page, "problems").click();
  await expect(problemRow(page, "schema-invalid")).toHaveCount(1);
  await openSchemaPage(page);
  await expect(entry(page, "greeting").locator(".schema-badge")).toHaveText(
    "Invalid",
  );

  // broken JSON: the form is read-only with the banner, the problem is the parser's message
  await openProject(
    page,
    files.map((f) =>
      f.path === SCHEMA ? { ...f, text: `${f.text.slice(0, -3)}` } : f,
    ),
  );
  await expect.poll(() => codes(page)).toContain("schema-json");
  await expect(problemsReady(page)).toBeVisible();
  await statusCount(page, "problems").click();
  await expect(problemRow(page, "schema-json")).toHaveCount(1);
  await showFiles(page);
  await treeRow(page, SCHEMA).click();
  await expect(schemaPane(page).getByRole("note")).toContainText(
    "isn't valid JSON",
  );
  await expect(schemaPane(page).locator(".schema-group")).toHaveCount(0);
  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
});

test("F-602 FI-11: a param rename renames its schema entry and config reads, writes oracle case f602-renamed, and is one undo step", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const watch = await watchForCspViolations(page);
  await start(page, "schema-fi-11");
  const before = await historyStatus(page);
  await openPopupByDoubleClick(page, PARAMS);
  const form = page.getByRole("dialog", { name: "Edit params", exact: true });
  await expect(form).toContainText(SCHEMA);
  await form.locator('[data-field="params.0.name"]').fill("salutation");
  await applyPopup(page, form);
  expect(await filesOf(page, RENAMED)).toEqual(textsOf(RENAMED));
  const after = await historyStatus(page);
  expect(after.undoCount).toBe(before.undoCount + 1);
  expect(await codes(page)).not.toContain("schema-extra-param");
  await undoButton(page).click();
  await expect
    .poll(async () => (await filesOf(page, START))[SCHEMA])
    .toBe(textsOf(START)[SCHEMA]);
  expect(await filesOf(page, START)).toEqual(textsOf(START));
  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
});
