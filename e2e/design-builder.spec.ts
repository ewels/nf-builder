// F-713 end-to-end checks of the builder shell, canvas and details pane redesign (ADR 0103). Values come from tokens.
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { expectNoAxeViolations } from "./a11y.ts";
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
  viewportZoom,
} from "./canvas.ts";
import { radio } from "./code-view.ts";
import { freshPage, SCHEMES, type Scheme } from "./design.ts";
import { detailsPane, detailsReady } from "./details.ts";
import { readProject } from "./engine.ts";
import { statusCount } from "./problems.ts";
import { appStarted, createProjectInUi, switcher } from "./projects.ts";
import { railItem } from "./rail.ts";
import { createFromTemplate, TEMPLATES } from "./templates.ts";
import { chooseTheme, dataTheme } from "./theme.ts";
import { tokenColour } from "./tokens.ts";

const F205_FIXTURE = join(REPO_ROOT, "tools/oracle/cases/f205-canvas");
const PLUGIN_CONFIG = "plugins {\n    id 'nf-schema@3.1.0'\n}\n";

/** Headless Chromium may grant persistence: refuse it, as a browser with no storage grant does, so the banner shows. */
async function refusePersistence(page: Page): Promise<void> {
  await page.addInitScript(() => {
    for (const key of ["persisted", "persist"])
      Object.defineProperty(navigator.storage, key, {
        value: () => Promise.resolve(false),
        configurable: true,
      });
  });
}

/** Grants persistence, so the storage notice (which headless Chromium otherwise always raises) isn't in a screenshot. */
async function grantPersistence(page: Page): Promise<void> {
  await page.addInitScript(() => {
    for (const key of ["persisted", "persist"])
      Object.defineProperty(navigator.storage, key, {
        value: () => Promise.resolve(true),
        configurable: true,
      });
  });
}

async function openThemed(page: Page, scheme: Scheme): Promise<void> {
  await page.emulateMedia({ colorScheme: scheme });
  await page.goto("./");
  await openFixture(page);
  await canvasReady(page);
  await layoutSettled(page);
}

for (const scheme of SCHEMES)
  test(`F-713 step 4 ADR-0103 UX-21: the minimap is 150 by 96 with kind fills and a selection fill, and the attribution sits clear of it in ${scheme}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await openThemed(page, scheme);
    const map = page.locator(".react-flow__minimap");
    const box = await map.boundingBox();
    expect(Math.round(box?.width ?? 0)).toBe(150);
    expect(Math.round(box?.height ?? 0)).toBe(96);
    const process = page
      .locator(".react-flow__minimap-node.kind-process")
      .first();
    await expect(process).toHaveCSS(
      "fill",
      await tokenColour(page, "--kind-process-bg"),
    );
    await selectNode(page, NODE.greeted);
    await expect(
      page.locator(".react-flow__minimap-node.is-selected"),
    ).toHaveCount(1);
    await expect(
      page.locator(".react-flow__minimap-node.is-selected"),
    ).toHaveCSS("fill", await tokenColour(page, "--selection"));
    await expect(map.locator(".react-flow__minimap-mask")).toHaveCSS(
      "stroke",
      await tokenColour(page, "--accent"),
    );
    const attribution = await page
      .locator(".react-flow__attribution")
      .boundingBox();
    expect(attribution).not.toBeNull();
    expect(attribution?.y ?? 0).toBeGreaterThanOrEqual(
      (box?.y ?? 0) + (box?.height ?? 0),
    );
    // the node is still there to select
    await expect(node(page, NODE.greeted)).toBeVisible();
  });

for (const scheme of SCHEMES)
  test(`F-713 step 4 UX-70 QA-12: the node menu has icons, separators between groups, keys and a danger Delete in ${scheme}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await openThemed(page, scheme);
    await selectNode(page, NODE.wc);
    await node(page, NODE.wc).focus();
    await page.keyboard.press("Shift+F10");
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    const items = menu.getByRole("menuitem");
    for (const item of await items.all())
      await expect(item.locator("svg")).toBeVisible();
    await expect(menu.getByRole("separator")).toHaveCount(2);
    const keys = await menu.locator("kbd").allTextContents();
    expect(keys).toContain("Enter");
    expect(keys.some((k) => /^(Ctrl|⌘) C$/.test(k))).toBe(true);
    expect(keys).toContain("L");
    const remove = items.filter({ hasText: "Delete" });
    await expect(remove).toHaveClass(/is-danger/);
    await expect(remove).toHaveCSS(
      "color",
      await tokenColour(page, "--danger-text"),
    );
    await page.keyboard.press("Escape");
  });

