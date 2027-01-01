// F-607 (FI-50 to FI-55, QA-01): the metro map of a new project and its SVG, rendered in the browser.
import { expect, type Page, test } from "@playwright/test";
import { canvasReady, layoutSettled, openProject } from "./canvas.ts";
import { watchForCspViolations } from "./csp.ts";
import { openPathInUi, preview } from "./markdown.ts";
import {
  drawn,
  goldenFile,
  MMD,
  SVG,
  svgIsCurrent,
  watchMetroRequests,
  withMarker,
  withoutMarker,
} from "./metro.ts";
import { appStarted, createProjectInUi, readFile } from "./projects.ts";
import { openPage } from "./rail.ts";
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
  await appStarted(page);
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

test("F-607 F-010 step 1 FI-50 FI-53 FI-54 FI-55 QA-30: a template with Generate metro map on gets the golden .mmd, manifest.diagram and a README embed; the app's worker renders the CLI's SVG under the policy, and the Metro map page shows it", async ({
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

  await openPage(page, "Metro map");
  await drawn(page, "fastqc", "multiqc");
  // opening the page writes nothing
  expect(await readFile(page, SVG)).toBe(svg);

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

test("F-607 FI-54 QA-01: a project without a metro map requests nothing under metro/", async ({
  page,
}) => {
  const metroRequests = watchMetroRequests(page);
  await page.goto("./");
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
    await appStarted(page);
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

test("F-607 QA-30 FI-54: with the metro map on, the editor draws it with the app in a cross-origin iframe with no CSP violation", async ({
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
  const dialog = await openNewProjectDialog(frame);
  await dialog.getByLabel("Name").fill("Framed map");
  await dialog.getByRole("radio", { name: "From a template" }).check();
  await dialog.getByRole("radio", { name: "Hello world", exact: true }).check();
  await dialog.getByRole("checkbox", { name: "Generate metro map" }).check();
  await dialog.getByRole("button", { name: "Create" }).click();
  await dialog.waitFor({ state: "hidden" });
  await openPage(frame, "Metro map");
  const editor = frame.frameLocator('iframe[title="Metro map editor"]');
  await expect(editor.locator("#preview svg")).toBeVisible({
    timeout: RENDER_MS,
  });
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
