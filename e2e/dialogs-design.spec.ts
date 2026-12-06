// F-712 end-to-end checks of the dialog frame, New project and the dialog bodies (ADR 0102, 0103, 0107). Values come from tokens.
import { join } from "node:path";
import {
  type Browser,
  expect,
  type Locator,
  type Page,
  type TestInfo,
  test,
} from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { expectNoAxeViolations } from "./a11y.ts";
import { VISUAL_TAG } from "./browsers.ts";
import { canvasReady, expectBaseline, layoutSettled, node } from "./canvas.ts";
import { freshPage, SCHEMES, type Scheme } from "./design.ts";
import { openStoredFixture } from "./history.ts";
import { openPathInUi } from "./markdown.ts";
import { MMD } from "./metro.ts";
import { addStatus, paletteItem } from "./palette-add.ts";
import { openPopupByDoubleClick } from "./popup.ts";
import { problemRow, statusCount } from "./problems.ts";
import {
  confirmDelete,
  createProjectInUi,
  deleteDialog,
  readFile,
  switcher,
} from "./projects.ts";
import { createFromTemplate, openNewProjectDialog } from "./templates.ts";
import { tokenColour } from "./tokens.ts";
import { chooseZip, closeImportReport, writeZip } from "./zips.ts";

const MODULE_START = join(REPO_ROOT, "tools/oracle/cases/f604-start");
const WIDE = { width: 1440, height: 900 } as const;
const NARROW = { width: 1024, height: 700 } as const;

const style = (locator: Locator, property: string): Promise<string> =>
  locator.evaluate(
    (el, p) => getComputedStyle(el).getPropertyValue(p),
    property,
  );

/** The dialog keeps its title and footer fully in view, the body is the only scroller and the dialog itself doesn't scroll. */
async function expectFramed(dialog: Locator): Promise<void> {
  await expect(dialog.getByRole("heading", { level: 2 })).toBeInViewport({
    ratio: 1,
  });
  const buttons = dialog.locator(".dialog-buttons").getByRole("button");
  for (const button of await buttons.all())
    await expect(button).toBeInViewport({ ratio: 1 });
  const body = dialog.locator(".dialog-body").first();
  await body.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await expect(dialog.getByRole("heading", { level: 2 })).toBeInViewport({
    ratio: 1,
  });
  for (const button of await buttons.all())
    await expect(button).toBeInViewport({ ratio: 1 });
  expect(await body.evaluate((el) => getComputedStyle(el).overflowY)).toBe(
    "auto",
  );
  expect(await dialog.evaluate((el) => el.scrollTop)).toBe(0);
  expect(
    await dialog.evaluate((el) => el.scrollHeight - el.clientHeight),
  ).toBeLessThanOrEqual(1);
}

async function openFromSwitcher(page: Page, item: string): Promise<void> {
  await switcher(page).click();
  await page.getByRole("button", { name: item }).click();
}

/** A fresh page with one blank project open. */
async function projectPage(
  browser: Browser,
  testInfo: TestInfo,
  scheme: Scheme,
  viewport: { width: number; height: number },
  name: string,
): Promise<Page> {
  const page = await freshPage(browser, testInfo, scheme, viewport);
  await page.goto("./");
  await expect(switcher(page)).toBeEnabled();
  await createProjectInUi(page, name);
  await canvasReady(page);
  await layoutSettled(page);
  return page;
}

interface Opener {
  readonly title: string | RegExp;
  readonly hint: boolean;
  open(page: Page): Promise<void>;
}

const OPENERS: readonly Opener[] = [
  {
    title: "Rename project",
    hint: false,
    open: (page) => openFromSwitcher(page, "Rename project…"),
  },
  {
    title: /^Delete .+\?$/,
    hint: false,
    open: (page) => openFromSwitcher(page, "Delete project…"),
  },
  {
    title: "Export project",
    hint: false,
    open: (page) =>
      page.getByRole("banner").getByRole("button", { name: "Export" }).click(),
  },
  {
    title: "Add docs publishing",
    hint: false,
    open: (page) => openFromSwitcher(page, "Add docs publishing…"),
  },
  {
    title: "New project",
    hint: true,
    open: async (page) => {
      await openNewProjectDialog(page);
    },
  },
];

