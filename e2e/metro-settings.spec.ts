// F-723 (FI-50 to FI-55): the Map settings strip under the metro map. Every setting is one undo step, the drawing follows,
// and the settings survive regeneration.
import { expect, type Locator, type Page, test } from "@playwright/test";
import { expectNoAxeViolations } from "./a11y.ts";
import { VISUAL_TAG } from "./browsers.ts";
import { canvasReady, layoutSettled } from "./canvas.ts";
import {
  baselineCollector,
  freshPage,
  grantPersistence,
  SCHEMES,
} from "./design.ts";
import {
  goldenFile,
  MMD,
  markedSvg,
  openMetroFixture,
  SVG,
  svgIsCurrent,
  withMarker,
} from "./metro.ts";
import { problemsReady } from "./problems.ts";
import { appStarted, readFile } from "./projects.ts";
import { openPage } from "./rail.ts";
import { createFromTemplate } from "./templates.ts";

const RENDER_MS = 150_000;

const proc = (name: string) =>
  `process ${name} {\n    input:\n    val x\n\n    output:\n    val y\n\n    script:\n    '${name}'\n}\n`;
const NAMES = ["FETCH", "FASTQC", "TRIM", "ALIGN", "REPORT"];
/** FETCH to TRIM to ALIGN is the main line; `extra` calls add more lines. */
const mainNf = (...extra: string[]) =>
  [
    ...NAMES.map(proc),
    "workflow {",
    "    raw = FETCH(channel.of(1))",
    ...extra.map((call) => `    ${call}`),
    "    FASTQC(raw)",
    "    trimmed = TRIM(raw)",
    "    ALIGN(trimmed)",
    "}",
    "",
  ].join("\n");

const write = (page: Page, path: string, text: string) =>
  page.evaluate(
    (file) =>
      (
        window as unknown as {
          nfBuilderEngine: {
            writeFiles(f: { path: string; text: string }[]): Promise<unknown>;
          };
        }
      ).nfBuilderEngine.writeFiles([file]),
    { path, text },
  );

const rendered = (page: Page) =>
  expect
    .poll(() => svgIsCurrent(page), { timeout: RENDER_MS, intervals: [500] })
    .toBe(true);

const strip = (page: Page) =>
  page.getByRole("region", { name: "Map settings" });
const lineButton = (page: Page, name: RegExp) =>
  strip(page).getByRole("button", { name });
const popover = (page: Page) => page.getByRole("dialog", { name: /^Line / });
const image = (page: Page) => page.locator(".metro-pane img.metro-map-image");
const undo = (page: Page) => page.getByRole("button", { name: /^Undo/ });

