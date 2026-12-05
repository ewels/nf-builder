// F-710 end-to-end checks of the fixes for the design audit's bugs (ADR 0102, ADR 0103).
import { join } from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { canvasReady, layoutSettled } from "./canvas.ts";
import { editor, openCodeFixture, radio } from "./code-view.ts";
import { showFiles } from "./files.ts";
import { currentFiles, openStoredFixture } from "./history.ts";
import { openPathInUi } from "./markdown.ts";
import { addDirective, openPopupByDoubleClick, popup } from "./popup.ts";
import { createProjectInUi, switcher } from "./projects.ts";
import { createFromTemplate, openNewProjectDialog } from "./templates.ts";
import { chooseZip, writeZip } from "./zips.ts";

const MODULE_START = join(REPO_ROOT, "tools/oracle/cases/f604-start");

const SIZES = [
  { width: 1440, height: 900 },
  { width: 1024, height: 600 },
] as const;

/** The dialog keeps its title and footer fully in view, the body is the only scroller and the dialog itself doesn't scroll. */
async function expectFramed(dialog: Locator): Promise<void> {
  await expect(dialog.getByRole("heading", { level: 2 })).toBeInViewport({
    ratio: 1,
  });
  const buttons = dialog.locator(".dialog-buttons").getByRole("button");
  for (const button of await buttons.all())
    await expect(button).toBeInViewport({ ratio: 1 });
  const body = dialog.locator(".dialog-body").first();
  await body.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await expect(dialog.getByRole("heading", { level: 2 })).toBeInViewport({
    ratio: 1,
  });
  for (const button of await buttons.all())
    await expect(button).toBeInViewport({ ratio: 1 });
  expect(await body.evaluate((el) => getComputedStyle(el).overflowY)).toBe(
    "auto",
  );
  expect(await dialog.evaluate((el) => el.scrollTop)).toBe(0);
  expect(
    await dialog.evaluate((el) => el.scrollHeight - el.clientHeight),
  ).toBeLessThanOrEqual(1);
}

for (const size of SIZES) {
  test(`F-710 step 2 UX-60 ADR-0102: New project keeps its title and footer in view on the template and import routes at ${size.width}x${size.height}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await page.setViewportSize(size);
    await page.goto("./");
    const dialog = await openNewProjectDialog(page);
    await dialog.getByRole("radio", { name: "From a template" }).check();
    await expect(
      dialog.getByRole("radio", { name: /Samplesheet/ }),
    ).toBeVisible();
    await expectFramed(dialog);

    await dialog.getByRole("radio", { name: "Import" }).check();
    await expectFramed(dialog);
    await dialog.getByRole("button", { name: "Cancel" }).click();

    const zip = testInfo.outputPath("small.zip");
    writeZip(
      {
        "small/main.nf": "workflow {\n}\n",
        "small/nextflow.config": "process.cpus = 1\n",
      },
      zip,
    );
    const review = await chooseZip(page, zip);
    await expect(
      review.getByRole("heading", { name: "Import summary" }),
    ).toBeVisible();
    await expectFramed(review);
  });
}

test("F-710 step 2 ADR-0102: Update meta.yml and Delete project keep their title and footer in view at 1024x700", async ({
  browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const context = await browser.newContext({
    baseURL: testInfo.project.use.baseURL,
    viewport: { width: 1024, height: 700 },
  });
  const page: Page = await context.newPage();
  await page.goto("./");
  await expect(switcher(page)).toBeEnabled();
  await createProjectInUi(page, "frame-delete");
  await canvasReady(page);
  await layoutSettled(page);
  await switcher(page).click();
  await page.getByRole("button", { name: "Delete project…" }).click();
  const del = page.getByRole("dialog", { name: "Delete project" });
  await expect(del).toBeVisible();
  await expectFramed(del);
  await page.keyboard.press("Escape");
  await expect(del).toBeHidden();

  await openStoredFixture(page, "frame-meta", MODULE_START);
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
  await expectFramed(update);
  await context.close();
});

const FASTQC_NODE = "main.nf#/fastqc";

async function openFastqcPopup(page: Page, name: string): Promise<Locator> {
  await page.goto("./");
  await expect(switcher(page)).toBeEnabled();
  await createFromTemplate(page, "Samplesheet to MultiQC", name);
  await canvasReady(page);
  await layoutSettled(page);
  await openPopupByDoubleClick(page, FASTQC_NODE);
  const dialog = popup(page);
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole("combobox", { name: "Add a directive" }),
  ).toBeVisible();
  return dialog;
}

for (const size of [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
] as const)
  for (const scheme of ["light", "dark"] as const)
    test(`F-710 step 1 UX-40 UX-41: the directive picker and Directives stay inside the edit popup at ${size.width}x${size.height} in ${scheme}`, async ({
      page,
    }, testInfo) => {
      test.skip(testInfo.project.name !== "chromium", "one browser is enough");
      await page.setViewportSize(size);
      await page.emulateMedia({ colorScheme: scheme });
      const dialog = await openFastqcPopup(page, `overflow-${scheme}`);
      await dialog.getByRole("combobox", { name: "Add a directive" }).fill("c");
      await expect(dialog.getByRole("option").first()).toBeVisible();
      const body = dialog.locator(".dialog-body");
      const { scrollWidth, clientWidth } = await body.evaluate((el) => ({
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
      }));
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 1);
      const right = (await dialog.boundingBox())?.x;
      const edge = (right ?? 0) + ((await dialog.boundingBox())?.width ?? 0);
      for (const selector of [
        ".popup-section",
        ".directive-picker",
        '[role="option"]',
      ])
        for (const item of await dialog.locator(selector).all()) {
          const box = await item.boundingBox();
          if (box) expect(box.x + box.width).toBeLessThanOrEqual(edge + 1);
        }
    });

for (const size of [
  { width: 1440, height: 900 },
  { width: 1024, height: 700 },
] as const)
  test(`F-710 step 2 UX-40 ADR-0102: the edit popup keeps its title, tabs and footer in view while its body scrolls at ${size.width}x${size.height}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await page.setViewportSize(size);
    const dialog = await openFastqcPopup(page, "popup-frame");
    // grow the body past the popup's height with directives
    for (const name of ["cpus", "memory", "time", "queue", "label", "tag"])
      await addDirective(page, name, name);
    const body = dialog.locator(".dialog-body");
    expect(
      await body.evaluate((el) => el.scrollHeight - el.clientHeight),
    ).toBeGreaterThan(0);
    await body.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expect(dialog.getByRole("heading", { level: 2 })).toBeInViewport({
      ratio: 1,
    });
    await expect(dialog.getByRole("tablist")).toBeInViewport({ ratio: 1 });
    for (const name of ["Cancel", "Apply"])
      await expect(dialog.getByRole("button", { name })).toBeInViewport({
        ratio: 1,
      });
    expect(await dialog.evaluate((el) => el.scrollTop)).toBe(0);
  });