for (const scheme of SCHEMES)
  test(`F-713 step 2 UX-01 QA-10: the header follows the design, the theme menu sets the theme, and the storage banner sits outside the banner role in ${scheme}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await page.emulateMedia({ colorScheme: scheme });
    await refusePersistence(page);
    await page.goto("./");
    await createProjectInUi(page, "Header");
    await canvasReady(page);
    const header = page.getByRole("banner");
    const order = await header.evaluate((el) =>
      [
        ...el.querySelectorAll(
          "button:not(.project-panel *), a, .header-divider, .save-state, h1",
        ),
      ]
        .map((e) =>
          e.classList.contains("header-divider")
            ? "|"
            : e.classList.contains("save-state")
              ? "saved"
              : (e.getAttribute("aria-label") ?? e.textContent?.trim()),
        )
        .filter((t) => t !== "" && t !== undefined),
    );
    const names = order.map((t) => t?.replace(/\s+/g, " "));
    const at = (n: string) => names.findIndex((t) => t?.startsWith(n));
    expect(at("nf-builder")).toBeLessThan(at("|"));
    expect(at("saved")).toBeLessThan(at("Undo"));
    expect(at("Undo")).toBeLessThan(at("Redo"));
    // F-719: after undo and redo come only Docs and theme, with one divider, after the name
    expect(at("Redo")).toBeLessThan(at("Docs"));
    expect(at("Docs")).toBeLessThan(at("Theme"));
    for (const gone of ["New project", "Export", "Import"])
      expect(at(gone)).toBe(-1);
    expect(names.filter((n) => n === "|")).toHaveLength(1);
    expect(at("Theme")).toBe(names.length - 1);
    await expect(header.getByRole("button", { name: "Import" })).toHaveCount(0);
    // New project… and Export moved to the switcher and the rail
    await switcher(page).click();
    await expect(
      page
        .locator(".project-panel")
        .getByRole("button", { name: "New project…" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    const exportButton = railItem(page, "Export");
    await expect(exportButton).toBeEnabled();
    await expect(exportButton.locator("svg")).toBeVisible();

    await expect(header.locator(".save-state")).toHaveText(
      "Saved in this browser",
    );
    await chooseTheme(page, "Dark");
    expect(await dataTheme(page)).toBe("dark");

    // headless Chromium refuses persistence, so the banner is there; it is not part of the banner landmark
    const banner = page.locator(".storage-banner");
    await expect(banner).toBeVisible();
    await expect(banner).toContainText(
      "This browser may clear these projects when it needs space.",
    );
    expect(await header.locator(".storage-banner").count()).toBe(0);
    await banner.getByRole("button", { name: "Back up all projects" }).click();
    await expect(
      page.getByRole("dialog", { name: "Export all projects" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await banner.getByRole("button", { name: "Hide storage notice" }).click();
    await expect(banner).toHaveCount(0);
    // focus goes to the centre column, not the page (ADR 0106)
    await expect(page.getByRole("main")).toBeFocused();
  });

for (const scheme of SCHEMES)
  test(`F-713 step 3 UX-10 UX-11 QA-12: the palette search has an icon and a / key, items carry a letter on the kind's tint, and the switch spans the column in ${scheme}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await openThemed(page, scheme);
    const palette = page.getByRole("tabpanel", { name: "Components" });
    const search = palette.getByRole("searchbox", {
      name: "Search components",
    });
    await expect(search).toHaveAttribute("placeholder", "Search components");
    await expect(palette.locator(".palette-search svg")).toBeVisible();
    await expect(palette.locator(".palette-search kbd")).toHaveText("/");
    await page.locator(".react-flow__pane").focus();
    await page.keyboard.press("/");
    await expect(search).toBeFocused();
    await search.fill("");

    // Processes, Workflows and Params & outputs start open
    for (const [name, open] of [
      ["Processes", true],
      ["Workflows", true],
      ["Params & outputs", true],
      ["Channel factories", false],
      ["Operators", false],
    ] as const)
      await expect(
        palette.getByRole("button", { name, exact: true }),
      ).toHaveAttribute("aria-expanded", String(open));

    // the letter of a process, on its tint
    const badge = palette
      .locator(".palette-item .kind-badge.kind-process")
      .first();
    await expect(badge).toHaveText("P");
    await expect(badge).toHaveCSS(
      "background-color",
      await tokenColour(page, "--kind-process-bg"),
    );
    await expect(badge).toHaveCSS(
      "color",
      await tokenColour(page, "--kind-process-fg"),
    );
    await expect(
      palette.locator(".palette-item .kind-badge.kind-workflow").first(),
    ).toHaveText("W");
    // Include pipeline is a workflow too: W, and I stays with the include of a declaration
    await expect(
      palette
        .locator(".palette-item", { hasText: "Include pipeline" })
        .locator(".kind-badge"),
    ).toHaveText("W");

    // the Components and Files switch takes the column's width, and the collapse button stays at the right end
    const column = await page.locator("#column-left").boundingBox();
    const tabs = await page.locator(".left-tabs").boundingBox();
    const toggle = await page.locator("#column-left-toggle").boundingBox();
    expect(Math.round(column?.width ?? 0)).toBe(264);
    expect((tabs?.width ?? 0) + (toggle?.width ?? 0)).toBeGreaterThan(
      (column?.width ?? 0) - 40,
    );
    expect((toggle?.x ?? 0) + (toggle?.width ?? 0)).toBeGreaterThan(
      (tabs?.x ?? 0) + (tabs?.width ?? 0),
    );
  });