/** The page's map is drawn: the image holds a picture and nothing is being drawn. */
async function drawn(page: Page): Promise<void> {
  await expect(page.locator(".metro-pane")).toHaveAttribute(
    "data-metro-status",
    "idle",
    { timeout: RENDER_MS },
  );
  await expect(image(page)).toBeVisible();
  await expect
    .poll(() => image(page).evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBeGreaterThan(0);
}

/** A project with a few lines, its map added on the page and drawn. */
async function openSettingsProject(page: Page): Promise<void> {
  await page.goto("./");
  await appStarted(page);
  // a stored project, so the Regenerate dialog can open
  await createFromTemplate(page, "Hello world", "metro-settings");
  await canvasReady(page);
  await layoutSettled(page);
  await write(page, "main.nf", mainNf());
  await openPage(page, /^Metro map/);
  await page.getByRole("button", { name: "Add metro map" }).click();
  await rendered(page);
  await drawn(page);
}

async function choose(
  page: Page,
  name: "Style" | "Legend",
  option: string,
): Promise<void> {
  await strip(page).getByRole("combobox", { name }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

async function setLine(
  page: Page,
  line: RegExp,
  change: { name?: string; colour?: string },
): Promise<void> {
  await lineButton(page, line).click();
  const dialog = popover(page);
  if (change.name !== undefined)
    await dialog.getByLabel("Name").fill(change.name);
  if (change.colour !== undefined)
    await dialog.getByRole("radio", { name: change.colour }).check();
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(dialog).toHaveCount(0);
}

const lines = (mmd: string | null) =>
  [...(mmd ?? "").matchAll(/^%%metro line: (.*)$/gm)].map((m) => m[1]);

test("F-723 step 1 FI-50 FI-54: title, style, legend and a line each redraw the map, and one undo restores it", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  test.setTimeout(2 * RENDER_MS);
  await openSettingsProject(page);
  const title = strip(page).getByLabel("Title");
  const changes: [string, () => Promise<void>, Locator][] = [
    [
      "title",
      async () => {
        await title.fill("Renamed pipeline");
        await title.press("Enter");
      },
      title,
    ],
    [
      "style",
      () => choose(page, "Style", "Seqera"),
      strip(page).getByRole("combobox", { name: "Style" }),
    ],
    [
      "legend",
      () => choose(page, "Legend", "Hidden"),
      strip(page).getByRole("combobox", { name: "Legend" }),
    ],
    [
      "line",
      () => setLine(page, /^To FASTQC/, { colour: "Green" }),
      lineButton(page, /^To FASTQC/),
    ],
  ];
  for (const [setting, change, control] of changes) {
    const mmd = await readFile(page, MMD);
    const svg = await readFile(page, SVG);
    const config = await readFile(page, "nextflow.config");
    const picture = await image(page).elementHandle();
    await change();
    await expect.poll(() => readFile(page, MMD), setting).not.toBe(mmd);
    // the focus stays where the change was made, and the picture stays on the page while it is redrawn
    await expect(control, setting).toBeFocused();
    await rendered(page);
    await drawn(page);
    expect(await readFile(page, SVG), setting).not.toBe(svg);
    expect(await picture?.evaluate((el) => el.isConnected), setting).toBe(true);

    await undo(page).click();
    await expect.poll(() => readFile(page, MMD), setting).toBe(mmd);
    expect(await readFile(page, "nextflow.config"), setting).toBe(config);
    await rendered(page);
    await drawn(page);
    expect(await readFile(page, SVG), setting).toBe(svg);
  }
});

test("F-723 step 2 step 3 FI-51: a renamed line keeps its name and colour as a branch is added and removed", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  test.setTimeout(2 * RENDER_MS);
  await openSettingsProject(page);
  await setLine(page, /^To FASTQC/, { name: "Quality", colour: "Pink" });
  await expect
    .poll(async () => lines(await readFile(page, MMD)))
    .toEqual(["main | Main | #4f7cff", "l2 | Quality | #e7298a"]);
  // a new process and a new branch, called before the renamed one
  await write(page, "main.nf", mainNf("REPORT(raw)"));
  await expect
    .poll(async () => lines(await readFile(page, MMD)))
    .toEqual([
      "main | Main | #4f7cff",
      "l2 | To REPORT | #d95f02",
      "l3 | Quality | #e7298a",
    ]);
  await expect(lineButton(page, /^Quality/)).toHaveAccessibleName(
    /^Quality.*Pink$/,
  );
  await setLine(page, /^Main/, { name: "Alignment" });
  await write(page, "main.nf", mainNf());
  await expect
    .poll(async () => lines(await readFile(page, MMD)))
    .toEqual(["main | Alignment | #4f7cff", "l2 | Quality | #e7298a"]);
  await rendered(page);
  await drawn(page);
  expect(await readFile(page, SVG)).toContain("Quality");
});

test("F-723 step 3 FI-51: a line cut off and connected again keeps its name and colour", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  test.setTimeout(2 * RENDER_MS);
  await openSettingsProject(page);
  await setLine(page, /^To FASTQC/, { name: "Quality", colour: "Pink" });
  await expect
    .poll(async () => lines(await readFile(page, MMD)))
    .toEqual(["main | Main | #4f7cff", "l2 | Quality | #e7298a"]);
  const connected = await readFile(page, MMD);
  await write(page, "main.nf", mainNf().replace("FASTQC(raw)", "FASTQC()"));
  await expect
    .poll(() => readFile(page, MMD))
    .toContain("%% line settings: fastqc | Quality | #e7298a\n");
  // nf-metro draws the map with the comment in it
  await rendered(page);
  await drawn(page);
  await expect(lineButton(page, /^Quality/)).toHaveCount(0);
  await write(page, "main.nf", mainNf());
  await expect.poll(() => readFile(page, MMD)).toBe(connected);
  await expect(lineButton(page, /^Quality/)).toContainText("Pink");
});