const FASTQC_FILE = "modules/local/fastqc/main.nf";
const recordBlock = (text: string): string => {
  const at = text.indexOf("    output:\n") + "    output:\n".length;
  return text.slice(at, text.indexOf("\n\n", at));
};

test("F-710 step 3 UX-41: FASTQC's record output shows as read-only text like its record input", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const dialog = await openFastqcPopup(page, "record-output");
  const outputs = dialog.locator(".popup-section", {
    has: page.getByText("Outputs", { exact: true }),
  });
  const kept = outputs.locator(".popup-kept code");
  await expect(kept).toContainText("record(");
  await expect(kept).toContainText("reports: files(");
  expect(await kept.evaluate((el) => getComputedStyle(el).whiteSpace)).toBe(
    "pre-wrap",
  );
  await expect(outputs.locator("input, select, textarea")).toHaveCount(0);
  await expect(
    outputs.getByRole("button", { name: /^(Remove|Move)/ }),
  ).toHaveCount(0);
  const before = (await currentFiles(page))[FASTQC_FILE] as string;
  expect(recordBlock(before)).toContain("record(");

  await addDirective(page, "cpus", "cpus");
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(dialog).toBeHidden();
  await expect
    .poll(async () => (await currentFiles(page))[FASTQC_FILE])
    .toContain("cpus");
  const after = (await currentFiles(page))[FASTQC_FILE] as string;
  expect(recordBlock(after)).toBe(recordBlock(before));
});

/** Every node's box against the canvas pane, and the viewport's zoom. */
const fitState = (page: Page) =>
  page.evaluate(() => {
    const pane = document
      .querySelector(".canvas-area .react-flow")
      ?.getBoundingClientRect();
    if (pane === undefined) throw new Error("no canvas pane");
    const nodes = [...document.querySelectorAll(".react-flow__node")].map(
      (el) => {
        const r = el.getBoundingClientRect();
        return (
          r.left >= pane.left - 1 &&
          r.right <= pane.right + 1 &&
          r.top >= pane.top - 1 &&
          r.bottom <= pane.bottom + 1
        );
      },
    );
    const transform = getComputedStyle(
      document.querySelector(".react-flow__viewport") as Element,
    ).transform;
    return {
      allInside: nodes.every(Boolean),
      zoom: new DOMMatrixReadOnly(transform).a,
      width: pane.width,
    };
  });

for (const files of [false, true])
  for (const source of ["template", "fixture"] as const)
    test(`F-710 step 4 UX-27: after Graph, Split, Graph the graph is refitted to the full pane (${source}${files ? ", Files panel showing" : ""})`, async ({
      page,
    }, testInfo) => {
      test.skip(testInfo.project.name !== "chromium", "one browser is enough");
      await page.goto("./");
      await expect(switcher(page)).toBeEnabled();
      if (source === "template")
        await createFromTemplate(page, "Samplesheet to MultiQC", "refit");
      else await openCodeFixture(page);
      await canvasReady(page);
      await layoutSettled(page);
      if (files) await showFiles(page);
      await layoutSettled(page);
      const before = await fitState(page);
      expect(before.allInside).toBe(true);

      await radio(page, "Split").click();
      await expect(editor(page)).toBeVisible();
      await expect
        .poll(async () => (await fitState(page)).allInside)
        .toBe(true);
      const split = await fitState(page);
      expect(split.width).toBeLessThan(before.width);

      await radio(page, "Graph").click();
      await expect(editor(page)).toHaveCount(0);
      await expect
        .poll(async () => (await fitState(page)).width)
        .toBeGreaterThan(split.width + 50);
      await expect
        .poll(async () => (await fitState(page)).allInside, {
          timeout: 5000,
        })
        .toBe(true);
      await expect
        .poll(async () => (await fitState(page)).zoom, { timeout: 5000 })
        .toBeCloseTo(before.zoom, 1);
    });
