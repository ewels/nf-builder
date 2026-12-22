// F-719: the editor rail, its pages, the slim top bar and the project settings page (UX-01 to UX-04, UX-63, ADR 0131).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { VISUAL_TAG } from "./browsers.ts";
import {
  canvasReady,
  canvasStill,
  layoutSettled,
  node,
  openWorkflow,
  selectNode,
} from "./canvas.ts";
import { appendToLine, editor, F208_BEFORE, radio } from "./code-view.ts";
import { selectOptions } from "./controls.ts";
import { baselineCollector, grantPersistence, SCHEMES } from "./design.ts";
import { exportZip } from "./export.ts";
import { FAKE_TOKEN, signInToGithub, tokens } from "./github-account.ts";
import { importFromGithub, reportDialog } from "./github-import.ts";
import { mockGithub } from "./github-mock.ts";
import {
  changesTab,
  githubControl,
  openPushDialog,
  PUSH_REPO,
  pushDialog,
  pushRepo,
} from "./github-push.ts";
import { openStoredFixture } from "./history.ts";
import { addStatus, paletteItem } from "./palette-add.ts";
import { popup } from "./popup.ts";
import {
  editorSelection,
  F309_FIXTURE,
  problemRow,
  problemsReady,
  statusCount,
} from "./problems.ts";
import {
  appStarted,
  createProjectInUi,
  expectNoProject,
  openProjectFromSwitcher,
  readFile,
  readStoredDatabase,
  reopenAfterReload,
  saveState,
  switcher,
} from "./projects.ts";
import { openPage, openSettings, rail, railGithub, railItem } from "./rail.ts";
import { horizontalOverflow, resize } from "./read-only.ts";
import { ALIGN_PATH, ALIGNED, openAlignFixture } from "./workflow-tabs.ts";
import { chooseZip, closeImportReport } from "./zips.ts";

test.beforeEach(({ browserName: _b }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
});

const PAGES = [
  { item: /^Params/, title: "Parameters" },
  { item: /^Samplesheet/, title: "Samplesheets" },
  { item: /^Config/, title: "Configuration" },
  { item: /^Metro map/, title: "Metro map" },
  { item: /^Docs site/, title: "Docs site" },
  { item: /^Settings/, title: "Project settings" },
] as const;

const NAMES = [
  "Workflow",
  "Params",
  "Samplesheet",
  "Config",
  "Metro map, not created yet",
  "Docs site, not created yet",
  "GitHub, not linked",
  "Export",
  "Settings",
];

const pageTitle = (page: Page): Locator => page.locator("#page-title");
const workflowMain = (page: Page): Locator =>
  page.getByRole("main", { name: "Canvas and editor" });
const current = (page: Page): Locator =>
  rail(page).locator('[aria-current="page"]');

/** A blank project with its canvas drawn and saved. */
async function blank(page: Page, name: string): Promise<void> {
  await page.goto("./");
  await createProjectInUi(page, name);
  await canvasReady(page);
  await layoutSettled(page);
  await expect(saveState(page)).toHaveText("Saved in this browser");
}

test("F-719 step 1 UX-01 UX-70 QA-11: the rail lists nine items and opens each page by mouse and by keyboard", async ({
  page,
}) => {
  await blank(page, "Rail");
  const buttons = rail(page).getByRole("button");
  await expect(buttons).toHaveCount(NAMES.length);
  for (const [i, name] of NAMES.entries())
    await expect(buttons.nth(i)).toHaveAccessibleName(name);
  await expect(current(page)).toHaveAccessibleName("Workflow");

  // UX-03: node and channel counts show on Workflow only
  const bar = page.getByRole("contentinfo");
  await expect(bar).toContainText("1 node");
  for (const { item, title } of PAGES) {
    await openPage(page, item);
    await expect(bar).not.toContainText(/node|channel/);
    await expect(current(page)).toHaveCount(1);
    await expect(current(page)).toHaveAccessibleName(item);
    await expect(pageTitle(page)).toHaveText(title);
    await expect(pageTitle(page)).toBeFocused();
    await expect(workflowMain(page)).toHaveCount(0);
  }
  await openPage(page, "Workflow");
  await expect(current(page)).toHaveAccessibleName("Workflow");
  await expect(workflowMain(page)).toBeFocused();
  await expect(bar).toContainText("1 node");

  // Tab goes through all nine in order
  await buttons.first().focus();
  for (let i = 1; i < NAMES.length; i++) {
    await page.keyboard.press("Tab");
    await expect(buttons.nth(i)).toBeFocused();
  }
  for (const [n, { item, title }] of PAGES.entries()) {
    await railItem(page, item).focus();
    await page.keyboard.press(n % 2 === 0 ? "Enter" : "Space");
    await expect(current(page)).toHaveAccessibleName(item);
    await expect(pageTitle(page)).toHaveText(title);
    await expect(pageTitle(page)).toBeFocused();
  }
  await railItem(page, "Workflow").focus();
  await page.keyboard.press("Enter");
  await expect(workflowMain(page)).toBeFocused();

  // GitHub and Export open their dialogs and are never the current page
  for (const [item, dialog] of [
    [railGithub(page), "GitHub account"],
    [railItem(page, "Export"), "Export project"],
  ] as const) {
    for (const key of ["click", "Enter"]) {
      if (key === "click") await item.click();
      else {
        await item.focus();
        await page.keyboard.press(key);
      }
      const opened = page.getByRole("dialog", { name: dialog });
      await expect(opened).toBeVisible();
      await page.keyboard.press("Escape");
      await opened.waitFor({ state: "hidden" });
      await expect(item).toBeFocused();
      await expect(item).not.toHaveAttribute("aria-current", /.*/);
      await expect(current(page)).toHaveAccessibleName("Workflow");
    }
  }
});

