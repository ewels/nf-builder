// F-709 end-to-end checks of the forms and overlays redesign (ADR 0098, ADR 0102). Values come from tokens.
import { join } from "node:path";
import {
  type Browser,
  expect,
  type Page,
  type TestInfo,
  test,
} from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { contrastViolations } from "./a11y.ts";
import { VISUAL_TAG } from "./browsers.ts";
import {
  canvasReady,
  expectBaseline,
  layoutSettled,
  NODE,
  node,
  openFixture,
  openProject,
  selectNode,
} from "./canvas.ts";
import { editor, radio } from "./code-view.ts";
import { F601_FORMS_AFTER, openConfigPage } from "./config.ts";
import {
  expectDialogLook,
  freshPage,
  openSchemaForm,
  overflowingText,
  SCHEMA_START,
  SCHEMES,
  type Scheme,
  style,
  tokenShadow,
} from "./design.ts";
import { readProject } from "./engine.ts";
import { expandPath, showFiles, treeRow } from "./files.ts";
import { openStoredFixture } from "./history.ts";
import { SIDECAR } from "./layout.ts";
import { openF605, openPathInUi, preview } from "./markdown.ts";
import {
  CONFIGURE_START,
  GREET_NODE,
  hoverWord,
  openCodeTab,
  openPopupByDoubleClick,
  popup,
} from "./popup.ts";
import { statusCount } from "./problems.ts";
import { appStarted, createProjectInUi, switcher } from "./projects.ts";
import { openNewProjectDialog } from "./templates.ts";
import { tokenColour } from "./tokens.ts";

async function openThemed(page: Page, scheme: Scheme): Promise<void> {
  await page.emulateMedia({ colorScheme: scheme });
  await page.goto("./");
  await openFixture(page);
  await canvasReady(page);
  await layoutSettled(page);
}

/** A layer token as a number, e.g. `--z-popover` as "100". */
const layer = (page: Page, name: string): Promise<string> =>
  page.evaluate(
    (n) =>
      getComputedStyle(document.documentElement).getPropertyValue(n).trim(),
    name,
  );

const raiseToast = (
  page: Page,
  text: string,
  action?: string,
): Promise<string> =>
  page.evaluate(
    ([t, a]) =>
      (
        window as unknown as {
          nfBuilderToast: (x: {
            text: string;
            action?: { label: string; run: () => void };
          }) => string;
        }
      ).nfBuilderToast({
        text: t as string,
        action: a ? { label: a, run: () => undefined } : undefined,
      }),
    [text, action],
  );

test("F-709 step 2 ADR-0098: the page defines no --color-* alias", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.goto("./");
  for (const name of ["--color-text", "--color-accent", "--color-header"])
    expect(await layer(page, name)).toBe("");
});

