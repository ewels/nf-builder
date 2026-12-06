import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { VISUAL_TAG } from "./browsers.ts";
import {
  canvasReady,
  clickEmptyCanvas,
  expectBaseline,
  layoutSettled,
  NODE,
  node,
  openFixture,
  openProject,
  selectNode,
} from "./canvas.ts";
import { edgeMidpoint } from "./connect.ts";
import {
  heightOf,
  SCHEMES,
  type Scheme,
  style,
  tokenShadow,
} from "./design.ts";
import { readProject } from "./engine.ts";
import {
  horizontalOverflow,
  NOTE_TEXT,
  openStoredCanvas,
  readOnlyNote,
  resize,
  visibleControls,
} from "./read-only.ts";
import { tokenColour } from "./tokens.ts";

const PLUGIN_CONFIG = "plugins {\n    id 'nf-schema@3.1.0'\n}\n";

async function openThemed(page: Page, scheme: Scheme): Promise<void> {
  await page.emulateMedia({ colorScheme: scheme });
  await page.goto("./");
  await openFixture(page);
  await canvasReady(page);
  await layoutSettled(page);
}

for (const scheme of SCHEMES) {
  test(`F-708 step 1 UX-01 UX-02 UX-03: the shell follows the design in ${scheme}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("./");
    await openProject(page, [
      ...readProject(join(REPO_ROOT, "tools/oracle/cases/f205-canvas")),
      { path: "nextflow.config", text: PLUGIN_CONFIG },
    ]);
    await canvasReady(page);
    await layoutSettled(page);
    const colour = (name: string) => tokenColour(page, name);

    const banner = page.getByRole("banner");
    await expect(banner).toHaveCSS(
      "background-color",
      await colour("--surface"),
    );
    expect(await heightOf(banner)).toBe(44);
    await expect(banner).toHaveCSS(
      "border-bottom-color",
      await colour("--border"),
    );
    const mark = banner.getByRole("img", { name: "Nextflow" });
    await expect(mark).toBeVisible();
    await expect(mark).toHaveCSS("color", await colour("--brand"));
    await expect(mark.locator("path")).toHaveCount(4);
    await expect(mark.locator("path").first()).toHaveCSS(
      "fill",
      await colour("--brand"),
    );
    await expect(banner.getByRole("heading", { level: 1 })).toHaveText(
      "nf-builder",
    );

    const left = page.getByRole("complementary", {
      name: "Components and files",
    });
    const details = page.getByRole("complementary", { name: "Details" });
    for (const column of [left, details]) {
      await expect(column).toHaveCSS(
        "background-color",
        await colour("--surface"),
      );
      expect(await heightOf(column.locator(".column-header"))).toBe(34);
    }

    await expect(page.locator(".tab-strip")).toHaveCSS(
      "background-color",
      await colour("--surface-2"),
    );
    const selected = page.locator(".workflow-tab[aria-selected='true']");
    await expect(selected).toHaveCSS(
      "background-color",
      await colour("--surface"),
    );
    expect(await style(selected, "background-color", "::after")).toBe(
      await colour("--accent"),
    );
    expect(await style(selected, "height", "::after")).toBe("2px");
    await expect(page.locator(".workflow-canvas .react-flow")).toHaveCSS(
      "background-color",
      await colour("--canvas-bg"),
    );

    const controls = page.locator(".react-flow__controls");
    expect(await style(controls, "flex-direction")).toBe("row");
    expect(await style(controls, "box-shadow")).toBe(
      await tokenShadow(page, "--shadow-2"),
    );
    const names = await controls
      .getByRole("button")
      .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
    expect(names).toEqual([
      "Zoom out",
      "Zoom in",
      "Fit view",
      "Auto-layout all nodes",
      "Port labels",
    ]);
    await expect(controls.locator(".canvas-zoom-level")).toHaveText(
      /^(Zoom level )?\d+%$/,
    );
    const pane = await page.locator(".workflow-canvas").boundingBox();
    const bar = await controls.boundingBox();
    if (pane === null || bar === null) throw new Error("no boxes");
    expect(bar.x - pane.x).toBeLessThan(pane.width / 2);
    expect(bar.y - pane.y).toBeGreaterThan(pane.height / 2);

    await expect(page.locator(".plugin-strip")).toBeVisible();
    await expect(page.locator(".panel-bar")).toHaveCSS("position", "absolute");
    for (const floating of [
      page.locator(".breadcrumb"),
      page.locator(".plugin-strip"),
    ]) {
      const box = await floating.boundingBox();
      if (box === null) throw new Error("no box");
      expect(box.x - pane.x).toBeLessThan(pane.width / 2);
      expect(box.y - pane.y).toBeLessThan(pane.height / 2);
      await expect(floating).toHaveCSS(
        "background-color",
        await colour("--surface"),
      );
      expect(await style(floating, "box-shadow")).toBe(
        await tokenShadow(page, "--shadow-2"),
      );
    }

    await selectNode(page, NODE.greeted);
    expect(await heightOf(details.locator(".column-header"))).toBe(34);
    // a single node's Copy and Delete moved into the header's More menu (ADR 0106)
    await expect(details.locator(".details-actions")).toHaveCount(0);
    await expect(details.locator(".details-header-actions button")).toHaveCount(
      3,
    );

    await page.evaluate(() =>
      (
        window as unknown as {
          nfBuilderEngine: {
            writeFiles(f: { path: string; text: string }[]): Promise<unknown>;
          };
        }
      ).nfBuilderEngine.writeFiles([
        { path: "broken.nf", text: "process {\n" },
      ]),
    );
    const problems = page.locator("#status-problems");
    await expect(problems).toHaveAttribute("data-severity", "error", {
      timeout: 15000,
    });
    const status = page.getByRole("contentinfo");
    await expect(status).toHaveCSS(
      "background-color",
      await colour("--surface-2"),
    );
    expect(await heightOf(status)).toBe(26);
    await expect(problems).toHaveCSS("color", await colour("--danger-text"));
    await expect(
      problems.locator('[data-severity-icon="error"]'),
    ).toBeVisible();
    await expect(problems).toContainText(/\d+ problems?/);

    await problems.click();
    const panel = page.locator("main #problems-panel");
    await expect(panel.locator(".problems-header")).toHaveCSS(
      "background-color",
      await colour("--surface-2"),
    );
    const tab = panel.getByRole("tab", { selected: true });
    await expect(tab).toHaveCSS("border-bottom-width", "2px");
    await expect(tab).toHaveCSS(
      "border-bottom-color",
      await colour("--accent"),
    );
  });

  test(`F-708 step 2 UX-21 UX-22 UX-24 QA-12: nodes show their kind in the strip and channels differ by shape and dash in ${scheme}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await openThemed(page, scheme);
    const colour = (name: string) => tokenColour(page, name);
    const cards: [string, string, string][] = [
      [NODE.greeted, "process", "process"],
      [NODE.wc, "process", "module"],
      [NODE.shouted, "workflow", "workflow"],
      [NODE.names, "factory", "factory"],
      [NODE.params, "param", "params"],
      [NODE.output, "output", "output"],
      [NODE.code, "code", "code"],
    ];
    for (const [id, kind, word] of cards) {
      const card = node(page, id).locator(".canvas-node");
      const strip = card.locator(".canvas-node-strip");
      await expect(card, id).toHaveClass(new RegExp(`kind-${kind}`));
      await expect(card, id).toHaveCSS(
        "background-color",
        await colour("--surface"),
      );
      await expect(strip, id).toHaveCSS(
        "background-color",
        await colour(`--kind-${kind}-bg`),
      );
      await expect(strip, id).toHaveCSS(
        "color",
        await colour(`--kind-${kind}-fg`),
      );
      await expect(strip.locator(".canvas-node-kind"), id).toHaveText(
        new RegExp(`^${word}$`, "i"),
      );
      await expect(strip.locator("[data-glyph] svg"), id).toBeVisible();
    }
    // the chain is a pill: the whole pill takes the kind colours
    const pill = node(page, NODE.total).locator(".canvas-node");
    await expect(pill).toHaveClass(/kind-operator/);
    await expect(pill).toHaveCSS(
      "background-color",
      await colour("--kind-operator-bg"),
    );
    await expect(pill).toHaveCSS("color", await colour("--kind-operator-fg"));
    await expect(pill.locator(".canvas-pill-prefix")).toHaveText(/^operator$/i);
    await expect(pill.locator("[data-glyph] svg")).toBeVisible();
    for (const word of await page
      .locator(".canvas-node-kind, .canvas-pill-prefix")
      .allTextContents())
      expect(word.trim()).not.toBe("");

    const handle = (cls: string) =>
      page.locator(`.react-flow__handle.is-${cls}`).first();
    for (const shape of ["value", "plain"]) {
      expect(await style(handle(shape), "transform"), shape).not.toMatch(
        /^matrix\(1, 0, 0, 1,/,
      );
      expect(
        Number.parseFloat(await style(handle(shape), "border-top-left-radius")),
        shape,
      ).toBeLessThanOrEqual(2);
    }
    expect(await style(handle("channel"), "transform")).toMatch(
      /^matrix\(1, 0, 0, 1, /,
    );
    expect(await style(handle("channel"), "border-top-left-radius")).toMatch(
      /^(50%|5px|999px)/,
    );

    const path = (cls: string) =>
      page.locator(`.react-flow__edge-path.edge-${cls}`).first();
    expect(await style(path("value"), "stroke-dasharray")).toMatch(
      /^6(px)?[ ,]+4(px)?$/,
    );
    expect(await style(path("value"), "stroke")).toBe(
      await colour("--edge-value"),
    );
    expect(await style(path("channel"), "stroke-dasharray")).toBe("none");
    expect(await style(path("channel"), "stroke")).toBe(await colour("--edge"));
    expect(await style(path("plain"), "stroke-dasharray")).toMatch(
      /^1(px)?[ ,]+4(px)?$/,
    );

    await selectNode(page, NODE.greeted);
    const card = node(page, NODE.greeted).locator(".canvas-node");
    await expect(card).toHaveCSS(
      "border-top-color",
      await colour("--selection"),
    );
    expect(await style(card, "box-shadow")).toContain(
      await colour("--selection"),
    );
    await clickEmptyCanvas(page);
    const at = await edgeMidpoint(page.locator(".react-flow__edge").first());
    await page.mouse.click(at.x, at.y);
    await expect(
      page.locator(".react-flow__edge-path.is-selected").first(),
    ).toHaveCSS("stroke", await colour("--selection"));
  });

  test(`F-708 step 3 UX-04: read-only shows a Read-only badge and an info note in ${scheme}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await page.emulateMedia({ colorScheme: scheme });
    await openStoredCanvas(page, "Design project");
    const colour = (name: string) => tokenColour(page, name);
    for (const width of [900, 600]) {
      await resize(page, { width, height: 800 });
      await expect(readOnlyNote(page)).toHaveText(NOTE_TEXT);
      const badge = page.getByRole("banner").locator(".read-only-badge");
      await expect(badge).toHaveText("Read-only");
      await expect(badge).toBeVisible();
      await expect(badge).not.toHaveAttribute("tabindex", /.*/);
      expect(await visibleControls(page)).not.toContain("span: Read-only");
      await expect(
        page.getByRole("complementary", { name: "Components and files" }),
      ).toHaveCount(0);
      await expect(page.locator(".read-only-note")).toHaveCSS(
        "background-color",
        await colour("--info-subtle"),
      );
      await expect(readOnlyNote(page)).toHaveCSS(
        "color",
        await colour("--info-text"),
      );
      await readOnlyNote(page).focus();
      await expect(readOnlyNote(page)).toBeFocused();
      const details = await page
        .getByRole("complementary", { name: "Details" })
        .boundingBox();
      const pane = await page.locator(".workflow-canvas").boundingBox();
      if (details === null || pane === null) throw new Error("no boxes");
      if (width === 900)
        expect(details.x).toBeGreaterThanOrEqual(pane.x + pane.width - 1);
      else expect(details.y).toBeGreaterThanOrEqual(pane.y + pane.height - 1);
      expect(await horizontalOverflow(page)).toBe(0);
    }
  });
}

test(
  "F-708 step 1 @visual: the builder in light and dark",
  {
    tag: VISUAL_TAG,
  },
  async ({ page }, testInfo) => {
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
      await openThemed(page, scheme);
      await selectNode(page, NODE.greeted);
      await baseline(page, testInfo, `design-builder-${scheme}.png`);
    }
    expect(failures, failures.join("\n")).toEqual([]);
  },
);