test("F-719 step 1 UX-01: adding a metro map clears its + and undo brings it back", async ({
  page,
}) => {
  await blank(page, "Marker");
  const marked = railItem(page, "Metro map, not created yet");
  await expect(marked.locator(".rail-missing")).toBeVisible();
  await marked.click();
  await page.getByRole("button", { name: "Add metro map…" }).click();
  const dialog = page.getByRole("dialog", { name: "Add metro map" });
  await dialog.getByRole("button", { name: "Add metro map" }).click();
  await dialog.waitFor({ state: "hidden" });
  const item = railItem(page, "Metro map");
  await expect(item).toHaveAttribute("aria-current", "page");
  await expect(item.locator(".rail-missing")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Open metro map" }),
  ).toBeFocused();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(marked.locator(".rail-missing")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Add metro map…" }),
  ).toBeVisible();
});

/** Every control the banner shows, in order: nothing but these. */
async function expectBannerControls(page: Page): Promise<void> {
  const controls = await page
    .getByRole("banner")
    .evaluate((el) =>
      [
        ...el.querySelectorAll(
          "button, a[href], input, select, [role=combobox]",
        ),
      ]
        .filter((c) => c.getClientRects().length > 0)
        .map((c) =>
          c.classList.contains("project-switcher-button")
            ? "switcher"
            : c.closest(".theme-control") !== null
              ? "theme"
              : (c.getAttribute("aria-label") ?? c.textContent ?? "").trim(),
        ),
    );
  expect(controls).toEqual([
    "switcher",
    expect.stringMatching(/^Undo/),
    expect.stringMatching(/^Redo|^Nothing to redo/),
    expect.stringMatching(/^Docs/),
    "theme",
  ]);
}