test("F-723 step 5 FI-52: a hand-edited map disables the settings, and Regenerate keeps them", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  test.setTimeout(2 * RENDER_MS);
  await openSettingsProject(page);
  await choose(page, "Style", "Seqera");
  await choose(page, "Legend", "Right");
  await setLine(page, /^To FASTQC/, { name: "Quality" });
  await expect.poll(() => readFile(page, MMD)).toContain("| Quality | #d95f02");
  // a colour from outside the palette, typed by hand
  const mine = ((await readFile(page, MMD)) ?? "").replace(
    "#d95f02",
    "#123456",
  );
  await write(page, MMD, mine);
  const reason = "Edited by hand. Regenerate the map to change its settings.";
  await expect(strip(page)).toContainText(reason);
  await expect(strip(page).getByLabel("Title")).toBeDisabled();
  for (const name of ["Style", "Legend"])
    await expect(strip(page).getByRole("combobox", { name })).toBeDisabled();
  await expect(lineButton(page, /^Quality/)).toBeDisabled();
  // the workflow changes too: out of date, and still disabled
  await write(page, "main.nf", mainNf("REPORT(raw)"));
  await expect(page.locator(".page-bar .badge")).toHaveText("Out of date");
  await expect(strip(page)).toContainText(reason);

  await page.getByRole("button", { name: "Regenerate…" }).click();
  const dialog = page.getByRole("dialog", { name: "Regenerate metro map" });
  await expect(dialog).toContainText(
    "The style, legend, and line names and colours are kept",
  );
  await dialog.getByRole("button", { name: "Regenerate", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });
  const after = await readFile(page, MMD);
  expect(after).toContain("%%metro style: seqera\n");
  expect(after).toContain("%%metro legend: right\n");
  expect(lines(after)).toContain("l3 | Quality | #123456");
  await expect(strip(page).getByLabel("Title")).toBeEnabled();

  // the hand-written colour is the current one, named, and once another is picked it can't come back
  await lineButton(page, /^Quality/).click();
  const custom = popover(page).getByRole("radio", { name: "Custom (#123456)" });
  await expect(custom).toBeChecked();
  await expect(custom).toBeDisabled();
  await popover(page).getByRole("radio", { name: "Teal" }).check();
  await expect(custom).not.toBeChecked();
  await expect(custom).toBeDisabled();
  await popover(page).getByRole("button", { name: "Apply" }).click();
  await expect
    .poll(async () => lines(await readFile(page, MMD)))
    .toContain("l3 | Quality | #00838f");
});

/** A map with more lines than three rows of the grid hold; its drawing is a stand-in marked as current. */
async function openManyLines(page: Page): Promise<void> {
  const ids = ["main", ...Array.from({ length: 12 }, (_, i) => `l${i + 2}`)];
  const mmd = withMarker(
    [
      ...ids.map(
        (id, i) =>
          `%%metro line: ${id} | A rather long name for the line number ${i + 1} | #4f7cff`,
      ),
      "graph LR",
      "    a[FETCH]",
      ...ids.map((_, i) => `    t${i}[STEP_${i}]`),
      ...ids.map((id, i) => `    a -->|${id}| t${i}`),
      "",
    ].join("\n"),
  );
  await openMetroFixture(page);
  await write(page, SVG, markedSvg(goldenFile("hello-world", "svg"), mmd));
  await write(page, MMD, mmd);
  await openPage(page, "Metro map");
  await drawn(page);
}

