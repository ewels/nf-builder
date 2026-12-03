// The Configure forms for a record, a function and an include (F-323), opened from the Edit button of a file's
// Declarations list. The start tree and the result are oracle cases (f323-forms-start, f323-forms).
import { join } from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { watchForCspViolations } from "./csp.ts";
import { readProject } from "./engine.ts";
import { currentFiles, historyStatus, openStoredFixture } from "./history.ts";
import { engineDiagnostics } from "./problems.ts";

const CASES = join(REPO_ROOT, "tools/oracle/cases");
const START = join(CASES, "f323-forms-start");
const FORMS = join(CASES, "f323-forms");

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
}

/** Shows a file's tab, with its Declarations list in the details pane. */
async function showFile(page: Page, path: string): Promise<void> {
  await page.evaluate(
    (p) =>
      (
        window as unknown as {
          nfBuilderWorkspace: { openFile(path: string): Promise<void> };
        }
      ).nfBuilderWorkspace.openFile(p),
    path,
  );
  await expect(page.locator(".details-name")).toHaveText(path);
}

const edit = (page: Page, what: string): Locator =>
  page.getByRole("button", { name: `Edit ${what}`, exact: true });

async function apply(form: Locator): Promise<void> {
  await form.getByRole("button", { name: "Apply" }).click();
  await expect(form).toHaveCount(0);
}

const undo = (page: Page): Locator =>
  page.getByRole("button", { name: "Undo", exact: true });

/** The Code tab's text, from the editor's rendered lines in order. */
const codeOf = (form: Locator): Promise<string> =>
  form
    .locator(".code-tab .monaco-editor .view-lines .view-line")
    .evaluateAll((els) =>
      (els as HTMLElement[])
        .sort((a, b) => parseFloat(a.style.top) - parseFloat(b.style.top))
        .map((el) => (el.textContent ?? "").replace(/ /g, " "))
        .join("\n"),
    );

test("F-323 step 1 UX-41 FI-31: a record edited from its Declarations row (field added, one renamed, a type changed) writes f323-forms' record, no lint-level problems", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const watch = await watchForCspViolations(page);
  await start(page, "declaration-record");
  await showFile(page, "lib/samples.nf");
  await edit(page, "record Sample").click();
  const form = dialog(page, "Edit record Sample");
  await expect(form).toBeVisible();
  await expect(form).toContainText(
    "Renaming a field doesn't change the code that reads it.",
  );
  await form.locator('[data-field="fields.0.name"]').fill("name");
  await form.locator('[data-field="fields.1.type"]').fill("Kind?");
  await form.getByRole("button", { name: "Add field", exact: true }).click();
  await form.locator('[data-field="fields.2.name"]').fill("lanes");
  await form.locator('[data-field="fields.2.type"]').fill("Integer");
  await apply(form);
  const files = await scripts(page);
  expect(files["lib/samples.nf"]).toContain(
    "record Sample {\n    name: String\n    kind: Kind?\n    lanes: Integer\n}",
  );
  // the untyped read `sample.id` is left as it is, and lint doesn't report it
  expect(files["lib/report.nf"]).toBe(scriptsOf(START)["lib/report.nf"]);
  expect(
    (await engineDiagnostics(page)).filter((d) => d.severity !== "suggestion"),
  ).toEqual([]);
  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
});

test("F-323 step 2 UX-41: a function's new parameter, type, return type and body; the caller gets `null`", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await start(page, "declaration-function");
  await showFile(page, "lib/samples.nf");
  await edit(page, "function greet").click();
  const form = dialog(page, "Edit function greet");
  await expect(form).toBeVisible();
  await expect(form.locator('[data-field="parameters.0.name"]')).toHaveValue(
    "name",
  );
  await form.locator('[data-field="parameters.0.type"]').fill("String?");
  await form
    .getByRole("button", { name: "Add parameter", exact: true })
    .click();
  await form.locator('[data-field="parameters.1.name"]').fill("excited");
  await form.locator('[data-field="parameters.1.type"]').fill("Boolean?");
  await form.locator('[data-field="returnType"]').fill("String?");
  await form
    .locator('[data-field="body"]')
    .fill('excited ? "Hello, ${name}!" : "Hello, ${name}."');
  await apply(form);
  const files = await scripts(page);
  expect(files["lib/samples.nf"]).toContain(
    'def greet(name: String?, excited: Boolean?) -> String? {\n    excited ? "Hello, ${name}!" : "Hello, ${name}."\n}',
  );
  expect(files["lib/report.nf"]).toContain("greet(sample.id, null)");
});

