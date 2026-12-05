// The Configure forms of the params block, the output block, an operator chain and a channel factory (F-305). The
// start tree and the result are oracle cases (f305-forms-start, f305-forms); the Code tab shows each kind's own text.
import { join } from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { layoutSettled, node } from "./canvas.ts";
import { chooseSegment } from "./controls.ts";
import { watchForCspViolations } from "./csp.ts";
import { readProject } from "./engine.ts";
import {
  currentFiles,
  historyStatus,
  openStoredFixture,
  pressUndo,
} from "./history.ts";
import { openPopupByDoubleClick } from "./popup.ts";
import { engineDiagnostics } from "./problems.ts";

const CASES = join(REPO_ROOT, "tools/oracle/cases");
const START = join(CASES, "f305-forms-start");
const FORMS = join(CASES, "f305-forms");

const PARAMS = "main.nf#/:params";
const OUTPUT = "main.nf#/:output";
const CHAIN = "main.nf#/shouted";
const FACTORY = "main.nf#/greetings";

/** The Nextflow files of a fixture directory. */
const scriptsOf = (dir: string): Record<string, string> =>
  Object.fromEntries(
    readProject(dir)
      .filter((f) => f.path.endsWith(".nf"))
      .map((f) => [f.path, f.text]),
  );
/** The project's Nextflow files now. */
const scripts = async (page: Page) =>
  Object.fromEntries(
    Object.entries(await currentFiles(page)).filter(([p]) => p.endsWith(".nf")),
  );

const dialog = (page: Page, title: string): Locator =>
  page.getByRole("dialog", { name: title, exact: true });

async function start(page: Page, name: string): Promise<void> {
  await openStoredFixture(page, name, START);
  await expect(node(page, CHAIN)).toBeVisible();
  await layoutSettled(page);
}

/** The Code tab's text, from the editor's rendered lines in order. */
const codeOf = (form: Locator): Promise<string> =>
  form
    .locator(".code-tab .monaco-editor .view-lines .view-line")
    .evaluateAll((els) =>
      (els as HTMLElement[])
        .sort((a, b) => parseFloat(a.style.top) - parseFloat(b.style.top))
        .map((el) => (el.textContent ?? "").replace(/\u00a0/g, " "))
        .join("\n"),
    );

/** Replaces a closure field's text in Monaco: waits for it to replace the text area, so the swap can't land mid-edit. */
async function setClosure(form: Locator, field: string, text: string) {
  const host = form.locator(`.closure-editor-host[data-field="${field}"]`);
  await expect(host).toBeVisible();
  await host.locator(".view-lines").click();
  await form.page().keyboard.press("ControlOrMeta+a");
  await form.page().keyboard.insertText(text);
}

async function apply(page: Page, form: Locator): Promise<void> {
  await form.getByRole("button", { name: "Apply" }).click();
  await expect(form).toHaveCount(0);
  await layoutSettled(page);
}

