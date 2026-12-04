// F-607 (FI-50 to FI-55, QA-01): the metro map of a new project, kept current from the canvas, rendered in the browser.
import { expect, type Page, test } from "@playwright/test";
import { canvasReady, layoutSettled, node, openProject } from "./canvas.ts";
import { watchForCspViolations } from "./csp.ts";
import { detailsPane } from "./details.ts";
import { openPathInUi, preview } from "./markdown.ts";
import {
  goldenFile,
  MMD,
  SVG,
  svgIsCurrent,
  watchMetroRequests,
  withMarker,
  withoutMarker,
} from "./metro.ts";
import { addStatus, paletteItem } from "./palette-add.ts";
import { problemRow, statusCount } from "./problems.ts";
import { createProjectInUi, readFile, switcher } from "./projects.ts";
import {
  createFromTemplate,
  openNewProjectDialog,
  templateFilesOnDisk,
} from "./templates.ts";
import { PREVIEW_ORIGIN, PREVIEW_URL } from "./urls.ts";

const TEMPLATE = "samplesheet-multiqc";
const RENDER_MS = 150_000;

async function openMapped(page: Page, name: string): Promise<void> {
  await page.goto("./");
  await expect(switcher(page)).toBeEnabled();
  await createFromTemplate(page, "Samplesheet to MultiQC", name, {
    metroMap: true,
  });
  await canvasReady(page);
  await layoutSettled(page);
}

const rendered = (page: Page) =>
  expect
    .poll(() => svgIsCurrent(page), { timeout: RENDER_MS, intervals: [500] })
    .toBe(true);

async function addProcess(page: Page): Promise<void> {
  await paletteItem(page, "Process").focus();
  await page.keyboard.press("Enter");
  await expect(node(page, "main.nf#/NEW_PROCESS@1")).toBeVisible();
  await expect(addStatus(page)).toBeVisible();
}

test("F-607 F-010 step 1 FI-50 FI-53 FI-54 FI-55 QA-30: a template with Generate metro map on gets the golden .mmd, manifest.diagram and a README embed; the app's worker renders the CLI's SVG under the policy, and the details pane shows it", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  test.setTimeout(RENDER_MS + 60_000);
  const watch = await watchForCspViolations(page);
  const metroRequests = watchMetroRequests(page);
  // every request, finished or not, so a blocked or failed off-origin request is caught too
  const urls: string[] = [];
  page.context().on("request", (request) => urls.push(request.url()));
  let downloaded = 0;
  const sizes: Promise<void>[] = [];
  page.on("requestfinished", (request) => {
    if (!new URL(request.url()).pathname.includes("/metro/")) return;
    sizes.push(
      request.sizes().then((size) => {
        downloaded += size.responseBodySize;
      }),
    );
  });
  const started = Date.now();
  await openMapped(page, "Metro one");

  expect(await readFile(page, MMD)).toBe(goldenFile(TEMPLATE, "mmd"));
  expect(await readFile(page, "nextflow.config")).toContain(
    "diagram = 'docs/images/metro_map.svg'",
  );
  expect(await readFile(page, "README.md")).toContain(
    "docs/images/metro_map.svg",
  );

  await rendered(page);
  const firstRenderMs = Date.now() - started;
  const svg = (await readFile(page, SVG)) ?? "";
  expect(withoutMarker(svg).trimEnd()).toBe(
    goldenFile(TEMPLATE, "svg").trimEnd(),
  );

  const image = detailsPane(page).locator("img.metro-map-image");
  await expect(image).toBeVisible();
  expect(await image.getAttribute("src")).toMatch(/^blob:/);
  await expect
    .poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBeGreaterThan(0);

  // the README preview shows the project's SVG through a blob: URL and still requests nothing outside (FI-30)
  expect(await openPathInUi(page, "README.md")).toBe("file");
  const embedded = preview(page).locator("img");
  await expect(embedded).toHaveCount(1);
  expect(await embedded.getAttribute("src")).toMatch(/^blob:/);
  await expect
    .poll(() => embedded.evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBeGreaterThan(0);

  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
  expect(metroRequests.length).toBeGreaterThan(0);
  await Promise.all(sizes);
  // nothing leaves the app's origin, and the renderer needs neither av nor resvg-py (spike S5)
  expect(
    urls.filter(
      (u) => !(u.startsWith(PREVIEW_ORIGIN) || /^(blob|data):/.test(u)),
    ),
  ).toEqual([]);
  expect(urls.filter((u) => /av-|resvg/.test(u))).toEqual([]);
  expect(downloaded).toBeGreaterThan(10_000_000);
  expect(firstRenderMs).toBeLessThan(120_000);
  await testInfo.attach("metro-runtime", {
    body: JSON.stringify({ downloadedBytes: downloaded, firstRenderMs }),
    contentType: "application/json",
  });
});