for (const scheme of SCHEMES)
  test(`F-713 step 4 UX-20 UX-21 UX-22 ADR-0103: the + button opens the Files view, the panel bar holds the path, plugins and view modes, and nodes follow the anatomy in ${scheme}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("./");
    await openProject(page, [
      ...readProject(F205_FIXTURE),
      { path: "nextflow.config", text: PLUGIN_CONFIG },
    ]);
    await canvasReady(page);
    await layoutSettled(page);

    // the panel bar: the path and the plugins on one row at the left, the view modes at the top right
    const bar = page.locator(".panel-bar");
    await expect(bar).toHaveCSS("position", "absolute");
    await expect(
      page.getByRole("navigation", { name: "Workflow path" }),
    ).toHaveText("main.nf / entry workflow");
    const pane = await page.locator(".workflow-canvas").boundingBox();
    const crumb = await page.locator(".breadcrumb").boundingBox();
    const plugins = await page.locator(".plugin-strip").boundingBox();
    const modes = await page
      .getByRole("radiogroup", { name: "View mode" })
      .boundingBox();
    if (pane === null || crumb === null || plugins === null || modes === null)
      throw new Error("no boxes");
    const middle = (b: { y: number; height: number }) => b.y + b.height / 2;
    expect(Math.abs(middle(crumb) - middle(plugins))).toBeLessThan(2);
    expect(plugins.x).toBeGreaterThan(crumb.x + crumb.width - 1);
    expect(modes.x + modes.width).toBeGreaterThan(pane.x + pane.width - 20);
    expect(modes.y - pane.y).toBeLessThan(16);
    expect(Math.abs(middle(modes) - middle(crumb))).toBeLessThan(2);
    // outside Graph it is a solid 40 px bar
    await radio(page, "Split").click();
    await expect(bar).not.toHaveCSS("position", "absolute");
    expect(Math.round((await bar.boundingBox())?.height ?? 0)).toBe(40);
    await radio(page, "Graph").click();
    await expect(bar).toHaveCSS("position", "absolute");

    // the node: 220 px wide, the badge in the strip, kind word and name on one centre line, 22 px rows, 13 px labels
    const card = node(page, NODE.greeted).locator(".canvas-node");
    expect(await card.evaluate((el) => (el as HTMLElement).offsetWidth)).toBe(
      220,
    );
    const strip = card.locator(".canvas-node-strip");
    await expect(strip.locator(".canvas-glyph")).toBeVisible();
    const kind = await strip.locator(".canvas-node-kind").boundingBox();
    const title = await strip.locator(".canvas-node-title").boundingBox();
    if (kind === null || title === null) throw new Error("no strip boxes");
    expect(Math.abs(middle(kind) - middle(title))).toBeLessThan(1.5);
    const row = card.locator(".canvas-port-row").first();
    expect(await row.evaluate((el) => (el as HTMLElement).offsetHeight)).toBe(
      22,
    );
    await expect(card.locator(".canvas-port").first()).toHaveCSS(
      "font-size",
      "13px",
    );

    // the + button after the tabs shows the Files view and puts focus in its tree
    const open = page.getByRole("button", { name: "Open file", exact: true });
    await open.click();
    await expect(page.locator("#left-panel-files")).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(() => document.activeElement?.getAttribute("role") ?? ""),
      )
      .toBe("treeitem");
  });

for (const template of TEMPLATES)
  test(`F-713 step 4 ADR-0103: ${template.name} opens and Fit views at zoom of at least 0.5 with its leftmost node inside the pane`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await page.goto("./");
    await appStarted(page);
    await createFromTemplate(page, template.name, "fit");
    await canvasReady(page);
    await layoutSettled(page);
    const leftmostInside = () =>
      page.evaluate(() => {
        const pane = document
          .querySelector(".workflow-canvas")
          ?.getBoundingClientRect();
        if (pane === undefined) throw new Error("no canvas pane");
        const left = Math.min(
          ...[...document.querySelectorAll(".react-flow__node")].map(
            (el) => el.getBoundingClientRect().left,
          ),
        );
        return left >= pane.left - 1;
      });
    expect(await viewportZoom(page)).toBeGreaterThanOrEqual(0.5 - 0.001);
    expect(await leftmostInside()).toBe(true);
    // no strip title is ellipsised at the first fit (ADR 0103, the design's strip metrics)
    const clipped = await page.evaluate(() =>
      [...document.querySelectorAll(".canvas-node-strip .canvas-node-title")]
        .filter((el) => el.scrollWidth > el.clientWidth)
        .map((el) => el.textContent),
    );
    expect(clipped).toEqual([]);
    await page
      .locator(".react-flow__controls")
      .getByRole("button", { name: "Fit view", exact: true })
      .click();
    await layoutSettled(page);
    expect(await viewportZoom(page)).toBeGreaterThanOrEqual(0.5 - 0.001);
    expect(await leftmostInside()).toBe(true);
  });

test("F-713 step 4 ADR-0106: dismissing the storage notice and opening and closing the problems panel keep the zoom at the floor", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await refusePersistence(page);
  await page.goto("./");
  await appStarted(page);
  await createFromTemplate(page, "Samplesheet to MultiQC", "floor");
  await canvasReady(page);
  await layoutSettled(page);
  await expect(page.locator(".storage-banner")).toBeVisible();
  await expect(page.locator(".save-state")).toHaveText("Saved in this browser");
  expect(await viewportZoom(page)).toBeGreaterThanOrEqual(0.5 - 0.001);
  await page
    .locator(".storage-banner")
    .getByRole("button", { name: "Hide storage notice" })
    .click();
  await expect(page.locator(".storage-banner")).toHaveCount(0);
  await expect
    .poll(() => viewportZoom(page))
    .toBeGreaterThanOrEqual(0.5 - 0.001);
  await statusCount(page, "problems").click();
  await layoutSettled(page);
  await expect
    .poll(() => viewportZoom(page))
    .toBeGreaterThanOrEqual(0.5 - 0.001);
  await statusCount(page, "problems").click();
  await layoutSettled(page);
  await expect
    .poll(() => viewportZoom(page))
    .toBeGreaterThanOrEqual(0.5 - 0.001);
});

test("F-713 step 5 UX-30 UX-03 ADR-0103: FASTQC in Samplesheet to MultiQC is a typed local-module process with Tag and Conda, a valid status and the types hint", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.goto("./");
  await appStarted(page);
  await createFromTemplate(page, "Samplesheet to MultiQC", "details");
  await canvasReady(page);
  await layoutSettled(page);
  await expect(
    page.getByRole("contentinfo").getByText("nextflow.enable.types = true"),
  ).toBeVisible();
  await selectNode(page, "main.nf#/fastqc");
  await detailsReady(page);
  const pane = detailsPane(page);
  await expect(pane.locator(".details-name")).toHaveText("FASTQC");
  await expect(pane.locator(".details-subtitle")).toHaveText(
    "Typed process · local module",
  );
  await expect(pane.locator(".kind-badge-lg")).toHaveText("P");
  const tile = await pane.locator(".kind-badge-lg").boundingBox();
  expect([tile?.width, tile?.height]).toEqual([32, 32]);
  const terms = await pane.locator(".details-dl dt").allTextContents();
  expect(terms).toEqual(expect.arrayContaining(["File", "tag", "conda"]));
  await expect(pane.locator(".details-status")).toHaveText(
    "Valid for Nextflow 26.10",
  );
});

for (const scheme of SCHEMES)
  test(`F-713 UX-20 UX-26 ADR-0106: the canvas has a 2 px dot grid in the canvas-dot token, and each tab starts with an icon in ${scheme}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await openThemed(page, scheme);
    const dot = page.locator("circle.react-flow__background-pattern").first();
    // the dot radius is zoom x size / 2 with size 2, so it equals the zoom (the dot is 2 px across at 100%, scaled down to the 0.5 fit floor)
    const radius = Number(await dot.getAttribute("r"));
    expect(radius).toBeGreaterThanOrEqual(0.5 - 0.001);
    expect(Math.abs(radius - (await viewportZoom(page)))).toBeLessThan(0.01);
    await expect(dot).toHaveCSS(
      "fill",
      await tokenColour(page, "--canvas-dot"),
    );
    await expect(
      page.getByRole("tab", { name: "main.nf" }).first().locator("svg").first(),
    ).toBeVisible();
  });