test("F-323 step 3 UX-41: an alias change renames its use; an entry added and an unused one removed; removing Kind (used) is refused with the popup open; after steps 1 to 3 the .nf files equal f323-forms with no problems", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await start(page, "declaration-forms");
  const before = await historyStatus(page);
  await showFile(page, "lib/samples.nf");
  await edit(page, "record Sample").click();
  let form = dialog(page, "Edit record Sample");
  await form.locator('[data-field="fields.0.name"]').fill("name");
  await form.locator('[data-field="fields.1.type"]').fill("Kind?");
  await form.getByRole("button", { name: "Add field", exact: true }).click();
  await form.locator('[data-field="fields.2.name"]').fill("lanes");
  await form.locator('[data-field="fields.2.type"]').fill("Integer");
  await apply(form);
  await edit(page, "function greet").click();
  form = dialog(page, "Edit function greet");
  await form.locator('[data-field="parameters.0.type"]').fill("String?");
  await form
    .getByRole("button", { name: "Add parameter", exact: true })
    .click();
  await form.locator('[data-field="parameters.1.name"]').fill("excited");
  await form.locator('[data-field="parameters.1.type"]').fill("Boolean?");
  await form.locator('[data-field="returnType"]').fill("String?");
  await form
    .locator('[data-field="body"]')
    .fill('excited ? "Hello, ${name}!" : "Hello, ${name}."');
  await apply(form);

  await showFile(page, "lib/report.nf");
  await edit(page, "include greet, shout as loud, Sample, Kind").click();
  form = dialog(page, "Edit include");
  await expect(form).toBeVisible();
  // Kind is read by the workflow, so removing it is refused and the popup stays open
  await form.getByRole("button", { name: "Remove entry Kind" }).click();
  await form.getByRole("button", { name: "Apply" }).click();
  await expect(form.locator(".popup-message")).toContainText(
    "Kind is still used on line",
  );
  await form.getByRole("button", { name: "Cancel" }).click();
  await expect(form).toHaveCount(0);

  await edit(page, "include greet, shout as loud, Sample, Kind").click();
  form = dialog(page, "Edit include");
  await form.locator('[data-field="entries.1.alias"]').fill("yell");
  await form.getByRole("button", { name: "Remove entry Sample" }).click();
  await form.getByRole("button", { name: "Add entry", exact: true }).click();
  await form.locator('[data-field="entries.3.name"]').fill("whisper");
  await apply(form);

  expect(await scripts(page)).toEqual(scriptsOf(FORMS));
  expect(
    (await engineDiagnostics(page)).filter((d) => d.severity !== "suggestion"),
  ).toEqual([]);
  const status = await historyStatus(page);
  expect(status.undoCount).toBe(before.undoCount + 3);
  expect(status.undo).toBe("Edit include");
});

test("F-323 step 4 AR-21 UX-43 FI-31: each edit is one undo step; the Code tab applies text for a record, a function and an include; read-only renders no Edit button", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await start(page, "declaration-code");
  const before = await historyStatus(page);
  await showFile(page, "lib/samples.nf");

  // a record: the Code tab shows its text, and the edited text is applied as written
  await edit(page, "record Sample").click();
  let form = dialog(page, "Edit record Sample");
  await form.getByRole("tab", { name: "Code" }).click();
  await expect(form.locator(".code-tab .monaco-editor")).toBeVisible();
  await expect
    .poll(() => codeOf(form))
    .toBe("record Sample {\n    id: String\n    kind: Kind\n}");
  await form.locator(".code-tab .monaco-editor .view-lines").click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText("record Sample { id: String }");
  await expect(form.getByRole("button", { name: "Apply" })).toBeEnabled();
  await apply(form);
  expect((await scripts(page))["lib/samples.nf"]).toContain(
    "record Sample { id: String }",
  );
  expect((await historyStatus(page)).undo).toBe("Edit record Sample");

  // a function: the form's change shows in the Code tab before Apply
  await edit(page, "function shout").click();
  form = dialog(page, "Edit function shout");
  await form.locator('[data-field="returnType"]').fill("String?");
  await form.getByRole("tab", { name: "Code" }).click();
  await expect(form.locator(".code-tab .monaco-editor")).toBeVisible();
  await expect
    .poll(() => codeOf(form))
    .toContain("def shout(text: String) -> String? {");
  await apply(form);
  expect((await historyStatus(page)).undo).toBe("Edit function shout");

  // an include: the Code tab's text is applied as written
  await showFile(page, "lib/report.nf");
  await edit(page, "include greet, shout as loud, Sample, Kind").click();
  form = dialog(page, "Edit include");
  await form.getByRole("tab", { name: "Code" }).click();
  await expect(form.locator(".code-tab .monaco-editor")).toBeVisible();
  await expect
    .poll(() => codeOf(form))
    .toBe(
      "include { greet ; shout as loud ; Sample ; Kind } from './samples.nf'",
    );
  await form.locator(".code-tab .monaco-editor .view-lines").click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText(
    "include { greet ; shout as loud ; Sample ; Kind ; whisper } from './samples.nf'",
  );
  await expect(form.getByRole("button", { name: "Apply" })).toBeEnabled();
  await apply(form);
  expect((await scripts(page))["lib/report.nf"]).toContain("Kind ; whisper");
  expect((await historyStatus(page)).undo).toBe("Edit include");

  // each edit was one undo step
  expect((await historyStatus(page)).undoCount).toBe(before.undoCount + 3);
  for (let i = 0; i < 3; i++) await undo(page).click();
  await expect.poll(() => scripts(page)).toEqual(scriptsOf(START));

  // read-only: no Edit button
  await page.setViewportSize({ width: 1000, height: 768 });
  await expect(
    page
      .locator(".details-outline-row")
      .filter({ hasText: "greet, shout as loud, Sample, Kind" }),
  ).toBeVisible();
  await expect(
    edit(page, "include greet, shout as loud, Sample, Kind"),
  ).toHaveCount(0);
});