test("F-305 step 1 UX-41 LA-24 LA-25 LA-26: for each kind, changing a property through the form writes the code of oracle case f305-forms, with only the two schema sync warnings (suffix and times are not in the schema) and one undo step each", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const watch = await watchForCspViolations(page);
  await start(page, "popup-kinds");
  expect(await scripts(page)).toEqual(scriptsOf(START));
  const before = await historyStatus(page);

  await test.step("params: a rename, a changed default and a new param", async () => {
    await openPopupByDoubleClick(page, PARAMS);
    const form = dialog(page, "Edit params");
    await expect(form).toBeVisible();
    await expect(form.locator('[data-field="params.0.name"]')).toHaveValue(
      "greeting",
    );
    await form.locator('[data-field="params.0.name"]').fill("salutation");
    await form.locator('[data-field="params.1.value"]').fill("!");
    await form.getByRole("button", { name: "Add param", exact: true }).click();
    await form.locator('[data-field="params.2.name"]').fill("times");
    await form.locator('[data-field="params.2.type"]').fill("Integer");
    await chooseSegment(
      form.locator('[data-field="params.2.value.mode"]'),
      "Expression",
    );
    await form.locator('[data-field="params.2.value"]').fill("2");
    await apply(page, form);
    const files = await scripts(page);
    expect(files["main.nf"]).toContain("salutation: String = 'Hello, world!'");
    // the read in the workflow followed the rename
    expect(files["main.nf"]).toContain(
      "channel.of(params.salutation, 'Bonjour')",
    );
  });

  await test.step("output: a rename and a new path", async () => {
    await openPopupByDoubleClick(page, OUTPUT);
    const form = dialog(page, "Edit outputs");
    await expect(form).toBeVisible();
    await expect(form).toContainText("Published from greeting_file");
    await form.locator('[data-field="outputs.0.name"]').fill("salutation_file");
    await form.locator('[data-field="outputs.0.path"]').fill("salutations");
    await apply(page, form);
    expect((await scripts(page))["main.nf"]).toContain(
      "salutation_file = greeting_file",
    );
  });

  await test.step("chain: the map closure", async () => {
    await openPopupByDoubleClick(page, CHAIN);
    const form = dialog(page, "Edit operator chain");
    await expect(form).toBeVisible();
    await expect(form.locator('[data-field="steps.0.operator"]')).toHaveValue(
      "map",
    );
    await setClosure(
      form,
      "steps.0.closure",
      "g -> g.toUpperCase() + params.suffix",
    );
    await apply(page, form);
  });

  await test.step("factory: a changed literal and a new one", async () => {
    await openPopupByDoubleClick(page, FACTORY);
    const form = dialog(page, "Edit channel factory");
    await expect(form).toBeVisible();
    await expect(form.locator('[data-field="factory"]')).toHaveValue("of");
    await form.locator('[data-field="arguments.1.value"]').fill("Salut");
    await form
      .getByRole("button", { name: "Add argument", exact: true })
      .click();
    await form.locator('[data-field="arguments.2.value"]').fill("Hola");
    await apply(page, form);
  });

  expect(await scripts(page)).toEqual(scriptsOf(FORMS));
  // documentation suggestions (a param with no schema description) aren't problems. The start schema lacks suffix and
  // the form adds times, so exactly these two schema sync warnings remain (F-602)
  expect(
    (await engineDiagnostics(page))
      .filter((d) => d.severity !== "suggestion")
      .map((d) => [d.code, d.path, d.fix?.title])
      .sort(),
  ).toEqual([
    ["schema-missing-param", "main.nf", "Add `suffix` to nextflow_schema.json"],
    ["schema-missing-param", "main.nf", "Add `times` to nextflow_schema.json"],
  ]);
  const status = await historyStatus(page);
  expect(status.undoCount).toBe(before.undoCount + 4);
  expect(status.undo).toBe("Edit channel factory");
  for (let i = 0; i < 4; i++) await pressUndo(page);
  await expect.poll(() => scripts(page)).toEqual(scriptsOf(START));
  expect((await historyStatus(page)).undoCount).toBe(before.undoCount);
  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
});

test("F-305 step 2 LA-24: the map closure is edited in a Monaco field inside the popup's form", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await start(page, "popup-closure");
  await openPopupByDoubleClick(page, CHAIN);
  const form = dialog(page, "Edit operator chain");
  await expect(form).toBeVisible();
  const field = form.locator('[data-field="steps.0.closure"]');
  await expect(field.locator(".monaco-editor")).toBeVisible();
  await expect(field.locator(".view-lines")).toContainText(
    "g -> g.toUpperCase()",
  );
  await setClosure(form, "steps.0.closure", "g -> g.reverse()");
  await apply(page, form);
  expect((await scripts(page))["main.nf"]).toContain(
    "greetings.map { g -> g.reverse() }",
  );
});

test("F-305 UX-43 UX-44: the Code tab of a chain shows its expression and applies the edited text as written, one undo step", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await start(page, "popup-code-chain");
  const before = await historyStatus(page);
  await openPopupByDoubleClick(page, CHAIN);
  const form = dialog(page, "Edit operator chain");
  await expect(form).toBeVisible();
  await form.getByRole("tab", { name: "Code" }).click();
  await expect(form.locator(".code-tab .monaco-editor")).toBeVisible();
  await expect
    .poll(() => codeOf(form))
    .toBe("greetings.map { g -> g.toUpperCase() }");
  await form.locator(".code-tab .monaco-editor .view-lines").click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText("greetings.map { g -> g.trim() }.view()");
  await expect(form.getByRole("button", { name: "Apply" })).toBeEnabled();
  await apply(page, form);
  expect((await scripts(page))["main.nf"]).toContain(
    "shouted = greetings.map { g -> g.trim() }.view()",
  );
  const status = await historyStatus(page);
  expect(status.undoCount).toBe(before.undoCount + 1);
  expect(status.undo).toBe("Edit operator chain");
  await pressUndo(page);
  await expect.poll(() => scripts(page)).toEqual(scriptsOf(START));
});

test("F-305 UX-32: a refused edit keeps the popup open and says why, and the params note says a rename follows into nextflow_schema.json", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await start(page, "popup-refused");
  await openPopupByDoubleClick(page, PARAMS);
  const form = dialog(page, "Edit params");
  await expect(form).toContainText("nextflow_schema.json");
  // greeting is read by the factory, so removing it is refused naming the file
  await form.getByRole("button", { name: "Remove param greeting" }).click();
  await form.getByRole("button", { name: "Apply" }).click();
  await expect(form.locator(".popup-message")).toContainText(
    "greeting is still read in main.nf",
  );
  await form.getByRole("button", { name: "Cancel" }).click();
  await expect(form).toHaveCount(0);
  expect(await scripts(page)).toEqual(scriptsOf(START));
});
