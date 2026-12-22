// F-716 end-to-end checks of the meta.yml form, the Files view and the metro map against the MetaYml and FilesMetro
// artboards (ADR 0103, ADR 0110). Colours come from tokens (e2e/tokens.ts); every wait goes past "Loading the form…".
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { expectNoAxeViolations } from "./a11y.ts";
import { VISUAL_TAG } from "./browsers.ts";
import {
  canvasReady,
  expectBaseline,
  layoutSettled,
  openProject,
} from "./canvas.ts";
import { freshPage, SCHEMES, type Scheme } from "./design.ts";
import { readProject } from "./engine.ts";
import { expandPath, filesPanel, showFiles, treeRow } from "./files.ts";
import { openStoredFixture } from "./history.ts";
import { openPathInUi } from "./markdown.ts";
import { MMD, openMetroFixture, SVG } from "./metro.ts";
import { problemsReady } from "./problems.ts";
import { readFile } from "./projects.ts";
import { WIDE } from "./read-only.ts";
import { tokenColour } from "./tokens.ts";

const CASES = join(REPO_ROOT, "tools/oracle/cases");
const INPUTS = join(CASES, "f604-inputs");
const META = "modules/local/legacy_count/meta.yml";

async function openMeta(page: Page, scheme: Scheme): Promise<void> {
  await page.emulateMedia({ colorScheme: scheme });
  await page.setViewportSize(WIDE);
  await page.goto("./");
  await openProject(page, readProject(INPUTS));
  await canvasReady(page);
  expect(await openPathInUi(page, META)).toBe("file");
  const form = page.locator('[data-spec-state="ready"]');
  await expect(form).toBeVisible();
  await expect(form.getByText("Loading the form…")).toHaveCount(0);
}

test("F-716 step 2 FI-20: the meta.yml details show the mono path, 'Module spec (YAML)' and the warning-tinted problem note", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openMeta(page, "light");
  const details = page.getByRole("complementary", { name: "Details" });
  const name = details.locator(".details-name");
  await expect(name).toHaveText(META);
  await expect(name).toHaveCSS("font-family", /mono|Mono/i);
  await expect(details.locator(".details-kind")).toHaveText(
    "Module spec (YAML)",
  );
  const note = details.locator(".details-problem-note");
  await expect(note).toContainText("problem");
  await expect(note).toHaveCSS(
    "background-color",
    await tokenColour(page, "--warning-subtle"),
  );
  await expect(note).toHaveCSS(
    "color",
    await tokenColour(page, "--warning-text"),
  );
});