test("F-719 step 2 UX-01 UX-63: the top bar holds only the project menu, save state, undo, redo, Docs and theme", async ({
  page,
}) => {
  await blank(page, "Bar");
  const header = page.getByRole("banner");
  await expectBannerControls(page);
  await expect(header.locator(".save-state")).toBeVisible();

  // New project…, Export and the GitHub state are all still reachable
  await switcher(page).click();
  await page
    .locator(".project-panel")
    .getByRole("button", { name: "New project…" })
    .click();
  const dialog = page.getByRole("dialog", { name: "New project" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  await expect(railItem(page, "Export")).toBeEnabled();
  await expect(railGithub(page)).toHaveAccessibleName("GitHub, not linked");
});

test("F-719 step 2 UX-63 ADR-0131: the GitHub item of a linked project counts the changes to push", async ({
  page,
}) => {
  await mockGithub(page, [pushRepo()], {}, { tokens: tokens() });
  await page.goto("./");
  await appStarted(page);
  await signInToGithub(page, FAKE_TOKEN);
  await importLinked(page);
  await expect(railGithub(page)).toHaveAccessibleName("GitHub, up to date");
  // a linked project's top bar is the same: no sync button, no View on GitHub
  await expectBannerControls(page);
  const badge = githubControl(page).locator(".rail-count");
  await expect(badge).toHaveCount(0);
  await page.evaluate(() =>
    (
      window as unknown as {
        nfBuilderEngine: {
          writeFiles(f: { path: string; text: string }[]): Promise<unknown>;
        };
      }
    ).nfBuilderEngine.writeFiles([
      { path: "main.nf", text: "// edited\n" },
      { path: "added.md", text: "new\n" },
    ]),
  );
  await expect(badge).toHaveText("2");
  await expect(railGithub(page)).toHaveAccessibleName(
    "GitHub, 2 changes to push",
  );
  // the badge stays on every page
  await openSettings(page);
  await expect(badge).toHaveText("2");
});

async function importLinked(page: Page): Promise<void> {
  const dialog = await importFromGithub(page, PUSH_REPO, "");
  await dialog.waitFor({ state: "hidden" });
  const report = reportDialog(page);
  await expect(report).toBeVisible({ timeout: 30_000 });
  await report.getByRole("button", { name: "Done" }).click();
  await canvasReady(page);
}

const storedNames = async (page: Page): Promise<string[]> => {
  const store = (await readStoredDatabase(page)).stores.projects;
  if (store === undefined) throw new Error("no projects store");
  return (store.records as { name: string }[]).map((p) => p.name);
};

test("F-719 step 3 UX-01 IO-01: Settings renames the project, shows the Nextflow version and deletes after confirmation", async ({
  page,
}) => {
  await blank(page, "Before");
  await openSettings(page);
  const name = page.getByRole("textbox", { name: "Name" });
  await expect(name).toHaveValue("Before");
  await name.fill("After");
  await name.press("Enter");
  await expect(switcher(page)).toContainText("After");
  // a draft in the field is committed by leaving through the rail
  await name.fill("Draft");
  await openPage(page, /^Params/);
  await expect(switcher(page)).toContainText("Draft");
  await openSettings(page);
  await name.fill("After");
  await openPage(page, "Workflow");
  await expect(switcher(page)).toContainText("After");
  await openSettings(page);
  const versions = await selectOptions(
    page.getByRole("combobox", { name: "Nextflow version" }),
  );
  expect(versions.length).toBeGreaterThan(0);
  for (const v of versions) expect(v).toMatch(/^\d+\.\d+$/);
  await expect(saveState(page)).toHaveText("Saved in this browser");
  await page.reload();
  await reopenAfterReload(page, "After");
  // a project still opening shows Workflow when it arrives, so wait for it before leaving
  await canvasReady(page);
  await openSettings(page);
  await expect(name).toHaveValue("After");
  expect(await storedNames(page)).toEqual(["After"]);

  const remove = page.getByRole("button", { name: "Delete project…" });
  await remove.click();
  const dialog = page.getByRole("dialog", { name: "Delete After?" });
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await dialog.waitFor({ state: "hidden" });
  await expect(remove).toBeFocused();
  await expect(switcher(page)).toContainText("After");
  await remove.click();
  await dialog.getByRole("button", { name: "Delete project" }).click();
  await expectNoProject(page);
  await expect(page.locator(".welcome")).toBeVisible();
  await expect.poll(() => storedNames(page)).toEqual([]);
});

/** The canvas viewport's transform. */
const viewport = (page: Page): Promise<string> =>
  page
    .locator(".react-flow__viewport")
    .evaluate((el) => (el as HTMLElement).style.transform);

test("F-719 step 4 UX-02: leaving Workflow and coming back keeps tabs, modes, selection and canvas position", async ({
  page,
}) => {
  await openAlignFixture(page, "Keep");
  await openWorkflow(page, ALIGN_PATH, "ALIGN");
  await canvasReady(page);
  await radio(page, "Split").click();
  await page.getByRole("tab", { name: "main.nf" }).click();
  await canvasReady(page);
  await selectNode(page, ALIGNED);
  await canvasStill(page);
  const fitted = await viewport(page);
  // pan and zoom, so a refit would show
  const pane = page.locator(".react-flow__pane");
  const box = await pane.boundingBox();
  if (box === null) throw new Error("no canvas pane");
  await page.mouse.move(box.x + box.width - 40, box.y + box.height / 2);
  await page.mouse.wheel(0, -120);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 140, box.y + box.height / 2 + 60, {
    steps: 5,
  });
  await page.mouse.up();
  await selectNode(page, ALIGNED);
  await canvasStill(page);
  const before = await viewport(page);
  expect(before).not.toBe(fitted);
  const tabs = await page.getByRole("tab").allTextContents();

  await openSettings(page);
  await expect(page.getByRole("tab", { name: "main.nf" })).toHaveCount(0);
  await openPage(page, "Workflow");
  await canvasReady(page);
  await expect(page.getByRole("tab", { name: "main.nf" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(await page.getByRole("tab").allTextContents()).toEqual(tabs);
  await expect(radio(page, "Graph")).toHaveAttribute("aria-checked", "true");
  await expect(node(page, ALIGNED)).toHaveClass(/selected/);
  await expect.poll(() => viewport(page)).toBe(before);
  // a late refit is caught
  await page.waitForTimeout(500);
  expect(await viewport(page)).toBe(before);

  // leaving from the other tab, in Split, comes back to it
  const align = page.getByRole("tab", { name: "ALIGN" });
  await align.click();
  await expect(radio(page, "Split")).toHaveAttribute("aria-checked", "true");
  await openSettings(page);
  await openPage(page, "Workflow");
  await expect(align).toHaveAttribute("aria-selected", "true");
  await expect(radio(page, "Split")).toHaveAttribute("aria-checked", "true");
});

test("F-719 step 4 UX-02 UX-27: a zoom from the toolbar is kept when the problems panel is opened while away", async ({
  page,
}) => {
  await openStoredFixture(page, "Zoomed", F309_FIXTURE);
  await canvasStill(page);
  await expect(problemsReady(page)).toBeVisible();
  const fitted = await viewport(page);
  await page.getByRole("button", { name: "Zoom in" }).click();
  await canvasStill(page);
  const zoomed = await viewport(page);
  expect(zoomed).not.toBe(fitted);
  await openSettings(page);
  await statusCount(page, "problems").click();
  await expect(page.locator("#problems-panel")).toBeVisible();
  await openPage(page, "Workflow");
  await canvasReady(page);
  await canvasStill(page);
  await page.waitForTimeout(500);
  expect(await viewport(page)).toBe(zoomed);
});

test("F-719 step 4 UX-02: the palette search text outlives a page change and another project starts clean", async ({
  page,
}) => {
  await blank(page, "Search one");
  const search = page.getByRole("searchbox", { name: "Search components" });
  await search.fill("process");
  await openSettings(page);
  await openPage(page, "Workflow");
  await expect(search).toHaveValue("process");
  await createProjectInUi(page, "Search two");
  await expect(search).toHaveValue("");
});

test("F-719 step 4 UX-03: a problem chosen on Settings shows Workflow at its place", async ({
  page,
}) => {
  await openStoredFixture(page, "Problems", F309_FIXTURE);
  await expect(problemsReady(page)).toBeVisible();
  await openSettings(page);
  await statusCount(page, "problems").click();
  await problemRow(page, "deprecated-channel")
    .locator(".problem-go")
    .click({ position: { x: 24, y: 12 } });
  await expect(current(page)).toHaveAccessibleName("Workflow");
  await expect(node(page, "main.nf#/numbers")).toHaveClass(/selected/);

  // a problem outside every node: its code in Split view
  await openSettings(page);
  await statusCount(page, "suggestions").click();
  await problemRow(page, "legacy-workflow").locator(".problem-go").click();
  await expect(current(page)).toHaveAccessibleName("Workflow");
  await expect(page.locator(".tab-panel")).toHaveAttribute(
    "data-view-mode",
    "split",
  );
  await expect.poll(() => editorSelection(page)).toBe("3:1-3:9");

  // a config problem: the Configuration page, in Split (ADR 0132)
  await page.evaluate(
    async (text) => {
      await (
        window as unknown as {
          nfBuilderEngine: {
            writeFiles(f: { path: string; text: string }[]): Promise<unknown>;
          };
        }
      ).nfBuilderEngine.writeFiles([{ path: "nextflow.config", text }]);
    },
    readFileSync(
      join(
        REPO_ROOT,
        "packages/lang-2610/test/config-ast/errors/p02-incomplete.config",
      ),
      "utf8",
    ),
  );
  await expect(problemsReady(page)).toBeVisible();
  await openSettings(page);
  await statusCount(page, "problems").click();
  await page
    .locator(".problem-row.is-error")
    .first()
    .locator(".problem-go")
    .click();
  await expect(current(page)).toHaveAccessibleName("Config");
  await expect(page.locator(".page-path")).toHaveText("nextflow.config");
  await expect(page.locator(".page-panel")).toHaveAttribute(
    "data-view-mode",
    "split",
  );
});

test("F-719 step 4 UX-03 UX-70: Describe on Settings opens the popup on Workflow, and Escape leaves focus in the centre", async ({
  page,
}) => {
  await blank(page, "Describe");
  await paletteItem(page, "Process").focus();
  await page.keyboard.press("Enter");
  await expect(addStatus(page)).toBeVisible();
  await expect(problemsReady(page)).toBeVisible();
  await openSettings(page);
  await statusCount(page, "suggestions").click();
  await problemRow(page, "undocumented-process")
    .getByRole("button", { name: "Describe…" })
    .click();
  await expect(popup(page)).toBeVisible();
  await expect(current(page)).toHaveAccessibleName("Workflow");
  await page.keyboard.press("Escape");
  await expect(popup(page)).toHaveCount(0);
  // in the centre column, not on the body and not in the problems panel
  await expect
    .poll(() =>
      page.evaluate(() => {
        const at = document.activeElement;
        return (
          at !== null &&
          at.closest("main") !== null &&
          at.closest("#problems-panel") === null
        );
      }),
    )
    .toBe(true);
});

test("F-719 step 4 ADR-0131: opening the Files view from another page returns to Workflow with its tree focused", async ({
  page,
}) => {
  await blank(page, "Files");
  await openPage(page, "Samplesheet");
  await page.getByRole("button", { name: "Open files" }).click();
  await expect(current(page)).toHaveAccessibleName("Workflow");
  await expect(page.getByRole("treeitem").first()).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() => document.activeElement?.getAttribute("role")),
    )
    .toBe("treeitem");
});

test("F-719 step 4 UX-70: canvas keys do nothing on Settings; undo works", async ({
  page,
}) => {
  await openStoredFixture(page, "Keys", F309_FIXTURE);
  const revision = () =>
    page.evaluate(async () => {
      const hook = (
        window as unknown as {
          nfBuilderEngine: { diagnostics(): Promise<{ revision: number }> };
        }
      ).nfBuilderEngine;
      return (await hook.diagnostics()).revision;
    });
  const id = "main.nf#/numbers";
  await selectNode(page, id);
  await canvasStill(page);
  const before = await revision();
  const left = await viewport(page);
  await openSettings(page);
  for (const key of [
    "Delete",
    "Backspace",
    "ControlOrMeta+c",
    "ControlOrMeta+v",
    "g",
    "s",
    "c",
    "f",
    "l",
    "/",
  ])
    await page.keyboard.press(key);
  await page.waitForTimeout(300);
  expect(await revision()).toBe(before);
  // "/" neither changed page nor moved the focus to the search
  await expect(pageTitle(page)).toHaveText("Project settings");
  await openPage(page, "Workflow");
  await canvasStill(page);
  expect(await viewport(page)).toBe(left);
  await expect(
    page.getByRole("searchbox", { name: "Search components" }),
  ).not.toBeFocused();
  await expect(node(page, id)).toHaveClass(/selected/);
  await expect(radio(page, "Graph")).toHaveAttribute("aria-checked", "true");

  // undo is global: delete on Workflow, undo on Settings
  const text = await readFile(page, "main.nf");
  await selectNode(page, id);
  await page.keyboard.press("Delete");
  await expect.poll(() => readFile(page, "main.nf")).not.toBe(text);
  await canvasStill(page);
  const place = await viewport(page);
  await openSettings(page);
  // in the Name field undo stays the field's own
  const name = page.getByRole("textbox", { name: "Name" });
  const edited = await revision();
  await name.press("End");
  await name.pressSequentially("xy");
  await name.press("ControlOrMeta+z");
  await expect(name).not.toHaveValue("Keysxy");
  await page.waitForTimeout(300);
  expect(await revision()).toBe(edited);
  await name.press("Escape");
  await pageTitle(page).focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => readFile(page, "main.nf")).toBe(text);
  await openPage(page, "Workflow");
  await canvasReady(page);
  await expect(node(page, id)).toBeVisible();
  await canvasStill(page);
  expect(await viewport(page)).toBe(place);
});

/** What is wider than its box among `selectors`; a selector that matches nothing is reported too. */
const clipped = (page: Page, selectors: string[]): Promise<string[]> =>
  page.evaluate(
    (selectors) =>
      selectors.flatMap((selector) => {
        const found = [...document.querySelectorAll(selector)];
        if (found.length === 0) return [`nothing matches ${selector}`];
        return found
          .filter((el) => el.scrollWidth > el.clientWidth)
          .map((el) => `${selector}: ${el.scrollWidth} > ${el.clientWidth}`);
      }),
    selectors,
  );

test("F-719 step 5 UX-04: nothing overflows at 1440, 1200 and 1024 px wide, and below 1024 px there is no rail", async ({
  page,
}) => {
  await mockGithub(page, [pushRepo()], {}, { tokens: tokens() });
  await page.goto("./");
  await appStarted(page);
  await importLinked(page);
  await openSettings(page);
  const name = page.getByRole("textbox", { name: "Name" });
  await name.fill("a".repeat(100));
  await name.press("Enter");
  await expect(switcher(page)).toContainText("a".repeat(100));

  for (const [width, railWidth] of [
    [1440, 80],
    [1200, 80],
    [1024, 48],
  ] as const) {
    await resize(page, { width, height: 800 });
    for (const item of ["Workflow", /^Settings/, /^Metro map/] as const) {
      await openPage(page, item);
      const at = `${width} px, ${item}`;
      expect(await horizontalOverflow(page), at).toBe(0);
      const boxes = [".app-header", ".rail", ".rail-item"];
      if (item !== "Workflow") boxes.push(".page-bar");
      if (String(item).includes("Settings")) boxes.push(".settings-card");
      expect(await clipped(page, boxes), at).toEqual([]);
      expect((await rail(page).boundingBox())?.width, at).toBe(railWidth);
    }
    // labels from 1200 px, icons below, with the names still on the buttons
    await expect(rail(page).locator(".rail-label").first()).toBeVisible({
      visible: width >= 1200,
    });
    await expect(rail(page).getByRole("button")).toHaveCount(9);
  }

  await openSettings(page);
  await resize(page, { width: 1023, height: 800 });
  await expect(rail(page)).toHaveCount(0);
  await expect(workflowMain(page)).toBeVisible();
  expect(await horizontalOverflow(page)).toBe(0);
  await resize(page, { width: 1024, height: 800 });
  await expect(pageTitle(page)).toHaveText("Project settings");
});

test("F-719 step 5 QA-10: a short window scrolls the rail to Settings", async ({
  page,
}) => {
  await blank(page, "Short");
  await resize(page, { width: 1200, height: 480 });
  const settings = railItem(page, "Settings");
  await expect(settings).not.toBeInViewport({ ratio: 1 });
  await settings.focus();
  await expect(settings).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Enter");
  await expect(pageTitle(page)).toHaveText("Project settings");
});

test("F-719 step 5 QA-10: below 1200 px a rail tooltip names its item and isn't clipped", async ({
  page,
}) => {
  await blank(page, "Tips");
  await resize(page, { width: 1024, height: 768 });
  for (const [item, text, previous] of [
    [railItem(page, "Params"), "Params", railItem(page, "Workflow")],
    [
      railGithub(page),
      "GitHub, not linked",
      railItem(page, "Docs site, not created yet"),
    ],
  ] as const)
    for (const by of ["hover", "focus"]) {
      await page.mouse.move(600, 600);
      await page.evaluate(() =>
        (document.activeElement as HTMLElement | null)?.blur(),
      );
      if (by === "hover") await item.hover();
      else {
        await previous.focus();
        await page.keyboard.press("Tab");
        await expect(item).toBeFocused();
      }
      const tip = page.getByRole("tooltip").or(page.locator(".rail .tooltip"));
      const shown = tip.filter({ hasText: text }).first();
      await expect(shown).toBeVisible();
      // nothing covers it or cuts it off at its far edge
      const seen = await shown.evaluate((el) => {
        (el as HTMLElement).style.pointerEvents = "auto";
        const r = el.getBoundingClientRect();
        return [r.left + 2, r.left + r.width / 2, r.right - 2].every((x) => {
          const hit = document.elementFromPoint(x, r.top + r.height / 2);
          return hit !== null && el.contains(hit);
        });
      });
      expect(seen, `${text} by ${by}`).toBe(true);
    }
});

/** Writes files through the engine, as an edit outside the UI would; `null` text deletes. */
const writeFiles = (
  page: Page,
  files: { path: string; text: string | null }[],
): Promise<unknown> =>
  page.evaluate(
    (files) =>
      (
        window as unknown as {
          nfBuilderEngine: {
            writeFiles(
              f: { path: string; text: string | null }[],
            ): Promise<unknown>;
          };
        }
      ).nfBuilderEngine.writeFiles(files),
    files,
  );

/** Clicks the middle of an edge's line, which selects it. */
async function selectEdge(page: Page, edge: Locator): Promise<void> {
  const at = await edge
    .locator(".react-flow__edge-path")
    .first()
    .evaluate((path: SVGPathElement) => {
      const middle = path.getPointAtLength(path.getTotalLength() / 2);
      const screen = middle.matrixTransform(path.getScreenCTM() as DOMMatrix);
      return { x: screen.x, y: screen.y };
    });
  await page.mouse.click(at.x, at.y);
}

test("F-719 step 4 UX-02: a selected edge and an edit still in the code editor survive leaving Workflow", async ({
  page,
}) => {
  await openStoredFixture(page, "Unsent", F208_BEFORE);
  await selectEdge(page, page.locator(".react-flow__edge").first());
  const selected = page.locator(".react-flow__edge-path.is-selected");
  await expect(selected).not.toHaveCount(0);
  const count = await selected.count();
  await openSettings(page);
  await openPage(page, "Workflow");
  await canvasReady(page);
  await expect(selected).toHaveCount(count);

  await radio(page, "Code").click();
  await expect(editor(page)).toBeVisible();
  await appendToLine(page, 1, " // unsent");
  // at once, before the editor's own delay has passed
  await openSettings(page);
  await expect.poll(() => readFile(page, "main.nf")).toContain("// unsent");
  await openPage(page, "Workflow");
  await expect(radio(page, "Code")).toHaveAttribute("aria-checked", "true");
  await expect(editor(page)).toContainText("unsent");
});

test("F-719 step 3 UX-01: opening, creating or importing a project from Settings lands on Workflow; closing lands on the welcome page", async ({
  page,
}) => {
  await blank(page, "One");
  const zip = await exportZip(page);
  await createProjectInUi(page, "Two");

  await openSettings(page);
  await openProjectFromSwitcher(page, "One");
  await expect(switcher(page)).toContainText("One");
  await expect(current(page)).toHaveAccessibleName("Workflow");

  await openSettings(page);
  await createProjectInUi(page, "Three");
  await expect(current(page)).toHaveAccessibleName("Workflow");

  await openSettings(page);
  const dialog = await chooseZip(page, zip.path);
  await dialog.getByLabel("Name").fill("Four");
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });
  await closeImportReport(page);
  await expect(switcher(page)).toContainText("Four");
  await expect(current(page)).toHaveAccessibleName("Workflow");

  await openSettings(page);
  await switcher(page).click();
  await page
    .locator(".project-panel")
    .getByRole("button", { name: "Close project" })
    .click();
  await expectNoProject(page);
  await expect(page.locator(".welcome")).toBeVisible();
});