test("F-607 step 2 FI-52 FI-54: adding a process adds a station and the SVG is rendered again from the new .mmd", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  test.setTimeout(2 * RENDER_MS);
  await openMapped(page, "Metro two");
  await rendered(page);
  const before = await readFile(page, MMD);
  await addProcess(page);
  await expect.poll(() => readFile(page, MMD)).toContain("NEW_PROCESS");
  expect(await readFile(page, MMD)).not.toBe(before);
  await rendered(page);
  expect(await readFile(page, SVG)).toContain("NEW_PROCESS");
});

test("F-607 step 3 FI-52: a hand-edited .mmd is left alone, the problems panel says it is out of date, and Regenerate… shows a diff and regenerates it", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  test.setTimeout(2 * RENDER_MS);
  await openMapped(page, "Metro three");
  const generated = (await readFile(page, MMD)) ?? "";
  const edited = `${generated}%% my own note\n`;
  await page.evaluate(
    (text) =>
      (
        window as unknown as {
          nfBuilderEngine: {
            writeFiles(f: { path: string; text: string }[]): Promise<unknown>;
          };
        }
      ).nfBuilderEngine.writeFiles([{ path: "assets/metro_map.mmd", text }]),
    edited,
  );
  await addProcess(page);
  await layoutSettled(page);
  expect(await readFile(page, MMD)).toBe(edited);

  await statusCount(page, "problems").click();
  const row = problemRow(page, "metro-out-of-date");
  await expect(row).toContainText("Metro map out of date");
  await row.getByRole("button", { name: "Regenerate…" }).click();
  const dialog = page.getByRole("dialog", { name: "Regenerate metro map" });
  await expect(dialog).toBeVisible();
  // the diff shows the hand edit on one side and the new station on the other
  const diff = dialog.getByTestId("metro-diff");
  await expect(diff).toBeVisible();
  await expect(diff).toContainText("my own note");
  await expect(diff).toContainText("NEW_PROCESS");
  await dialog.getByRole("button", { name: "Regenerate", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });
  const after = (await readFile(page, MMD)) ?? "";
  expect(after).toContain("NEW_PROCESS");
  expect(after).not.toContain("my own note");
  await expect(row).toHaveCount(0);
});

test("F-607 FI-54 QA-01: a project without a metro map requests nothing under metro/", async ({
  page,
}) => {
  const metroRequests = watchMetroRequests(page);
  await page.goto("./");
  await expect(switcher(page)).toBeEnabled();
  await createProjectInUi(page, "No map");
  await canvasReady(page);
  await layoutSettled(page);
  await page.waitForTimeout(1500);
  expect(metroRequests).toEqual([]);
});

for (const example of ["rnaseq_metro", "sarek_metro"]) {
  test(`F-607 F-010 FI-54: the app's worker renders the upstream ${example} example identically to the nf-metro CLI`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    test.setTimeout(RENDER_MS + 60_000);
    const watch = await watchForCspViolations(page);
    await page.goto("./");
    await expect(switcher(page)).toBeEnabled();
    const files = templateFilesOnDisk("hello-world")
      .filter((f) => f.path !== MMD)
      .concat({
        path: MMD,
        text: withMarker(goldenFile(example, "mmd", "upstream")),
      });
    await openProject(page, files);
    await rendered(page);
    const svg = (await readFile(page, SVG)) ?? "";
    expect(withoutMarker(svg).trimEnd()).toBe(
      goldenFile(example, "svg", "upstream").trimEnd(),
    );
    expect(await watch.violations()).toEqual([]);
    expect(watch.consoleErrors).toEqual([]);
  });
}

test("F-607 QA-30 FI-54: with the metro map on, the worker renders it in a cross-origin iframe with no CSP violation", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  test.setTimeout(RENDER_MS + 60_000);
  const framed = await page.context().newPage();
  const framedWatch = await watchForCspViolations(framed);
  await framed.setContent(
    `<iframe id="app" src="${PREVIEW_URL}" width="1400" height="900"></iframe>`,
  );
  const frame = framed.frameLocator("#app");
  await expect(switcher(frame)).toBeEnabled();
  const dialog = await openNewProjectDialog(frame);
  await dialog.getByLabel("Name").fill("Framed map");
  await dialog.getByRole("radio", { name: "From a template" }).check();
  await dialog.getByRole("radio", { name: "Hello world", exact: true }).check();
  await dialog.getByRole("checkbox", { name: "Generate metro map" }).check();
  await dialog.getByRole("button", { name: "Create" }).click();
  await dialog.waitFor({ state: "hidden" });
  const image = frame.locator("img.metro-map-image");
  await expect(image).toBeVisible({ timeout: RENDER_MS });
  expect(
    await image.evaluate((el: HTMLImageElement) => el.naturalWidth),
  ).toBeGreaterThan(0);
  expect(framedWatch.consoleErrors).toEqual([]);
  const appFrame = framed.frames().find((f) => f.url() === PREVIEW_URL);
  expect(
    await appFrame?.evaluate(
      () =>
        (window as unknown as { __cspViolations?: string[] }).__cspViolations ??
        [],
    ),
  ).toEqual([]);
});