for (const scheme of SCHEMES)
  test(`F-713 UX-26 UX-32 QA-11 QA-12 ADR-0106: the details header has Edit, Code and More icon buttons, and More holds Copy and a danger Delete in ${scheme}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await openThemed(page, scheme);
    await selectNode(page, NODE.wc);
    await detailsReady(page);
    const bar = page.locator(".details-header-actions");
    await expect(bar.getByRole("button")).toHaveCount(3);
    for (const name of ["Edit", "Code", "More"]) {
      const button = bar.getByRole("button", { name, exact: true });
      await expect(button).toHaveClass(/icon-btn/);
      await expect(button.locator("svg")).toBeVisible();
    }
    // no text buttons under the head
    await expect(page.locator(".details-actions")).toHaveCount(0);
    const more = bar.getByRole("button", { name: "More", exact: true });
    await more.focus();
    await page.keyboard.press("Enter");
    const menu = page.getByRole("menu", { name: "More actions" });
    await expect(menu).toBeVisible();
    const items = menu.getByRole("menuitem");
    await expect(items).toHaveText([/^Copy/, /^Delete/]);
    await expect(menu.locator("hr")).toHaveCount(1);
    await expect(items.nth(1)).toHaveClass(/is-danger/);
    await expectNoAxeViolations(
      page,
      `the details header with the More menu open, ${scheme}`,
    );
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(more).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(menu).toBeVisible();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Space");
    await expect(menu).toBeVisible();
    await items.filter({ hasText: "Delete" }).click();
    await expect(node(page, NODE.wc)).toHaveCount(0);
    // the node is gone, so focus goes to the canvas
    await expect(page.locator(".workflow-canvas")).toBeFocused();
  });

for (const scheme of SCHEMES)
  test(`F-713 QA-10 QA-12: axe clean, process selected, theme menu open, node menu open in ${scheme}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await openThemed(page, scheme);
    await selectNode(page, NODE.greeted);
    await detailsReady(page);
    await page.getByRole("button", { name: "Theme", exact: true }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    await expectNoAxeViolations(
      page,
      `the builder with a process selected, ${scheme}`,
    );
    // and with the node's context menu open
    await page.keyboard.press("Escape");
    await node(page, NODE.greeted).focus();
    await page.keyboard.press("Shift+F10");
    await expect(page.getByRole("menu")).toBeVisible();
    await expectNoAxeViolations(
      page,
      `the builder with the node menu open, ${scheme}`,
    );
  });