test("F-719 step 1 ADR-0131: each interim page's button leads to today's tab or dialog, and the editor pages hold their files", async ({
  page,
}) => {
  await blank(page, "Interim");
  const tab = (name: string | RegExp) => page.getByRole("tab", { name });
  const follow = async (item: RegExp, button: string, opened: RegExp) => {
    await openPage(page, item);
    await page.getByRole("button", { name: button, exact: true }).click();
    await expect(current(page)).toHaveAccessibleName("Workflow");
    await expect(tab(opened)).toHaveAttribute("aria-selected", "true");
  };
  // F-720: Params and Config are pages with their editor (ADR 0132)
  const editorPage = async (item: RegExp, path: string) => {
    await openPage(page, item);
    await expect(page.locator(".page-path")).toHaveText(path);
    await expect(page.locator(".page-panel")).toBeVisible();
  };
  await editorPage(/^Params/, "nextflow_schema.json");
  await editorPage(/^Config/, "nextflow.config");

  // the two dialogs leave the page open, with focus back on the button
  for (const [item, add, title, open, opened] of [
    [
      /^Metro map/,
      "Add metro map…",
      "Add metro map",
      "Open metro map",
      /metro/i,
    ],
    [
      /^Docs site/,
      "Add docs publishing…",
      "Add docs publishing",
      "Open docs workflow",
      /docs\.yml/,
    ],
  ] as const) {
    await openPage(page, item);
    const button = page.getByRole("button", { name: add });
    const dialog = page.getByRole("dialog", { name: title });
    await button.click();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await dialog.waitFor({ state: "hidden" });
    await expect(button).toBeFocused();
    await button.click();
    // the docs dialog names the number of files it adds
    await dialog.getByRole("button", { name: /^Add / }).click();
    await dialog.waitFor({ state: "hidden" });
    await expect(page.getByRole("button", { name: open })).toBeFocused();
    await follow(item, open, opened);
  }

  // the states a blank project doesn't start in
  await writeFiles(page, [
    { path: "nextflow_schema.json", text: null },
    { path: "nextflow.config", text: null },
    {
      path: "assets/schema_input.json",
      text: readFileSync(
        join(
          REPO_ROOT,
          "packages/lang-2610/templates/samplesheet-multiqc/assets/schema_input.json",
        ),
        "utf8",
      ),
    },
  ]);
  await editorPage(/^Samplesheet/, "assets/schema_input.json");
  await openPage(page, /^Config/);
  await expect(
    page.getByRole("button", { name: "Create nextflow.config" }),
  ).toBeVisible();
  await openPage(page, /^Params/);
  await page.getByRole("button", { name: "Create schema" }).click();
  await editorPage(/^Params/, "nextflow_schema.json");
});

