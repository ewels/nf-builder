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
import {
  drawn,
  editorFrame,
  MMD,
  openMetroFixture,
  RENDER_MS,
  station,
} from "./metro.ts";
import { problemsReady } from "./problems.ts";
import { openPage } from "./rail.ts";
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
  test(`F-716 step 4 FI-52 FI-55 UX-27 F-727 in ${scheme}: metro map view`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    test.setTimeout(2 * RENDER_MS);
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize(WIDE);
    await openMetroFixture(page);
    await showFiles(page);
    await expandPath(page, MMD);
    await treeRow(page, MMD).click();
    const editor = page.locator(".metro-editor");
    await drawn(page, "fastqc", "multiqc");
    await expect(page.getByRole("radio", { name: "Map" })).toBeChecked();
    await expect(page.getByRole("radio", { name: "Split" })).toBeVisible();
    await expect(page.getByRole("radio", { name: "Code" })).toBeVisible();
    await expect(page.locator("#page-title")).toHaveText("Metro map");
    await expect(page.locator(".page-path")).toHaveText(MMD);
    await expect(page.locator(".page-bar .badge")).toHaveCount(0);
    // download: the editor's drawing, named metro_map.svg
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download SVG" }).click();
    const saved = await download;
    expect(saved.suggestedFilename()).toBe("metro_map.svg");
    const stream = await saved.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(chunk as Buffer);
    expect(Buffer.concat(chunks).toString("utf8")).toContain(
      'data-station-id="fastqc"',
    );
    // the editor in the frame is nf-metro's
    await expectNoAxeViolations(page, `the metro map view, ${scheme}`, {
      exclude: ["iframe"],
    });
    // modes
    await page.getByRole("radio", { name: "Split" }).click();
    await expect(editor).toBeVisible();
    await expect(page.locator(".monaco-editor").first()).toBeVisible();
    await page.getByRole("radio", { name: "Code" }).click();
    await expect(page.locator(".monaco-editor").first()).toBeVisible();
    await expect(editor).toHaveCount(0);
    await page.getByRole("radio", { name: "Map" }).click();
    // Build from workflow… opens the dialog
    await page.getByRole("button", { name: "Build from workflow…" }).click();
    await expect(
      page.getByRole("dialog", { name: "Build from workflow" }),
    ).toBeVisible();
  });

test("F-716 step 4 FI-54: while the renderer loads the editor says so, not the .mmd text", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.setViewportSize(WIDE);
  // the renderer's files never arrive, so the editor stays in its first-run state
  await page.route("**/metro/314.0.8/**", () => undefined);
  await openMetroFixture(page);
  await openPage(page, "Metro map");
  await expect(editorFrame(page).locator("#boot")).toBeVisible();
  await expect(editorFrame(page).locator("#boot-msg")).toContainText("Loading");
  // nor the .mmd text anywhere on the page
  await expect(page.locator("body")).not.toContainText("%%metro");
});

test("F-716 step 4 FI-55: the editor on the Metro map page is not cut off", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  test.setTimeout(2 * RENDER_MS);
  await page.setViewportSize(WIDE);
  await openMetroFixture(page);
  await openPage(page, "Metro map");
  await drawn(page, "fastqc", "multiqc");
  for (const id of ["fastqc", "multiqc"])
    await expect(station(page, id)).toBeInViewport();
  const inside = await page.locator(".metro-frame").evaluate((frame) => {
    const box = frame.getBoundingClientRect();
    const pane = (
      frame.closest(".page-panel") as HTMLElement
    ).getBoundingClientRect();
    return (
      box.width > 0 &&
      box.height > 0 &&
      box.right <= pane.right + 1 &&
      box.bottom <= pane.bottom + 1
    );
  });
  expect(inside).toBe(true);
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

      // the metro map in the editor
      page = await freshPage(browser, testInfo, scheme, WIDE);
      await grantPersistence(page);
      await openMetroFixture(page);
      await showFiles(page);
      await expandPath(page, MMD);
      await treeRow(page, MMD).click();
      await drawn(page, "fastqc", "multiqc");
      await problemsReady(page).waitFor();
      await baseline(page, `design-files-metro-page-${scheme}.png`);
      await page.context().close();

      // the editor while the renderer loads: its files never arrive
      page = await freshPage(browser, testInfo, scheme, WIDE);
      await grantPersistence(page);
      await page.route("**/metro/314.0.8/**", () => undefined);
      await openMetroFixture(page);
      await openPage(page, "Metro map");
      await expect(editorFrame(page).locator("#boot")).toBeVisible();
      await baseline(page, `design-metro-drawing-${scheme}.png`, {
        target: page.locator(".metro-editor"),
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