for (const scheme of SCHEMES)
  test(`F-716 step 1 QA-10 in ${scheme}: the meta.yml layout`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await openMeta(page, scheme);
    const pane = page.locator(".spec-pane");
    const editor = pane.locator(".spec-editor");
    // the banner is above the Module card, in the info tint, with its button at the right edge
    const banner = editor.locator(".notice");
    const moduleCard = editor.locator('section.card[aria-label="Module"]');
    await expect(banner).toBeVisible();
    await expect(banner).toHaveCSS(
      "background-color",
      await tokenColour(page, "--info-subtle"),
    );
    const bannerBox = (await banner.boundingBox()) as NonNullable<
      Awaited<ReturnType<typeof banner.boundingBox>>
    >;
    const moduleBox = (await moduleCard.boundingBox()) as typeof bannerBox;
    expect(bannerBox.y + bannerBox.height).toBeLessThanOrEqual(moduleBox.y);
    const button = (await banner
      .getByRole("button", { name: "Review update" })
      .boundingBox()) as typeof bannerBox;
    expect(
      bannerBox.x + bannerBox.width - (button.x + button.width),
    ).toBeLessThanOrEqual(16);
    // Module and Tools cards have a .caps head
    for (const name of ["Module", "Tools"])
      await expect(
        editor.locator(`section.card[aria-label="${name}"] .caps`).first(),
      ).toHaveText(name);
    // labels share one x and every control starts 144 px (132 + 12) after the row's left edge
    const rows = await editor.locator(".form-row").evaluateAll((els) =>
      els.map((el) => {
        const row = el.getBoundingClientRect();
        const label = el.querySelector("label")?.getBoundingClientRect();
        const control = el
          .querySelector("input, textarea, .chip-input")
          ?.getBoundingClientRect();
        return {
          labelX: Math.round(label?.left ?? -1),
          offset: Math.round((control?.left ?? -1) - row.left),
        };
      }),
    );
    expect(rows.length).toBeGreaterThan(8);
    for (const r of rows) expect(r.offset).toBe(144);
    for (const group of ["Module", "Tools"]) {
      const xs = await editor
        .locator(`section[aria-label="${group}"] .form-row > label`)
        .evaluateAll((els) =>
          els.map((el) => Math.round(el.getBoundingClientRect().left)),
        );
      expect(new Set(xs).size).toBe(1);
    }
    // the Name input is mono
    const mono = await page.evaluate(() => {
      const probe = document.createElement("span");
      probe.style.fontFamily = "var(--font-mono)";
      document.body.append(probe);
      const family = getComputedStyle(probe).fontFamily;
      probe.remove();
      return family;
    });
    await expect(editor.getByLabel("Name", { exact: true })).toHaveCSS(
      "font-family",
      mono,
    );
    // chips are 22 px tall, with a Remove button inside the field box
    const chip = editor.locator(".chip").first();
    expect(
      Math.round(((await chip.boundingBox()) as typeof bannerBox).height),
    ).toBe(22);
    const field = (await editor
      .getByRole("group", { name: "Keywords" })
      .boundingBox()) as typeof bannerBox;
    const remove = (await editor
      .getByRole("button", { name: "Remove count" })
      .boundingBox()) as typeof bannerBox;
    expect(remove.x).toBeGreaterThanOrEqual(field.x);
    expect(remove.x + remove.width).toBeLessThanOrEqual(field.x + field.width);
    // Add tool at the right end of the Tools head in the accent colour; Remove tool on the name's line in danger-text
    const toolsHead = editor.locator(
      'section[aria-label="Tools"] .spec-card-head',
    );
    const head = (await toolsHead.boundingBox()) as typeof bannerBox;
    const add = toolsHead.getByRole("button", { name: "Add tool" });
    const addBox = (await add.boundingBox()) as typeof bannerBox;
    expect(head.x + head.width - (addBox.x + addBox.width)).toBeLessThanOrEqual(
      20,
    );
    await expect(add).toHaveCSS("color", await tokenColour(page, "--accent"));
    const toolName = (await editor
      .locator(".spec-tool-name")
      .first()
      .boundingBox()) as typeof bannerBox;
    const removeTool = editor
      .getByRole("button", { name: /Remove tool/ })
      .first();
    const removeBox = (await removeTool.boundingBox()) as typeof bannerBox;
    expect(
      Math.abs(
        removeBox.y + removeBox.height / 2 - (toolName.y + toolName.height / 2),
      ),
    ).toBeLessThan(6);
    await expect(removeTool).toHaveCSS(
      "color",
      await tokenColour(page, "--danger-text"),
    );
    // an empty field says "Not set"
    await expect(editor.getByPlaceholder("Not set").first()).toBeVisible();
    // the column is at most 760 px wide and centred in the pane
    const col = (await editor.boundingBox()) as typeof bannerBox;
    const paneBox = (await pane.boundingBox()) as typeof bannerBox;
    expect(col.width).toBeLessThanOrEqual(760);
    expect(
      Math.abs(
        col.x - paneBox.x - (paneBox.x + paneBox.width - (col.x + col.width)),
      ),
    ).toBeLessThanOrEqual(24);
    await expectNoAxeViolations(page, `the meta.yml form, ${scheme}`, {
      include: ".spec-pane",
    });
  });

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

const withConfig = (files: ReturnType<typeof readProject>) => [
  ...files,
  { path: "nextflow.config", text: "process.cpus = 1\n" },
];