for (const scheme of SCHEMES) {
  test(`F-712 step 1 ADR-0103 QA-10 in ${scheme}: every dialog has a bordered head with an h2 and a × that closes it, the body scrolls with the head and footer in view, and the actions sit at the right`, async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    const page = await projectPage(
      browser,
      testInfo,
      scheme,
      WIDE,
      "frame-look",
    );
    for (const opener of OPENERS) {
      await opener.open(page);
      const dialog = page.getByRole("dialog", { name: opener.title });
      await expect(dialog).toBeVisible();
      const label = `${String(opener.title)} (${scheme})`;
      const head = dialog.locator(".dialog-head");
      expect(await style(head, "border-bottom-width"), label).toBe("1px");
      await expect(head.getByRole("heading", { level: 2 })).toBeVisible();
      const close = head.getByRole("button", { name: "Close" });
      await expect(close, label).toHaveClass(/\bicon-btn\b/);
      // opening doesn't focus the ×
      await expect(close, label).not.toBeFocused();
      // the actions are at the right, the hint (where there is one) at the left
      const footer = dialog.locator(".dialog-buttons");
      const box = await dialog.boundingBox();
      const last = await footer.getByRole("button").last().boundingBox();
      expect((box?.x ?? 0) + (box?.width ?? 0) - 40, label).toBeLessThan(
        (last?.x ?? 0) + (last?.width ?? 0),
      );
      if (opener.hint) {
        const hint = await footer.locator(".dialog-hint").boundingBox();
        const first = await footer.getByRole("button").first().boundingBox();
        expect(hint?.x ?? 0, label).toBeLessThan(first?.x ?? 0);
      }
      await expectNoAxeViolations(page, label, { include: "dialog[open]" });
      // the × closes the dialog as Escape does, and focus goes back to where it came from
      await close.click();
      await expect(dialog, label).toBeHidden();
    }
    await page.context().close();
  });
}

test("F-712 step 1 ADR-0102 QA-10: at 1024x700 each dialog keeps its head and footer in view while its body scrolls", async ({
  browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const page = await projectPage(
    browser,
    testInfo,
    "light",
    NARROW,
    "frame-narrow",
  );
  for (const opener of OPENERS) {
    await opener.open(page);
    const dialog = page.getByRole("dialog", { name: opener.title });
    await expect(dialog).toBeVisible();
    await expectFramed(dialog);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  }
  await page.context().close();
});

test("F-712 step 1 QA-10 WCAG-2.4.3: the × of a dialog returns focus to the control that opened it", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.goto("./");
  await expect(switcher(page)).toBeEnabled();
  await createProjectInUi(page, "focus-back");
  await openFromSwitcher(page, "Rename project…");
  const dialog = page.getByRole("dialog", { name: "Rename project" });
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  await expect(switcher(page)).toBeFocused();
});