test("F-719 step 2 UX-63: a changed file chosen from Settings shows the Changes tab, and a moved branch shows ! on the GitHub item", async ({
  page,
}) => {
  const repo = pushRepo();
  await mockGithub(page, [repo], {}, { tokens: tokens() });
  await page.goto("./");
  await appStarted(page);
  await signInToGithub(page, FAKE_TOKEN);
  await importLinked(page);
  await writeFiles(page, [{ path: "main.nf", text: "// edited\n" }]);
  await expect(railGithub(page)).toHaveAccessibleName(
    "GitHub, 1 change to push",
  );
  await openSettings(page);
  await railGithub(page).click();
  await pushDialog(page)
    .getByRole("button", { name: /main\.nf/ })
    .click();
  await expect(changesTab(page)).toHaveAttribute("aria-selected", "true");
  await expect(current(page)).toHaveAccessibleName("Workflow");

  repo.remote.moveBranch("main");
  const dialog = await openPushDialog(page);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(railGithub(page)).toHaveAccessibleName("GitHub, branch moved");
  await expect(railGithub(page).locator(".rail-count")).toHaveText("!");
});

/** The ids of the nodes that reach past the canvas. */
const outside = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const pane = document
      .querySelector(".workflow-canvas")
      ?.getBoundingClientRect();
    if (pane === undefined) return ["no canvas"];
    return [...document.querySelectorAll(".react-flow__node")]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return (
          r.left < pane.left ||
          r.top < pane.top ||
          r.right > pane.right ||
          r.bottom > pane.bottom
        );
      })
      .map((el) => el.getAttribute("data-id") ?? "");
  });