for (const scheme of SCHEMES)
  test(`F-716 step 3 UX-16 QA-10 in ${scheme}: Files layout`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize(WIDE);
    await page.goto("./");
    await openProject(page, withConfig(readProject(INPUTS)));
    await canvasReady(page);
    await showFiles(page);
    const panel = filesPanel(page);
    const host = panel.locator("[data-file-drop]");
    const box = async (loc: ReturnType<typeof page.locator>) =>
      (await loc.boundingBox()) as {
        x: number;
        y: number;
        width: number;
        height: number;
      };
    const hostBox = await box(host);
    const actions = ["New file", "New folder", "Upload files"].map((name) =>
      panel.getByRole("button", { name }),
    );
    // no Configuration button (ADR 0132): the three actions sit together at the right
    await expect(
      panel.getByRole("button", { name: "Configuration" }),
    ).toHaveCount(0);
    const first = await box(actions[0] as ReturnType<typeof page.locator>);
    const last = await box(actions[2] as ReturnType<typeof page.locator>);
    expect(Math.round(hostBox.x + hostBox.width - (last.x + last.width))).toBe(
      10,
    );
    let right = first.x - 1;
    const middle = first.y + first.height / 2;
    for (const action of actions) {
      await expect(action).toHaveClass(/icon-btn-outline/);
      const a = await box(action);
      expect(Math.round(a.width)).toBe(24);
      expect(Math.round(a.height)).toBe(24);
      expect(Math.abs(a.y + a.height / 2 - middle)).toBeLessThan(3);
      expect(a.x).toBeGreaterThan(right - 1);
      right = a.x + a.width;
    }
    // the tree: 26 px rows, mono file names, sans folders, 16 px per level, accent tint on the selected row
    await expandPath(page, "modules/local/legacy_count/meta.yml");
    const heights = await panel
      .getByRole("treeitem")
      .evaluateAll((els) =>
        els.map((el) => Math.round(el.getBoundingClientRect().height)),
      );
    expect(heights.length).toBeGreaterThan(5);
    for (const h of heights) expect(h).toBe(26);
    const family = (path: string) =>
      treeRow(page, path)
        .locator(".file-name")
        .evaluate((el) => getComputedStyle(el).fontFamily);
    expect(await family("modules/local/legacy_count/meta.yml")).toContain(
      "Mono",
    );
    expect(await family("modules")).not.toContain("Mono");
    const iconX = async (path: string) =>
      Math.round((await box(treeRow(page, path).locator("svg"))).x);
    const x1 = await iconX("modules");
    const x2 = await iconX("modules/local");
    const x3 = await iconX("modules/local/legacy_count");
    expect(x2 - x1).toBe(16);
    expect(x3 - x2).toBe(16);
    await treeRow(page, "modules/local/legacy_count/meta.yml").focus();
    await expect(
      treeRow(page, "modules/local/legacy_count/meta.yml"),
    ).toHaveCSS("background-color", await tokenColour(page, "--accent-subtle"));
    // the drop text shows only during a file drag
    await expect(panel.locator(".files-hint")).toHaveCount(0);
    const drag = (type: string) =>
      host.evaluate((el, t) => {
        const transfer = new DataTransfer();
        transfer.items.add(new File(["x"], "a.txt"));
        el.dispatchEvent(
          new DragEvent(t, {
            bubbles: true,
            cancelable: true,
            dataTransfer: transfer,
          }),
        );
      }, type);
    await drag("dragenter");
    await expect(panel.locator(".files-hint")).toBeVisible();
    await host.evaluate((el) =>
      el.dispatchEvent(
        new DragEvent("dragleave", {
          bubbles: true,
          relatedTarget: document.body,
        }),
      ),
    );
    await expect(panel.locator(".files-hint")).toHaveCount(0);
    await expectNoAxeViolations(page, `the Files panel, ${scheme}`, {
      include: "#left-panel-files",
    });
  });