for (const scheme of SCHEMES) {
  test(`F-712 step 2 UX-60 QA-10 QA-11 in ${scheme}: New project has a 200 px route pane, template cards, form rows, the Create project primary and a footer hint, and no project list`, async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    const page = await freshPage(browser, testInfo, scheme, WIDE);
    await page.goto("./");
    await expect(switcher(page)).toBeEnabled();
    const dialog = await openNewProjectDialog(page);
    await expect(dialog.getByLabel("Name")).toBeFocused();

    const routes = dialog.locator(".new-project-routes");
    expect((await routes.boundingBox())?.width).toBeCloseTo(200, 0);
    expect(await style(routes, "background-color")).toBe(
      await tokenColour(page, "--surface-2"),
    );
    const label = dialog.locator(".form-row > label").first();
    expect((await label.boundingBox())?.width).toBeCloseTo(132, 0);
    expect(
      (
        await dialog
          .getByRole("combobox", { name: "Nextflow version" })
          .boundingBox()
      )?.width,
    ).toBeCloseTo(140, 0);
    await expect(
      dialog.getByRole("button", { name: "Create project" }),
    ).toBeVisible();
    await expect(dialog.getByText("Stored in this browser only")).toBeVisible();
    await expect(dialog.getByText("Projects in this browser")).toHaveCount(0);
    await expect(
      dialog.getByText("Used for the folder and the exported zip"),
    ).toBeVisible();

    // Tab from Name reaches the version, and the arrow keys change the route
    await page.keyboard.press("Tab");
    await expect(
      dialog.getByRole("combobox", { name: "Nextflow version" }),
    ).toBeFocused();
    await dialog.getByRole("radio", { name: "Start blank" }).focus();
    await page.keyboard.press("ArrowDown");
    await expect(
      dialog.getByRole("radio", { name: "From a template" }),
    ).toBeChecked();
    await expect(dialog.getByText("Loading templates…")).toHaveCount(0);

    const selectedRow = dialog.locator(".tree-row", {
      has: page.locator("input:checked"),
    });
    expect(await style(selectedRow, "background-color")).toBe(
      await tokenColour(page, "--accent-subtle"),
    );
    const card = dialog.locator(".card-pick", {
      has: page.locator("input:checked"),
    });
    expect(await style(card, "border-top-color")).toBe(
      await tokenColour(page, "--accent"),
    );
    await expect(
      dialog.getByRole("radio", { name: "Hello world" }),
    ).toBeChecked();
    await expect(card).toContainText("1 process · 5 files");

    for (const route of [
      "Start blank",
      "From a template",
      "Import",
      "Restore backup",
    ]) {
      await dialog.getByRole("radio", { name: route }).check();
      await expect(dialog.getByText("Loading templates…")).toHaveCount(0);
      await expectNoAxeViolations(page, `New project, ${route} (${scheme})`, {
        include: "dialog[open]",
      });
    }
    await page.context().close();
  });
}

test("F-712 step 2 UX-60 IO-04: Restore backup refuses a project zip and points to Import", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const zip = testInfo.outputPath("project.zip");
  writeZip({ "p/main.nf": "workflow {\n}\n" }, zip);
  await page.goto("./");
  await expect(switcher(page)).toBeEnabled();
  const dialog = await openNewProjectDialog(page);
  await dialog.getByRole("radio", { name: "Restore backup" }).check();
  await dialog.getByLabel("Backup file").setInputFiles(zip);
  await expect(dialog.getByRole("alert")).toContainText(
    "This zip isn't an nf-builder backup. Use Import for a project zip.",
  );
});

test("F-712 step 3 UX-61 IO-10 IO-11: Import has a GitHub / Zip file control with the placeholders; a zip with skips shows badges, groups and mono paths, then Back, then Create", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.goto("./");
  await expect(switcher(page)).toBeEnabled();
  const open = await openNewProjectDialog(page);
  await open.getByRole("radio", { name: "Import" }).check();
  await open.getByRole("radio", { name: "GitHub" }).check();
  await expect(open.getByPlaceholder("owner/name or URL")).toBeVisible();
  await expect(open.getByPlaceholder("Default branch")).toBeVisible();
  await open.getByRole("button", { name: "Cancel" }).click();

  const zip = testInfo.outputPath("skips.zip");
  writeZip(
    {
      "skips/main.nf": "workflow {\n}\n",
      "skips/nextflow.config": "process.cpus = 1\n",
      "skips/data/a.fq": "x",
      "skips/data/b.fq": "y",
    },
    zip,
  );
  const dialog = await chooseZip(page, zip);
  await expectNoAxeViolations(page, "New project, review", {
    include: "dialog[open]",
  });
  const summary = dialog.locator(".import-summary");
  await expect(summary.locator(".badge-success")).toHaveText("2 files");
  await expect(summary.locator(".badge-warning")).toHaveText("2 skipped");
  const paths = summary.locator(".import-skipped-paths").first();
  await expect(paths).toContainText("data/a.fq");
  expect(await style(paths, "font-family")).toMatch(/mono|Mono|Menlo|Consolas/);
  await dialog.getByRole("button", { name: "Back" }).click();
  await expect(dialog.getByLabel("Zip file to import")).toBeVisible();
  await dialog.getByRole("button", { name: "Review" }).click();
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(dialog).toBeHidden();
  await closeImportReport(page);
  await expect(switcher(page)).toContainText("skips");
});