test("F-723 at 1440, 1200 and 1024 px: nothing overflows", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openManyLines(page);
  for (const width of [1440, 1200, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    for (const mode of ["Map", "Split"]) {
      await page.getByRole("radio", { name: mode }).click();
      await expect(strip(page)).toBeVisible();
      const m = await strip(page).evaluate((section) => {
        const bounds = section.getBoundingClientRect();
        const grid = section.querySelector(".metro-lines") as HTMLElement;
        return {
          page:
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
          across: section.scrollWidth - section.clientWidth,
          grid: grid.scrollWidth - grid.clientWidth,
          outside: [
            ...section.querySelectorAll("input, button, .metro-settings-notes"),
          ].filter((el) => {
            const box = el.getBoundingClientRect();
            return box.left < bounds.left - 1 || box.right > bounds.right + 1;
          }).length,
          // at most three rows of lines, then the grid scrolls
          gridHeight: grid.clientHeight,
          scrolls: grid.scrollHeight > grid.clientHeight,
        };
      });
      expect(m, `${width} ${mode}`).toMatchObject({
        page: 0,
        across: 0,
        grid: 0,
        outside: 0,
        scrolls: true,
      });
      expect(m.gridHeight, `${width} ${mode}`).toBeLessThanOrEqual(104);
    }
    await page.getByRole("radio", { name: "Map" }).click();
    await strip(page).locator(".metro-lines button").first().click();
    const box = await popover(page).boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.y + box.height).toBeLessThanOrEqual(900);
    }
    await page.keyboard.press("Escape");
    await expect(popover(page)).toHaveCount(0);
  }
  // Code has no settings, and Hide leaves the heading row
  await page.getByRole("radio", { name: "Code" }).click();
  await expect(strip(page)).toHaveCount(0);
  await page.getByRole("radio", { name: "Map" }).click();
  await strip(page).getByRole("button", { name: "Hide" }).click();
  await expect(strip(page).getByLabel("Title")).toHaveCount(0);
  await expect(strip(page).locator(".metro-lines")).toHaveCount(0);
  await strip(page).getByRole("button", { name: "Show" }).click();
  await expect(strip(page).getByLabel("Title")).toBeVisible();
});

for (const scheme of SCHEMES)
  test(`F-723 QA-10 in ${scheme}: axe on the strip and the open line popover; keyboard only`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    test.setTimeout(2 * RENDER_MS);
    await page.emulateMedia({ colorScheme: scheme });
    await openSettingsProject(page);
    await expectNoAxeViolations(page, `the metro settings, ${scheme}`);

    const style = strip(page).getByRole("combobox", { name: "Style" });
    await strip(page).getByLabel("Title").focus();
    await page.keyboard.press("Tab");
    await expect(style).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect
      .poll(() => readFile(page, MMD))
      .toContain("%%metro style: seqera");
    await expect(style).toBeFocused();

    // Legend, Hide, then the lines
    for (let i = 0; i < 3; i += 1) await page.keyboard.press("Tab");
    const main = lineButton(page, /^Main/);
    await expect(main).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(popover(page).getByLabel("Name")).toBeFocused();
    await expectNoAxeViolations(page, `the line popover, ${scheme}`);
    await page.keyboard.press("Escape");
    await expect(popover(page)).toHaveCount(0);
    await expect(main).toBeFocused();

    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(
      popover(page).getByRole("radio", { name: "Blue" }),
    ).toBeFocused();
    await page.keyboard.press("ArrowDown");
    // an arrow only picks in the form; Enter applies
    expect(await readFile(page, MMD)).toContain("main | Main | #4f7cff");
    await page.keyboard.press("Enter");
    await expect
      .poll(() => readFile(page, MMD))
      .toContain("main | Main | #d95f02");
    await expect(main).toBeFocused();
  });

test(
  "F-723 @visual: Metro map page with settings, light and dark",
  { tag: VISUAL_TAG },
  async ({ browser }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    test.setTimeout(4 * RENDER_MS);
    const { baseline, assertNone } = baselineCollector();
    for (const scheme of SCHEMES) {
      const page = await freshPage(browser, testInfo, scheme, {
        width: 1440,
        height: 900,
      });
      await grantPersistence(page);
      await openSettingsProject(page);
      await choose(page, "Style", "Seqera");
      await choose(page, "Legend", "Right");
      await setLine(page, /^To FASTQC/, {
        name: "Quality control",
        colour: "Pink",
      });
      await rendered(page);
      await drawn(page);
      await page.evaluate(() =>
        (document.activeElement as HTMLElement | null)?.blur(),
      );
      await page.mouse.move(0, 0);
      await expect(page.locator(".save-state")).toHaveText(
        "Saved in this browser",
      );
      await expect(problemsReady(page)).toBeVisible();
      await baseline(page, testInfo, `f723-metro-settings-${scheme}.png`);
      await page.context().close();
    }
    assertNone();
  },
);