for (const scheme of SCHEMES)
  test(`F-716 step 4 FI-52 FI-55 UX-27 in ${scheme}: metro map view`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize(WIDE);
    await openMetroFixture(page, { outOfDate: true });
    await showFiles(page);
    await expandPath(page, MMD);
    await treeRow(page, MMD).click();
    const pane = page.locator(".metro-pane");
    await expect(pane).toBeVisible();
    await expect(pane).toHaveAttribute("data-metro-status", "idle");
    await expect(page.getByRole("radio", { name: "Preview" })).toBeChecked();
    await expect(page.getByRole("radio", { name: "Split" })).toBeVisible();
    await expect(page.getByRole("radio", { name: "Code" })).toBeVisible();
    // the badge in the panel bar and the banner in the pane
    const badge = page.locator(".panel-bar .badge");
    await expect(badge).toHaveText("Out of date");
    await expect(badge).toHaveCSS(
      "background-color",
      await tokenColour(page, "--warning-subtle"),
    );
    const banner = pane.locator(".notice");
    await expect(banner).toContainText(
      "The entry workflow changed since this map was drawn.",
    );
    // the image is the stored SVG through a blob: URL
    const image = pane.locator("img.metro-map-image");
    await expect(image).toBeVisible();
    expect(await image.getAttribute("src")).toMatch(/^blob:/);
    await expect
      .poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth))
      .toBeGreaterThan(0);
    // zoom
    const width = async () => (await image.boundingBox())?.width ?? 0;
    const w1 = await width();
    await pane.getByRole("button", { name: "Zoom in" }).click();
    await expect.poll(width).toBeCloseTo(w1 * 1.5, -1);
    await pane.getByRole("button", { name: "Zoom out" }).click();
    await expect.poll(width).toBeCloseTo(w1, -1);
    // the toolbar sits at the bottom left
    const stage = (await pane.boundingBox()) as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    const bar = (await pane
      .locator(".metro-toolbar")
      .boundingBox()) as typeof stage;
    expect(Math.round(bar.x - stage.x)).toBe(12);
    expect(Math.round(stage.y + stage.height - (bar.y + bar.height))).toBe(12);
    // download: the stored SVG, named metro_map.svg
    const download = page.waitForEvent("download");
    await pane.getByRole("button", { name: "Download SVG" }).click();
    const saved = await download;
    expect(saved.suggestedFilename()).toBe("metro_map.svg");
    const stream = await saved.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(chunk as Buffer);
    expect(Buffer.concat(chunks).toString("utf8")).toBe(
      await readFile(page, SVG),
    );
    // the details: kind, where the map comes from, Regenerate… and the link
    const details = page.getByRole("complementary", { name: "Details" });
    await expect(details.locator(".details-kind")).toHaveText(
      "Metro map (nf-metro)",
    );
    await expect(details).toContainText(
      "Edited by hand, so it no longer follows the canvas.",
    );
    await expect(
      details.getByRole("button", { name: "Regenerate…" }),
    ).toBeVisible();
    const about = details.getByRole("link", { name: "About nf-metro" });
    await expect(about).toHaveAttribute(
      "href",
      "https://github.com/seqeralabs/nf-metro",
    );
    await expect(about).toHaveAttribute("target", "_blank");
    await expectNoAxeViolations(page, `the metro map view, ${scheme}`);
    // modes
    await page.getByRole("radio", { name: "Split" }).click();
    await expect(pane).toBeVisible();
    await expect(page.locator(".monaco-editor").first()).toBeVisible();
    await page.getByRole("radio", { name: "Code" }).click();
    await expect(page.locator(".monaco-editor").first()).toBeVisible();
    await expect(page.locator(".metro-pane")).toHaveCount(0);
    await page.getByRole("radio", { name: "Preview" }).click();
    // Regenerate… opens the dialog
    await page
      .locator(".metro-pane .notice")
      .getByRole("button", { name: "Regenerate…" })
      .click();
    await expect(
      page.getByRole("dialog", { name: "Regenerate metro map" }),
    ).toBeVisible();
  });

test("F-716 step 4 FI-54: while the metro map is drawn the view and the details show the spinner and 'Drawing the metro map…', not the .mmd text", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.setViewportSize(WIDE);
  // the renderer's files never arrive, so the drawing stays in its first-run state
  await page.route("**/metro/**", () => undefined);
  await openMetroFixture(page, { svg: false });
  const details = page.getByRole("complementary", { name: "Details" });
  const detailsMap = details.locator("section.metro-map");
  await expect(detailsMap).toHaveAttribute("data-metro-status", "loading", {
    timeout: 20_000,
  });
  await expect(detailsMap.getByRole("status")).toContainText(
    "Drawing the metro map…",
  );
  await expect(detailsMap).toContainText("First run loads nf-metro (about");
  await expect(page.locator("pre.metro-map-source")).toHaveCount(0);
  // the tab shows the same
  await showFiles(page);
  await expandPath(page, MMD);
  await treeRow(page, MMD).click();
  const pane = page.locator(".metro-pane");
  await expect(pane).toHaveAttribute("data-metro-status", "loading");
  await expect(pane.getByRole("status")).toContainText(
    "Drawing the metro map…",
  );
  await expect(pane).toContainText("First run loads nf-metro (about");
  await expect(pane.locator(".spinner")).toBeVisible();
  await expect(page.locator("pre.metro-map-source")).toHaveCount(0);
});

test("F-716 step 4 FI-55: the map in the entry workflow's details pane is not cut off", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.setViewportSize(WIDE);
  await openMetroFixture(page);
  const details = page.getByRole("complementary", { name: "Details" });
  const image = details.locator("img.metro-map-image");
  await expect(image).toBeVisible();
  await expect
    .poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBeGreaterThan(0);
  const measure = () =>
    image.evaluate((el: HTMLImageElement) => {
      const column = el.closest(".column-body") as HTMLElement;
      const box = el.getBoundingClientRect();
      const view = column.getBoundingClientRect();
      const style = getComputedStyle(column);
      const inner =
        column.clientWidth -
        parseFloat(style.paddingLeft) -
        parseFloat(style.paddingRight);
      return {
        aspect: box.width / box.height,
        natural: el.naturalWidth / el.naturalHeight,
        width: box.width,
        height: box.height,
        inner,
        clientHeight: column.clientHeight,
        inside:
          box.left >= view.left - 1 &&
          box.right <= view.right + 1 &&
          box.top >= view.top - 1 &&
          box.bottom <= view.bottom + 1,
      };
    });
  await image.scrollIntoViewIfNeeded();
  const m = await measure();
  expect(Math.abs(m.aspect / m.natural - 1)).toBeLessThan(0.01);
  expect(m.width).toBeLessThanOrEqual(m.inner + 1);
  expect(m.height).toBeLessThanOrEqual(m.clientHeight);
  expect(m.inside).toBe(true);
});

