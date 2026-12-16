// F-710 end-to-end checks of the fixes for the design audit's bugs (ADR 0102, ADR 0103).
import { join } from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { canvasReady, layoutSettled, node } from "./canvas.ts";
import { editor, openCodeFixture, radio } from "./code-view.ts";
import {
  freshPage,
  heightOf,
  openSchemaForm,
  SCHEMA_START,
  SCHEMES,
} from "./design.ts";
import { expandPath, showFiles } from "./files.ts";
import { currentFiles, openStoredFixture } from "./history.ts";
import { openPathInUi } from "./markdown.ts";
import { addDirective, openPopupByDoubleClick, popup } from "./popup.ts";
import {
  appStarted,
  createProjectInUi,
  deleteDialog,
  switcher,
} from "./projects.ts";
import { createFromTemplate, openNewProjectDialog } from "./templates.ts";
import { tokenColour } from "./tokens.ts";
import { ALIGNED, openAlignFixture, tabNamed } from "./workflow-tabs.ts";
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
      review.getByRole("heading", { name: "Review", exact: true }),
    ).toBeVisible();
    await expectFramed(review);
  });
}

test("F-710 step 2 ADR-0102: Update meta.yml and Delete project keep their title and footer in view at 1024x700", async ({
  browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const viewport = { width: 1024, height: 700 };
  let page = await freshPage(browser, testInfo, "light", viewport);
  await page.goto("./");
  await createProjectInUi(page, "frame-delete");
  await canvasReady(page);
  await layoutSettled(page);
  await switcher(page).click();
  await page.getByRole("button", { name: "Delete project…" }).click();
  const del = deleteDialog(page);
  await expect(del).toBeVisible();
  await expectFramed(del);
  await page.keyboard.press("Escape");
  await expect(del).toBeHidden();

  // a fresh context, so the project from the Delete part isn't open
  await page.context().close();
  page = await freshPage(browser, testInfo, "light", viewport);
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
  await page.context().close();
});

const FASTQC_NODE = "main.nf#/fastqc";

async function openFastqcPopup(page: Page, name: string): Promise<Locator> {
  await page.goto("./");
  await appStarted(page);
  await createFromTemplate(page, "Samplesheet to MultiQC", name);
  await canvasReady(page);
  await layoutSettled(page);
  await openPopupByDoubleClick(page, FASTQC_NODE);
  const dialog = popup(page);
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Add directive", exact: true }),
  ).toBeVisible();
  return dialog;
}