/** A project with a hand-edited metro map and a new process, then the Regenerate metro map dialog from the problems panel. */
async function openRegenerate(page: Page): Promise<Locator> {
  await page.goto("./");
  await expect(switcher(page)).toBeEnabled();
  await createFromTemplate(page, "Samplesheet to MultiQC", "rnaseq-lite", {
    metroMap: true,
  });
  await canvasReady(page);
  await layoutSettled(page);
  const generated = (await readFile(page, MMD)) ?? "";
  await page.evaluate(
    (text) =>
      (
        window as unknown as {
          nfBuilderEngine: {
            writeFiles(f: { path: string; text: string }[]): Promise<unknown>;
          };
        }
      ).nfBuilderEngine.writeFiles([{ path: "assets/metro_map.mmd", text }]),
    `${generated}%% my own note\n`,
  );
  await paletteItem(page, "Process").focus();
  await page.keyboard.press("Enter");
  await expect(node(page, "main.nf#/NEW_PROCESS@1")).toBeVisible();
  await expect(addStatus(page)).toBeVisible();
  await layoutSettled(page);
  await statusCount(page, "problems").click();
  await problemRow(page, "metro-out-of-date")
    .getByRole("button", { name: "Regenerate…" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Regenerate metro map" });
  await expect(dialog.locator(".unified-diff")).toBeVisible();
  return dialog;
}

/** f604-start with LEGACY_COUNT's inputs changed, so meta.yml is out of date, then the Update meta.yml from process dialog. */
async function openUpdateMeta(page: Page): Promise<Locator> {
  await openStoredFixture(page, "dialog-meta", MODULE_START);
  await canvasReady(page);
  await layoutSettled(page);
  await openPopupByDoubleClick(page, "main.nf#/legacy_out");
  const popup = page.getByRole("dialog", { name: "Edit process LEGACY_COUNT" });
  await popup.locator('[data-field="inputs.0.components.1.arg"]').fill("fastq");
  await popup.getByRole("button", { name: "Add input", exact: true }).click();
  await popup.locator('[data-field="inputs.1.arg"]').fill("args");
  await popup.getByRole("button", { name: "Apply" }).click();
  await expect(popup).toHaveCount(0);
  await layoutSettled(page);
  await expect
    .poll(() => openPathInUi(page, "modules/local/legacy_count/meta.yml"))
    .toBe("file");
  await page.getByRole("button", { name: "Update from process" }).click();
  const dialog = page.getByRole("dialog", {
    name: "Update meta.yml from process",
  });
  await expect(dialog.locator(".unified-diff")).toBeVisible();
  return dialog;
}

test("F-716 ADR-0107 FI-21 FI-52: Update meta.yml and Regenerate metro map open their unified diff scrolled to the first changed row, whole file kept", async ({
  browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  test.setTimeout(120_000);
  for (const open of [openUpdateMeta, openRegenerate]) {
    const page = await freshPage(browser, testInfo, "light", WIDE);
    const dialog = await open(page);
    const diff = dialog.locator(".unified-diff");
    const first = diff.locator(".diff-add, .diff-del").first();
    await expect(first).toBeVisible();
    const inside = await first.evaluate((row) => {
      const box = row.getBoundingClientRect();
      const region = (
        row.closest(".unified-diff") as HTMLElement
      ).getBoundingClientRect();
      return box.top >= region.top - 1 && box.bottom <= region.bottom + 1;
    });
    expect(inside).toBe(true);
    // the whole file is there: the first numbered row is line 1, though it may be scrolled out of sight
    expect(
      await diff
        .locator(".ln")
        .first()
        .evaluate((el) => el.textContent),
    ).toBe("1");
    if (open === openUpdateMeta)
      expect(await diff.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    await page.context().close();
  }
});

for (const scheme of SCHEMES) {
  test(`F-712 step 4 FI-21 FI-52 QA-10 in ${scheme}: Regenerate metro map and Update meta.yml show a numbered unified diff, added rows on --success-subtle and removed rows on --danger-subtle, and have no axe violations`, async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    test.setTimeout(120_000);
    for (const open of [openRegenerate, openUpdateMeta]) {
      const page = await freshPage(browser, testInfo, scheme, WIDE);
      const dialog = await open(page);
      const diff = dialog.locator(".unified-diff");
      expect(await diff.locator(".ln").count()).toBeGreaterThan(2);
      await expect(diff.locator(".ln").first()).toHaveText(/^\d+$/);
      await expect(dialog.locator(".unified-diff-path")).toHaveText(
        /\.(mmd|yml)$/,
      );
      const add = diff.locator(".diff-add").first();
      const del = diff.locator(".diff-del").first();
      await expect(add).toBeVisible();
      await expect(add).toHaveCSS(
        "background-color",
        await tokenColour(page, "--success-subtle"),
      );
      if ((await del.count()) > 0)
        await expect(del).toHaveCSS(
          "background-color",
          await tokenColour(page, "--danger-subtle"),
        );
      await expectNoAxeViolations(
        page,
        `${await dialog.getByRole("heading", { level: 2 }).textContent()} (${scheme})`,
        {
          include: "dialog[open]",
        },
      );
      await page.context().close();
    }
  });
}

test("F-712 step 5 FI-50 FI-54: Add metro map has a description, a Title from the project, the README option and the Add metro map primary; with the README off README.md is unchanged", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.goto("./");
  await expect(switcher(page)).toBeEnabled();
  await createFromTemplate(page, "Hello world", "metro-add");
  await canvasReady(page);
  await layoutSettled(page);
  const readme = await readFile(page, "README.md");
  await openFromSwitcher(page, "Add metro map…");
  const dialog = page.getByRole("dialog", { name: "Add metro map" });
  await expect(dialog).toContainText(
    "Draws the entry workflow as a metro map with nf-metro",
  );
  await expect(dialog.getByLabel("Title")).toHaveValue("metro-add");
  await expect(
    dialog.getByRole("checkbox", { name: "Show it in the README" }),
  ).toBeChecked();
  await expectNoAxeViolations(page, "Add metro map", {
    include: "dialog[open]",
  });
  await dialog.getByLabel("Title").fill("Greetings");
  await dialog
    .getByRole("checkbox", { name: "Show it in the README" })
    .uncheck();
  await dialog.getByRole("button", { name: "Add metro map" }).click();
  await expect(dialog).toBeHidden();
  expect(await readFile(page, "README.md")).toBe(readme);
  expect(await readFile(page, "assets/metro_map.mmd")).toContain(
    "%%metro title: Greetings",
  );
  expect(await readFile(page, "nextflow.config")).toContain(
    "name = 'Greetings'",
  );
});

test("F-712 step 6 UX-01: Delete project keeps the danger button disabled until the exact name is typed, then deletes", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.goto("./");
  await expect(switcher(page)).toBeEnabled();
  await createProjectInUi(page, "to-delete");
  await openFromSwitcher(page, "Delete project…");
  const dialog = deleteDialog(page);
  await expect(dialog).toContainText("Delete to-delete?");
  const primary = dialog.getByRole("button", { name: "Delete project" });
  await expect(primary).toBeDisabled();
  await dialog.getByLabel("Type the project name to confirm").fill("to-del");
  await expect(primary).toBeDisabled();
  await expectNoAxeViolations(page, "Delete project", {
    include: "dialog[open]",
  });
  await confirmDelete(dialog, "to-delete");
  await expect(dialog).toBeHidden();
  await expect(switcher(page)).toHaveText(/No project/);
});

test(
  "F-712 step 7 @visual: dialogs in light and dark",
  { tag: VISUAL_TAG },
  async ({ browser }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    test.setTimeout(300_000);
    // Collect every mismatch so one CI run yields every -actual.png (ADR 0021).
    const failures: string[] = [];
    const baseline = async (
      page: Page,
      name: string,
      target: Locator,
    ): Promise<void> => {
      // no focus ring and no tooltip in a baseline
      await page.evaluate(() =>
        (document.activeElement as HTMLElement | null)?.blur(),
      );
      await expect(page.getByRole("tooltip")).toHaveCount(0);
      try {
        await expectBaseline(page, testInfo, name, { target });
      } catch (error) {
        failures.push(String(error));
      }
    };
    for (const scheme of SCHEMES) {
      let page = await freshPage(browser, testInfo, scheme, WIDE);
      await page.goto("./");
      await expect(switcher(page)).toBeEnabled();
      let dialog = await openNewProjectDialog(page);
      await dialog.getByRole("radio", { name: "From a template" }).check();
      await expect(dialog.getByText("Loading templates…")).toHaveCount(0);
      await baseline(page, `dialog-new-project-template-${scheme}.png`, dialog);

      await dialog.getByRole("radio", { name: "Import" }).check();
      await baseline(page, `dialog-new-project-import-${scheme}.png`, dialog);
      await dialog.getByRole("button", { name: "Cancel" }).click();

      const zip = testInfo.outputPath(`visual-${scheme}.zip`);
      writeZip(
        {
          "visual/main.nf": "workflow {\n}\n",
          "visual/nextflow.config": "process.cpus = 1\n",
          "visual/data/a.fq": "x",
          "visual/data/b.fq": "y",
        },
        zip,
      );
      dialog = await chooseZip(page, zip);
      await baseline(page, `dialog-new-project-review-${scheme}.png`, dialog);
      await page.context().close();

      page = await freshPage(browser, testInfo, scheme, WIDE);
      await page.goto("./");
      await expect(switcher(page)).toBeEnabled();
      await createFromTemplate(page, "Hello world", "rnaseq-lite");
      await canvasReady(page);
      await layoutSettled(page);
      await openFromSwitcher(page, "Delete project…");
      const del = deleteDialog(page);
      await del
        .getByLabel("Type the project name to confirm")
        .fill("rnaseq-li");
      await baseline(page, `dialog-delete-${scheme}.png`, del);
      await page.keyboard.press("Escape");
      await openFromSwitcher(page, "Add docs publishing…");
      await baseline(
        page,
        `dialog-add-docs-${scheme}.png`,
        page.getByRole("dialog", { name: "Add docs publishing" }),
      );
      await page.keyboard.press("Escape");
      await openFromSwitcher(page, "Add metro map…");
      const metro = page.getByRole("dialog", { name: "Add metro map" });
      await expect(
        metro.getByRole("button", { name: "Add metro map" }),
      ).toBeEnabled();
      await baseline(page, `dialog-add-metro-${scheme}.png`, metro);
      await page.keyboard.press("Escape");
      await openFromSwitcher(page, "Rename project…");
      await baseline(
        page,
        `dialog-rename-${scheme}.png`,
        page.getByRole("dialog", { name: "Rename project" }),
      );
      await page.context().close();

      page = await freshPage(browser, testInfo, scheme, WIDE);
      const update = await openUpdateMeta(page);
      await baseline(page, `dialog-update-meta-yml-${scheme}.png`, update);
      await page.context().close();

      page = await freshPage(browser, testInfo, scheme, WIDE);
      const regenerate = await openRegenerate(page);
      await baseline(page, `dialog-regenerate-metro-${scheme}.png`, regenerate);
      await page.context().close();
    }
    expect(failures, failures.join("\n")).toEqual([]);
  },
);