test(
  "F-716 step 5 @visual: meta.yml form, Files view and metro map in light and dark",
  { tag: VISUAL_TAG },
  async ({ browser }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    test.setTimeout(180_000);
    // Collect every mismatch so one CI run yields every -actual.png (ADR 0021).
    const failures: string[] = [];
    const baseline = async (
      page: Page,
      name: string,
      options: Parameters<typeof expectBaseline>[3] = {},
    ): Promise<void> => {
      try {
        // no focused control may show a tooltip in the shot
        await page.evaluate(() =>
          (document.activeElement as HTMLElement | null)?.blur(),
        );
        await page.mouse.move(0, 0);
        await expect(page.getByRole("tooltip")).toHaveCount(0);
        // "Saving…" shows for a moment after each change, and the header is in the shot
        await expect(page.locator(".save-state")).toHaveText(
          "Saved in this browser",
        );
        await layoutSettled(page);
        await expectBaseline(page, testInfo, name, {
          // the registry line carries the snapshot date, which changes with each snapshot
          mask: [page.locator(".registry-source")],
          ...options,
        });
      } catch (error) {
        failures.push(String(error));
      }
    };
    for (const scheme of SCHEMES) {
      // the meta.yml form, with the update banner and the problem note
      let page = await freshPage(browser, testInfo, scheme, WIDE);
      await grantPersistence(page);
      await openStoredFixture(page, "visual-meta", INPUTS);
      await showFiles(page);
      await expandPath(page, META);
      await treeRow(page, META).click();
      const form = page.locator('[data-spec-state="ready"]');
      await expect(form).toBeVisible();
      await expect(form.getByText("Loading the form…")).toHaveCount(0);
      await expect(form.locator(".notice")).toBeVisible();
      await problemsReady(page).waitFor();
      await expect(page.locator(".details-problem-note")).toBeVisible();
      await baseline(page, `design-meta-yml-page-${scheme}.png`);
      await page.context().close();

      // the metro map, out of date
      page = await freshPage(browser, testInfo, scheme, WIDE);
      await grantPersistence(page);
      await openMetroFixture(page, { outOfDate: true });
      await showFiles(page);
      await expandPath(page, MMD);
      await treeRow(page, MMD).click();
      const pane = page.locator(".metro-pane");
      await expect(pane).toHaveAttribute("data-metro-status", "idle");
      const image = pane.locator("img.metro-map-image");
      await expect(image).toBeVisible();
      await expect
        .poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth))
        .toBeGreaterThan(0);
      await expect(page.locator(".panel-bar .badge")).toBeVisible();
      await problemsReady(page).waitFor();
      await baseline(page, `design-files-metro-page-${scheme}.png`);
      await page.context().close();

      // the metro map being drawn: the renderer's files never arrive
      page = await freshPage(browser, testInfo, scheme, WIDE);
      await grantPersistence(page);
      await page.route("**/metro/**", () => undefined);
      await openMetroFixture(page, { svg: false });
      await showFiles(page);
      await expandPath(page, MMD);
      await treeRow(page, MMD).click();
      const drawing = page.locator(".metro-pane");
      await expect(drawing).toHaveAttribute("data-metro-status", "loading", {
        timeout: 20_000,
      });
      await expect(drawing.locator(".spinner")).toBeVisible();
      await baseline(page, `design-metro-drawing-${scheme}.png`, {
        target: drawing,
      });
      await page.context().close();

      // the Files panel during a file drag
      page = await freshPage(browser, testInfo, scheme, WIDE);
      await grantPersistence(page);
      await openStoredFixture(page, "visual-drop", INPUTS);
      await showFiles(page);
      const host = filesPanel(page).locator("[data-file-drop]");
      await host.evaluate((el) => {
        const transfer = new DataTransfer();
        transfer.items.add(new File(["x"], "a.txt"));
        el.dispatchEvent(
          new DragEvent("dragenter", {
            bubbles: true,
            cancelable: true,
            dataTransfer: transfer,
          }),
        );
      });
      await expect(filesPanel(page).locator(".files-hint")).toBeVisible();
      await baseline(page, `design-files-drop-${scheme}.png`, {
        target: filesPanel(page),
      });
      await page.context().close();
    }
    expect(failures, failures.join("\n")).toEqual([]);
  },
);