for (const size of [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
] as const)
  for (const scheme of SCHEMES)
    test(`F-710 step 1 UX-40 UX-41: the directive picker and Directives stay inside the edit popup at ${size.width}x${size.height} in ${scheme}`, async ({
      page,
    }, testInfo) => {
      test.skip(testInfo.project.name !== "chromium", "one browser is enough");
      await page.setViewportSize(size);
      await page.emulateMedia({ colorScheme: scheme });
      const dialog = await openFastqcPopup(page, `overflow-${scheme}`);
      await dialog
        .getByRole("button", { name: "Add directive", exact: true })
        .click();
      await dialog.getByRole("combobox", { name: "Add a directive" }).fill("c");
      await expect(dialog.getByRole("option").first()).toBeVisible();
      const body = dialog.locator(".dialog-body");
      const { scrollWidth, clientWidth } = await body.evaluate((el) => ({
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
      }));
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 1);
      const dialogBox = await dialog.boundingBox();
      const edge = (dialogBox?.x ?? 0) + (dialogBox?.width ?? 0);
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

test("F-710 step 3 UX-41: FASTQC's record output shows in the record editor with its fields, not as one-line text", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const dialog = await openFastqcPopup(page, "record-output");
  const outputs = dialog.locator(".popup-section", {
    has: page.getByText("Outputs", { exact: true }),
  });
  await expect(
    outputs.locator('[data-field="outputs.0.fields.0.name"]'),
  ).toHaveValue("id");
  await expect(
    outputs.locator('[data-field="outputs.0.fields.0.value"]'),
  ).toHaveValue("id");
  await expect(
    outputs.locator('[data-field="outputs.0.fields.1.name"]'),
  ).toHaveValue("reports");
  await expect(
    outputs.locator('[data-field="outputs.0.fields.1.value"]'),
  ).toHaveValue("*_fastqc.{html,zip}");
  // no field is empty, and no single-line input holds a line break
  const inputs = await outputs
    .locator('input[type="text"]')
    .evaluateAll((els) =>
      els.map((el) => ({
        field: el.getAttribute("data-field"),
        value: (el as HTMLInputElement).value,
      })),
    );
  for (const input of inputs.filter((i) =>
    /^outputs\.\d+\.fields\.\d+\.name$/.test(i.field ?? ""),
  ))
    expect(input.value, `${input.field} is empty`).not.toBe("");
  for (const input of inputs)
    expect(input.value, `${input.field} has a line break`).not.toContain("\n");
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
      await appStarted(page);
      if (source === "template")
        await createFromTemplate(page, "Samplesheet to MultiQC", "refit");
      else await openCodeFixture(page);
      await canvasReady(page);
      await layoutSettled(page);
      if (files) await showFiles(page);
      await layoutSettled(page);
      // the first layout is saved a moment later, and the canvas fits the graph again when that lands (the floor, ADR
      // 0103): a switch to Split before then is fitted to the full graph and then cropped again
      await expect(page.locator(".save-state")).toHaveText(
        /^(Saved in this browser|Nothing to save)$/,
      );
      const before = await fitState(page);
      // the fit floor (ADR 0103) may crop the first view, so it is the zoom that is checked here
      expect(before.zoom).toBeGreaterThanOrEqual(0.5 - 0.001);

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
        .toBeGreaterThanOrEqual(split.zoom);
    });

/** A button looks like the shared `btn`: its class, and 24 px high for `btn-sm`. */
async function expectSharedButton(
  button: Locator,
  kind: "btn-ghost btn-sm" | "btn-link",
): Promise<void> {
  await expect(button).toBeVisible();
  await expect(button).toHaveClass(/\bbtn\b/);
  for (const cls of kind.split(" "))
    await expect(button).toHaveClass(new RegExp(`\\b${cls}\\b`));
  if (kind === "btn-ghost btn-sm") expect(await heightOf(button)).toBe(24);
}

for (const scheme of SCHEMES)
  test(`F-710 step 5 QA-10: Open nextflow.config, Add take, Add emit and Remove <name> use the shared button classes in ${scheme}`, async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    // each fixture gets a fresh context, so no project from the one before is open
    const fresh = () => freshPage(browser, testInfo, scheme);
    let page = await fresh();

    // the entry summary on a fresh page: the config chunk's CSS isn't loaded yet
    await openStoredFixture(page, `buttons-${scheme}`, SCHEMA_START);
    await canvasReady(page);
    await layoutSettled(page);
    const link = page.getByRole("button", { name: "Open nextflow.config" });
    await expectSharedButton(link, "btn-link");
    const configRules = await page.evaluate(
      () =>
        [...document.styleSheets].filter((sheet) => {
          try {
            return [...sheet.cssRules].some((r) =>
              r.cssText.includes(".config-link"),
            );
          } catch {
            return false;
          }
        }).length,
    );
    expect(configRules).toBe(0);
    await expect(link).toHaveCSS("color", await tokenColour(page, "--accent"));

    page = await fresh();
    await openAlignFixture(page, `buttons-align-${scheme}`);
    await node(page, ALIGNED).locator(".canvas-node-title").first().dblclick();
    await expect(tabNamed(page, "ALIGN")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await canvasReady(page);
    for (const name of ["Add take", "Add emit"]) {
      const button = page.getByRole("button", { name });
      await expectSharedButton(button, "btn-ghost btn-sm");
      await expect(button).toHaveCSS(
        "color",
        await tokenColour(page, "--text"),
      );
    }

    page = await fresh();
    const schema = await openSchemaForm(page, `buttons-schema-${scheme}`);
    await schema.locator('[data-param="greeting"] .schema-row-toggle').click();
    // F-715: Remove moved into the row's More menu, whose button is an icon button
    await expect(
      schema.getByRole("button", { name: "More for greeting" }),
    ).toHaveClass(/icon-btn/);
    await schema.getByRole("button", { name: "More for greeting" }).click();
    await expect(page.getByRole("menuitem", { name: "Remove" })).toBeVisible();
    await page.keyboard.press("Escape");
  });