test(
  "F-713 step 6 @visual: the builder with two templates and a selected process, in light and dark",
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
    for (const scheme of SCHEMES) {
      const shoot = async (page: Page, name: string) => {
        await layoutSettled(page);
        // the registry line carries the snapshot date, which changes with each snapshot
        await baseline(page, testInfo, `${name}-${scheme}.png`, {
          mask: [page.locator(".registry-source")],
        });
      };
      const start = async (template: string) => {
        const page = await freshPage(browser, testInfo, scheme);
        // with persistence granted there is no storage notice: hiding it once the graph is fitted would resize the canvas
        // and fit the graph again
        await grantPersistence(page);
        await page.goto("./");
        await appStarted(page);
        await createFromTemplate(page, template, "visual");
        await canvasReady(page);
        await expect(page.locator(".storage-banner")).toHaveCount(0);
        // "Saving…" shows for a moment after the project is made
        await expect(page.locator(".save-state")).toHaveText(
          "Saved in this browser",
        );
        return page;
      };

      let page = await start("Samplesheet to MultiQC");
      await shoot(page, "design-template-samplesheet-multiqc");
      await selectNode(page, "main.nf#/fastqc");
      await detailsReady(page);
      await page.mouse.move(0, 0);
      await shoot(page, "design-builder-selected");

      page = await start("Hello world");
      await shoot(page, "design-template-hello-world");
    }
    expect(failures, failures.join("\n")).toEqual([]);
  },
);