test("F-719 step 4 UX-02: after a resize while away, a fitted canvas is fitted again and a panned one is left where it was", async ({
  page,
}) => {
  await openStoredFixture(page, "Refit", F309_FIXTURE);
  await canvasStill(page);
  expect(await outside(page)).toEqual([]);
  const fitted = await viewport(page);
  const away = async () => {
    await openSettings(page);
    await resize(page, { width: 1100, height: 900 });
    await openPage(page, "Workflow");
    await canvasReady(page);
    await canvasStill(page);
  };
  await away();
  await expect.poll(() => outside(page)).toEqual([]);
  expect(await viewport(page)).not.toBe(fitted);

  await resize(page, { width: 1440, height: 900 });
  await canvasStill(page);
  const before = await viewport(page);
  const box = await page.locator(".react-flow__pane").boundingBox();
  if (box === null) throw new Error("no canvas pane");
  // from an empty corner: a drag that starts on a node would move the node
  await page.mouse.move(box.x + 40, box.y + 60);
  await page.mouse.down();
  await page.mouse.move(box.x + 240, box.y + 150, { steps: 5 });
  await page.mouse.up();
  await canvasStill(page);
  const panned = await viewport(page);
  expect(panned).not.toBe(before);
  await away();
  await page.waitForTimeout(500);
  expect(await viewport(page)).toBe(panned);
});