test("F-710 step 6: schema parameter rows keep move arrows and group select on one line at 1440 px", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.setViewportSize({ width: 1440, height: 900 });
  const schema = await openSchemaForm(page, "schema-rows");
  const heads = schema.locator(".schema-row-head");
  expect(await heads.count()).toBeGreaterThan(0);
  for (const height of await heads.evaluateAll((els) =>
    els.map((el) => el.getBoundingClientRect().height),
  ))
    expect(height).toBeLessThanOrEqual(40);
});

test("F-710 step 7: meta.yml tool fields have their label beside the field, aligned, values not cut off", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openStoredFixture(page, "meta-tools", MODULE_START);
  await canvasReady(page);
  await layoutSettled(page);
  await expect
    .poll(() => openPathInUi(page, "modules/local/legacy_count/meta.yml"))
    .toBe("file");
  const meta = page.locator('[data-spec-state="ready"]');
  await expect(meta).toBeVisible();
  const fields = meta.locator(".spec-tool .form-row");
  expect(await fields.count()).toBeGreaterThan(1);
  const boxes = await fields.evaluateAll((els) =>
    els.map((el) => {
      const label = el.querySelector("label")?.getBoundingClientRect();
      const input = el.querySelector("input");
      const box = input?.getBoundingClientRect();
      const row = el.getBoundingClientRect();
      return {
        beside:
          label !== undefined &&
          box !== undefined &&
          box.left >= label.right - 1 &&
          Math.abs(box.top - label.top) < 24,
        inputLeft: Math.round(box?.left ?? 0),
        inside: box !== undefined && box.right <= row.right + 1,
        cut:
          input !== null &&
          input.scrollWidth > input.clientWidth + 1 &&
          input.value.length < 20,
      };
    }),
  );
  for (const b of boxes) {
    expect(b.beside).toBe(true);
    expect(b.inside).toBe(true);
    expect(b.cut).toBe(false);
  }
  expect(new Set(boxes.map((b) => b.inputLeft)).size).toBe(1);
});

/** The tree rows that are selected. */
const selectedRows = (page: Page): Promise<(string | null)[]> =>
  page
    .getByRole("tabpanel", { name: "Files" })
    .locator('[role="treeitem"][aria-selected="true"]')
    .evaluateAll((els) => els.map((el) => el.getAttribute("data-path")));

test("F-710 step 8: the Files tree highlights the active tab's file", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openAlignFixture(page, "files-highlight");
  await canvasReady(page);
  await layoutSettled(page);
  await showFiles(page);
  await expect.poll(() => selectedRows(page)).toEqual(["main.nf"]);

  // expanding the folders by click selects them; the tab switch then moves the highlight
  await expandPath(page, "subworkflows/local/align/main.nf");
  await node(page, ALIGNED).locator(".canvas-node-title").first().dblclick();
  await expect(tabNamed(page, "ALIGN")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect
    .poll(() => selectedRows(page))
    .toEqual(["subworkflows/local/align/main.nf"]);

  await tabNamed(page, "main.nf").click();
  await expect.poll(() => selectedRows(page)).toEqual(["main.nf"]);
});