for (const scheme of SCHEMES) {
  test(`F-709 step 3 UX-05 QA-10: menus, toasts, tooltips and dialogs use the design's elevation and layers in ${scheme}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await openThemed(page, scheme);

    // node context menu
    await selectNode(page, NODE.wc);
    await node(page, NODE.wc).focus();
    await page.keyboard.press("Shift+F10");
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    await expect(menu).toHaveCSS(
      "box-shadow",
      await tokenShadow(page, "--shadow-3"),
    );
    await expect(menu).toHaveCSS("border-radius", "6px");
    await expect(menu).toHaveCSS("z-index", await layer(page, "--z-popover"));
    const items = menu.getByRole("menuitem");
    expect(
      await items
        .first()
        .boundingBox()
        .then((b) => b?.height),
    ).toBe(28);
    await page.keyboard.press("ArrowDown");
    const active = menu.locator(".context-menu-item:focus");
    await expect(active).toHaveCSS(
      "background-color",
      await tokenColour(page, "--selection-subtle"),
    );
    await page.keyboard.press("Escape");

    // IconButton tooltip
    const fit = page
      .locator(".react-flow__controls")
      .getByRole("button", { name: "Fit view", exact: true });
    await fit.focus();
    const tooltip = page.getByRole("tooltip");
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toHaveCSS(
      "box-shadow",
      await tokenShadow(page, "--shadow-2"),
    );
    await expect(tooltip).toHaveCSS(
      "z-index",
      await layer(page, "--z-tooltip"),
    );
    await page.keyboard.press("Escape");

    // toast
    await raiseToast(page, "Elevation check");
    const toast = page
      .locator("[data-toast]")
      .filter({ hasText: "Elevation check" });
    await expect(toast).toBeVisible();
    await expect(toast).toHaveCSS(
      "box-shadow",
      await tokenShadow(page, "--shadow-3"),
    );
    await expect(toast).toHaveCSS("border-radius", "6px");
    const box = await toast.boundingBox();
    expect(box?.width).toBeLessThanOrEqual(420);
    await expect(page.locator(".toast-region")).toHaveCSS(
      "z-index",
      await layer(page, "--z-toast"),
    );
    await toast.getByRole("button", { name: "Dismiss" }).click();

    // the action reads the accent colour
    await raiseToast(page, "With an action", "Open");
    const action = page
      .locator("[data-toast]")
      .filter({ hasText: "With an action" })
      .getByRole("button", { name: "Open" });
    await expect(action).toHaveCSS(
      "color",
      await tokenColour(page, "--accent"),
    );
  });

  test(`F-709 step 3 UX-05 QA-10: a toast raised over an open dialog is above it, and the dialog takes the highest shadow in ${scheme}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("./");
    await createProjectInUi(page, "layers");
    await canvasReady(page);
    await switcher(page).click();
    await page.getByRole("button", { name: "Rename project…" }).click();
    const dialog = page.getByRole("dialog", { name: "Rename project" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveCSS(
      "box-shadow",
      await tokenShadow(page, "--shadow-4"),
    );
    expect(await style(dialog, "border-radius")).toBe("10px");
    await raiseToast(page, "Above the dialog");
    const toast = page
      .locator("[data-toast]")
      .filter({ hasText: "Above the dialog" });
    await expect(toast).toBeVisible();
    const topmost = await toast.evaluate((el) => {
      const b = el.getBoundingClientRect();
      return el.contains(
        document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2),
      );
    });
    expect(topmost).toBe(true);
  });
}

