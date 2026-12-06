// F-716 end-to-end checks of the meta.yml form, the Files view and the metro map against the MetaYml and FilesMetro
// artboards (ADR 0103, ADR 0110). Colours come from tokens (e2e/tokens.ts); every wait goes past "Loading the form…".
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { expectNoAxeViolations } from "./a11y.ts";
import { canvasReady, openProject } from "./canvas.ts";
import { SCHEMES, type Scheme } from "./design.ts";
import { readProject } from "./engine.ts";
import { expandPath, filesPanel, showFiles, treeRow } from "./files.ts";
import { openPathInUi } from "./markdown.ts";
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
    const config = panel.getByRole("button", { name: "Configuration" });
    const configBox = await box(config);
    expect(Math.round(configBox.x - hostBox.x)).toBe(10);
    await expect(config.locator("svg")).toHaveCount(1);
    const actions = ["New file", "New folder", "Upload files"].map((name) =>
      panel.getByRole("button", { name }),
    );
    let right = configBox.x + configBox.width;
    const middle = configBox.y + configBox.height / 2;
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