test("F-719 step 4 UX-03: a node problem chosen on Settings, with the panel changing the canvas height, ends centred", async ({
  page,
}) => {
  await openStoredFixture(page, "Centred", F309_FIXTURE);
  await canvasStill(page);
  await expect(problemsReady(page)).toBeVisible();
  await openSettings(page);
  await statusCount(page, "problems").click();
  await problemRow(page, "deprecated-channel")
    .locator(".problem-go")
    .click({ position: { x: 24, y: 12 } });
  const target = node(page, "main.nf#/numbers");
  await expect(target).toHaveClass(/selected/);
  /** How far the node's centre is from the canvas's, in px. */
  const off = async () => {
    const n = await target.boundingBox();
    const c = await page.locator(".workflow-canvas").boundingBox();
    if (n === null || c === null) return Number.POSITIVE_INFINITY;
    return Math.max(
      Math.abs(n.x + n.width / 2 - (c.x + c.width / 2)),
      Math.abs(n.y + n.height / 2 - (c.y + c.height / 2)),
    );
  };
  await expect.poll(off).toBeLessThan(3);
  await page.waitForTimeout(500);
  expect(await off()).toBeLessThan(3);
});

for (const scheme of SCHEMES)
  test(
    `F-719 UX-01 UX-63: the rail and Settings match the approved design in ${scheme}`,
    {
      tag: VISUAL_TAG,
    },
    async ({ page }, testInfo) => {
      const { baseline, assertNone } = baselineCollector();
      await grantPersistence(page);
      await page.emulateMedia({ colorScheme: scheme });
      await blank(page, "Design");
      await openSettings(page);
      await expect(
        page.getByRole("button", { name: "Delete project…" }),
      ).toBeVisible();
      await page.mouse.move(700, 800);
      await pageTitle(page).evaluate((el) => (el as HTMLElement).blur());
      await baseline(page, testInfo, `f719-settings-${scheme}.png`);
      await resize(page, { width: 1024, height: 768 });
      await baseline(page, testInfo, `f719-rail-narrow-${scheme}.png`, {
        target: rail(page),
      });
      assertNone();
    },
  );