for (const scheme of SCHEMES) {
  test(`F-709 step 1 UX-60 QA-10: the welcome screen and the New project dialog follow the design in ${scheme}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("./");
    const colour = (name: string) => tokenColour(page, name);
    const welcome = page.locator(".welcome");
    await expect(welcome).toBeVisible();
    await expect(welcome.getByRole("heading", { level: 2 })).toHaveCSS(
      "font-size",
      "28px",
    );
    // F-714: the three starts are cards (--surface, --border), not buttons
    for (const name of ["New project", "From template", "Import"]) {
      const card = welcome.locator(".welcome-card").filter({
        has: page.getByRole("button", { name, exact: true }),
      });
      await expect(card).toHaveCSS(
        "background-color",
        await colour("--surface"),
      );
      await expect(card).toHaveCSS(
        "border-top-color",
        await colour("--border"),
      );
    }
    expect(await contrastViolations(page)).toEqual([]);

    await createProjectInUi(page, "welcome-row");
    await page.goto("./");
    const dialog = await openNewProjectDialog(page);
    await expectDialogLook(dialog, page);
    const name = dialog.getByLabel("Name");
    expect(await name.evaluate((el) => el.getBoundingClientRect().height)).toBe(
      32,
    );
    // the Name field has the focus on open
    await name.evaluate((el) => (el as HTMLElement).blur());
    await expect(name).toHaveCSS(
      "border-top-color",
      await colour("--border-strong"),
    );
    await name.focus();
    await expect(name).toHaveCSS("border-top-color", await colour("--focus"));
    expect(await style(name, "box-shadow")).toContain(await colour("--focus"));
    for (const route of ["Start blank", "From a template", "Import"]) {
      await dialog.getByRole("radio", { name: route }).check();
      for (const radio of await dialog.locator(".choice-input").all())
        await expect(radio).toHaveCSS("accent-color", await colour("--accent"));
      expect(await overflowingText(dialog)).toEqual([]);
      expect(await contrastViolations(page, "dialog[open]")).toEqual([]);
    }
    await dialog.getByRole("radio", { name: "Start blank" }).check();
    await expect(dialog.getByRole("link", { name: "About nf-docs" })).toHaveCSS(
      "color",
      await colour("--accent"),
    );
  });
}

const LEGACY_START = join(REPO_ROOT, "tools/oracle/cases/f306-start");

for (const scheme of SCHEMES) {
  test(`F-709 step 1 UX-40 UX-41 QA-10: the edit popup follows the design in ${scheme}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await page.emulateMedia({ colorScheme: scheme });
    const colour = (name: string) => tokenColour(page, name);
    await openStoredFixture(page, "popup-design", CONFIGURE_START);
    await openPopupByDoubleClick(page, GREET_NODE);
    const dialog = popup(page);
    await expect(dialog).toBeVisible();
    expect((await dialog.boundingBox())?.width).toBe(720);
    await expectDialogLook(dialog, page);
    const selected = dialog.getByRole("tab", { selected: true });
    await expect(selected).toHaveCSS("border-bottom-width", "2px");
    await expect(selected).toHaveCSS(
      "border-bottom-color",
      await colour("--accent"),
    );
    // ADR 0103: sections are plain, with an h3 head and no border
    const inputsSection = dialog.locator(".popup-section", {
      has: page.getByRole("heading", { name: "Inputs", level: 3 }),
    });
    await expect(inputsSection).toHaveCSS("border-top-width", "0px");
    const add = dialog.getByRole("button", { name: "Add input", exact: true });
    await expect(add).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(add).toHaveCSS("color", await colour("--accent"));
    const apply = dialog.getByRole("button", { name: "Apply", exact: true });
    await add.click();
    await expect(apply).toBeEnabled();
    await expect(apply).toHaveCSS("background-color", await colour("--accent"));
    expect(await overflowingText(dialog)).toEqual([]);
    expect(await contrastViolations(page, "dialog[open]")).toEqual([]);
    await openCodeTab(page);
    const lines = dialog.locator(".view-lines").first();
    await expect(lines).toHaveCSS("font-size", "12.5px");
    await expect(lines.locator(".view-line").first()).toHaveCSS(
      "line-height",
      "20px",
    );
    expect(await style(lines, "font-family")).toMatch(/^"?JetBrains Mono/);
  });

  test(`F-709 step 1 UX-41 QA-10: the legacy process popup follows the design in ${scheme}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await page.emulateMedia({ colorScheme: scheme });
    await openStoredFixture(page, "popup-legacy-design", LEGACY_START);
    await openPopupByDoubleClick(page, "main.nf#/legacy_out");
    const dialog = page.getByRole("dialog", {
      name: "Edit process LEGACY_COUNT",
    });
    await expect(dialog).toBeVisible();
    expect((await dialog.boundingBox())?.width).toBe(720);
    await expectDialogLook(dialog, page);
    expect(await overflowingText(dialog)).toEqual([]);
    expect(await contrastViolations(page, "dialog[open]")).toEqual([]);
  });
}

const TEMPLATE = join(
  REPO_ROOT,
  "packages/lang-2610/templates/samplesheet-multiqc",
);
const MODULE_START = join(REPO_ROOT, "tools/oracle/cases/f604-start");

/** Every card in `scope` has a 6 px radius and the standard border; text fields are 32 px; nothing is clipped. */
async function expectFormLook(
  page: Page,
  scope: ReturnType<Page["locator"]>,
  card: string,
): Promise<void> {
  const first = scope.locator(card).first();
  await expect(first).toBeVisible();
  await expect(first).toHaveCSS("border-radius", "6px");
  await expect(first).toHaveCSS(
    "border-top-color",
    await tokenColour(page, "--border"),
  );
  const heights = await scope
    .locator('input[type="text"]:visible')
    .evaluateAll((els) =>
      els.map((e) => Math.round(e.getBoundingClientRect().height)),
    );
  for (const h of heights) expect(h).toBe(32);
  expect(await overflowingText(scope)).toEqual([]);
}

for (const scheme of SCHEMES) {
  test(`F-709 step 1 QA-10: the schema builder, meta.yml and config forms follow the design in ${scheme}`, async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    // each form gets a fresh browser context, so no project from the one before is open
    const fresh = () => freshPage(browser, testInfo, scheme);
    let page = await fresh();

    // params schema, then the samplesheet schema of the template
    const schema = await openSchemaForm(page, "forms-schema");
    await expectFormLook(page, schema, ".schema-group");
    await expect(
      schema.getByRole("button", { name: /^More for / }).first(),
    ).toBeVisible();
    expect(
      await contrastViolations(page, '[data-schema-state="ready"]'),
    ).toEqual([]);

    page = await fresh();
    await page.goto("./");
    await openProject(page, readProject(TEMPLATE));
    await canvasReady(page);
    await layoutSettled(page);
    await showFiles(page);
    await expandPath(page, "assets/schema_input.json");
    await treeRow(page, "assets/schema_input.json").click();
    const sheet = page.locator('[data-schema-state="ready"]');
    await expect(sheet).toBeVisible();
    // the form is a lazy chunk: wait past its Suspense fallback
    await expect(sheet.getByText("Loading the form…")).toHaveCount(0);
    await expect(sheet.locator("[data-param]").first()).toBeVisible();
    await expectFormLook(page, sheet, ".schema-group");
    expect(
      await contrastViolations(page, '[data-schema-state="ready"]'),
    ).toEqual([]);

    // meta.yml
    page = await fresh();
    await page.goto("./");
    await openProject(page, readProject(MODULE_START));
    await canvasReady(page);
    await layoutSettled(page);
    await expect
      .poll(() => openPathInUi(page, "modules/local/legacy_count/meta.yml"))
      .toBe("file");
    const meta = page.locator('[data-spec-state="ready"]');
    await expect(meta).toBeVisible();
    await expect(
      meta.getByRole("button", { name: "Update from process" }),
    ).toHaveClass(/\bbtn\b/);
    expect(await overflowingText(meta)).toEqual([]);
    expect(await contrastViolations(page, '[data-spec-state="ready"]')).toEqual(
      [],
    );

    // config
    page = await fresh();
    await page.goto("./");
    await openConfigPage(page, F601_FORMS_AFTER);
    const config = page.locator('[data-config-state="ready"]');
    await expectFormLook(page, config, ".config-card.is-card");
    expect(
      await contrastViolations(page, '[data-config-state="ready"]'),
    ).toEqual([]);
  });
}

for (const scheme of SCHEMES) {
  test(`F-709 step 1 QA-10: code, split and preview views use the editor font and token-styled widgets in ${scheme}`, async ({
    page: first,
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    let page = first;
    await page.emulateMedia({ colorScheme: scheme });
    await openStoredFixture(page, "code-views", TEMPLATE);
    await canvasReady(page);
    await radio(page, "Code").click();
    const lines = page.locator(".monaco-editor .view-lines").first();
    await expect(lines).toBeVisible();
    await expect(lines).toHaveCSS("font-size", "12.5px");
    await expect(lines.locator(".view-line").first()).toHaveCSS(
      "line-height",
      "20px",
    );
    expect(await style(lines, "font-family")).toMatch(/^"?JetBrains Mono/);

    // the hover and the suggest widgets: the design's elevation and 6 px radius
    const hover = await hoverWord(page, editor(page), "flatMap");
    await expect(hover).toBeVisible();
    await expect(hover).toHaveCSS(
      "box-shadow",
      await tokenShadow(page, "--shadow-3"),
    );
    await expect(hover).toHaveCSS("border-radius", "6px");
    // no completion provider is registered, so there is no suggest widget to open; its rule is covered by code.css
    await page.mouse.move(0, 0);

    // split: the pane's status line is 26 px (the file-name strip is gone, F-717)
    await radio(page, "Split").click();
    await expect(page.locator(".code-status")).toHaveCSS("height", "26px");

    // Markdown preview: links read the accent; the page outside the editor has no contrast violation
    page = await freshPage(browser, testInfo, scheme);
    await page.goto("./");
    await openF605(page);
    await page.getByRole("tab").first().waitFor();
    await canvasReady(page);
    await layoutSettled(page);
    await expect.poll(() => openPathInUi(page, "README.md")).toBe("file");
    await expect(preview(page)).toHaveAttribute("data-preview-state", "ready");
    await expect(
      preview(page).getByRole("heading", { name: "Library example" }),
    ).toBeVisible();
    const link = preview(page).locator("a[href]").first();
    await expect(link).toBeVisible();
    await expect(link).toHaveCSS("color", await tokenColour(page, "--accent"));
    expect(await contrastViolations(page, ".markdown-preview")).toEqual([]);
  });
}

const projectDialog = (page: Page, name: string) =>
  page.getByRole("dialog", { name, exact: true });

async function openFromSwitcher(page: Page, item: string): Promise<void> {
  await switcher(page).click();
  await page.getByRole("button", { name: item }).click();
}

for (const scheme of SCHEMES) {
  test(`F-709 step 1 QA-10: dialogs follow the design in ${scheme}`, async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    const fresh = () => freshPage(browser, testInfo, scheme);
    let page = await fresh();
    await page.goto("./");
    await createProjectInUi(page, "dialog-look");
    await canvasReady(page);
    await layoutSettled(page);

    const cases: [string, string, string][] = [
      ["Rename project…", "Rename project", "btn-primary"],
      ["Delete project…", "Delete dialog-look?", "btn-danger"],
    ];
    for (const [item, title, variant] of cases) {
      await openFromSwitcher(page, item);
      const dialog = projectDialog(page, title);
      await expect(dialog).toBeVisible();
      await expectDialogLook(dialog, page);
      const last = dialog.locator(".dialog-buttons").getByRole("button").last();
      await expect(last).toHaveClass(new RegExp(`\\b${variant}\\b`));
      if (variant === "btn-danger")
        await expect(last).toHaveCSS(
          "background-color",
          await tokenColour(page, "--danger"),
        );
      await dialog
        .locator(".dialog-buttons")
        .getByRole("button")
        .first()
        .focus();
      // a key press makes the focus a keyboard one, which shows the ring
      await page.keyboard.press("Tab");
      await page.keyboard.press("Shift+Tab");
      expect(
        await style(
          dialog.locator(".dialog-buttons").getByRole("button").first(),
          "box-shadow",
        ),
      ).toBe(await tokenShadow(page, "--focus-ring"));
      expect(await overflowingText(dialog)).toEqual([]);
      expect(await contrastViolations(page, "dialog[open]")).toEqual([]);
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    }

    // Update meta.yml from process
    page = await fresh();
    await openStoredFixture(page, "dialog-meta", MODULE_START);
    await canvasReady(page);
    await layoutSettled(page);
    await expect
      .poll(() => openPathInUi(page, "modules/local/legacy_count/meta.yml"))
      .toBe("file");
    await page.getByRole("button", { name: "Update from process" }).click();
    const update = page.getByRole("dialog", {
      name: "Update meta.yml from process",
    });
    await expect(update).toBeVisible();
    await expectDialogLook(update, page);
    expect(await overflowingText(update)).toEqual([]);
  });
}

for (const scheme of SCHEMES) {
  test(`F-709 step 1 QA-10: empty, loading and error states follow the design in ${scheme}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    // templates held back: a loading status with a spinner that is static under reduced motion
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/templates*", async (route) => {
      await held;
      await route.continue();
    });
    await page.goto("./");
    const dialog = await openNewProjectDialog(page);
    await dialog.getByRole("radio", { name: "From a template" }).check();
    const loading = dialog.locator(".state-loading");
    await expect(loading).toBeVisible();
    await expect(loading).toHaveAttribute("role", "status");
    await expect(loading.locator(".spinner")).toHaveCSS(
      "animation-name",
      "none",
    );
    expect(await contrastViolations(page, "dialog[open]")).toEqual([]);
    release();
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });

  test(`F-709 step 1 QA-10: a failed templates request shows an error state in ${scheme}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await page.emulateMedia({ colorScheme: scheme });
    await page.route("**/templates*", (route) => route.abort());
    await page.goto("./");
    const dialog = await openNewProjectDialog(page);
    await dialog.getByRole("radio", { name: "From a template" }).check();
    const failed = dialog.locator(".state-error");
    await expect(failed).toBeVisible();
    await expect(failed).toHaveAttribute("role", "alert");
    expect(await contrastViolations(page, "dialog[open]")).toEqual([]);
  });

  test(`F-709 step 1 QA-10: No workflow open and the empty problems panel are empty states in ${scheme}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("./");
    await createProjectInUi(page, "empty-problems");
    await canvasReady(page);
    await statusCount(page, "problems").click();
    // the blank workflow's own empty state is one too (F-714): pick the problems panel's
    const empty = page.locator(".state-empty", { hasText: "No problems" });
    await expect(empty).toBeVisible();
    await expect(empty.locator(".state-title")).toHaveText("No problems");
    expect(await contrastViolations(page, ".state-empty")).toEqual([]);
  });

  test(`F-709 step 1 QA-10: a project with no workflow shows the No workflow open empty state in ${scheme}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("./");
    await openProject(page, [{ path: "README.md", text: "# Docs\n" }]);
    const empty = page.locator(".canvas-area .state-empty");
    await expect(empty).toBeVisible();
    await expect(empty.locator(".state-title")).toHaveText("No workflow open");
    expect(await contrastViolations(page, ".canvas-area .state-empty")).toEqual(
      [],
    );
  });
}

const PLUGIN_CONFIG = "plugins {\n    id 'nf-schema@3.1.0'\n}\n";

/** The selectors of the visible elements whose boxes overlap those of `against`, from page geometry. */
const overlapping = (
  page: Page,
  items: string,
  against: string,
): Promise<string[]> =>
  page.evaluate(
    ([a, b]) => {
      const visible = (sel: string): DOMRect[] =>
        [...document.querySelectorAll(sel)]
          .map((e) => e.getBoundingClientRect())
          .filter((r) => r.width > 0 && r.height > 0);
      const hit = (x: DOMRect, y: DOMRect) =>
        x.left < y.right &&
        y.left < x.right &&
        x.top < y.bottom &&
        y.top < x.bottom;
      const others = visible(b as string);
      return visible(a as string)
        .filter((x) => others.some((y) => hit(x, y)))
        .map(() => a as string);
    },
    [items, against],
  );

test("F-709 UX-26 QA-10: after Fit view the floating overlays cover no node; notices and the attribution stay clear on narrow panes", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.goto("./");
  await openProject(page, [
    ...readProject(join(REPO_ROOT, "tools/oracle/cases/f205-canvas")),
    { path: "nextflow.config", text: PLUGIN_CONFIG },
    // an unreadable layout file puts a notice on the canvas
    { path: SIDECAR, text: "{ not json" },
  ]);
  await canvasReady(page);
  await layoutSettled(page);
  await expect(page.locator(".panel-bar:visible").first()).toBeVisible();
  await page
    .locator(".react-flow__controls")
    .getByRole("button", { name: "Fit view", exact: true })
    .click();
  await layoutSettled(page);
  expect(await overlapping(page, ".react-flow__node", ".panel-bar")).toEqual(
    [],
  );
  expect(
    await overlapping(page, ".react-flow__node", ".react-flow__controls"),
  ).toEqual([]);
  await expect(page.locator(".canvas-notices p").first()).toBeVisible();
  // F-713 ADR-0103: at this width the minimap shows, and the attribution sits under it (at 1024 px it is hidden, F-719)
  await expect(page.locator(".react-flow__minimap")).toBeVisible();
  expect(
    await overlapping(page, ".react-flow__attribution", ".react-flow__minimap"),
  ).toEqual([]);
  // narrow: 1024 px wide
  await page.setViewportSize({ width: 1024, height: 720 });
  await layoutSettled(page);
  expect(await overlapping(page, ".canvas-notices p", ".panel-bar")).toEqual(
    [],
  );
  expect(
    await overlapping(
      page,
      ".react-flow__attribution",
      ".react-flow__controls",
    ),
  ).toEqual([]);
  // F-713 ADR-0103: the attribution sits under the minimap, not on it. At this width there is no minimap (F-719), so
  // this holds for want of one; the comparison before narrowing is the one that tests it
  await expect(page.locator(".react-flow__minimap")).toBeHidden();
  expect(
    await overlapping(page, ".react-flow__attribution", ".react-flow__minimap"),
  ).toEqual([]);
});

// One test for each scheme: each opens six pages, and both together came too close to the time limit on a slow runner.
for (const scheme of SCHEMES) {
  test(
    `F-709 step 1 @visual: forms and overlays in ${scheme}`,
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
      const fresh = () => freshPage(browser, testInfo, scheme);

      let page = await fresh();
      await page.goto("./");
      await expect(page.locator(".welcome")).toBeVisible();
      await baseline(page, testInfo, `design-welcome-${scheme}.png`);
      const dialog = await openNewProjectDialog(page);
      await baseline(page, testInfo, `design-new-project-${scheme}.png`, {
        target: dialog,
      });

      page = await fresh();
      await openStoredFixture(page, "visual-popup", CONFIGURE_START);
      await openPopupByDoubleClick(page, GREET_NODE);
      await expect(popup(page).locator('[data-field="name"]')).toBeVisible();
      // no focused control may show a tooltip in the shot
      await page.evaluate(() => (document.activeElement as HTMLElement).blur());
      await expect(page.getByRole("tooltip")).toHaveCount(0);
      await baseline(page, testInfo, `design-popup-${scheme}.png`, {
        target: popup(page),
      });

      page = await fresh();
      const schema = await openSchemaForm(page, "visual-schema");
      await baseline(page, testInfo, `design-schema-${scheme}.png`, {
        target: schema,
      });

      page = await fresh();
      await openStoredFixture(page, "visual-meta", MODULE_START);
      await canvasReady(page);
      await layoutSettled(page);
      await expect
        .poll(() => openPathInUi(page, "modules/local/legacy_count/meta.yml"))
        .toBe("file");
      const meta = page.locator('[data-spec-state="ready"]');
      await expect(meta).toBeVisible();
      await baseline(page, testInfo, `design-meta-yml-${scheme}.png`, {
        target: meta,
      });

      page = await fresh();
      await page.goto("./");
      await createProjectInUi(page, "visual-delete");
      await canvasReady(page);
      await openFromSwitcher(page, "Delete project…");
      const del = projectDialog(page, "Delete visual-delete?");
      await expect(del).toBeVisible();
      await baseline(page, testInfo, `design-dialog-delete-${scheme}.png`, {
        target: del,
      });

      page = await fresh();
      await page.goto("./");
      await createProjectInUi(page, "visual-states");
      await canvasReady(page);
      await statusCount(page, "problems").click();
      await baseline(page, testInfo, `design-states-${scheme}.png`, {
        target: page.locator(".state-empty").first(),
      });
      expect(failures, failures.join("\n")).toEqual([]);
    },
  );
}
