// F-727 (ADR 0142): nf-metro's editor, vendored and served at metro/playground/ from our own origin, under the policy.
import { expect, type Page, test } from "@playwright/test";
import { expectNoAxeViolations } from "./a11y.ts";
import { watchForCspViolations } from "./csp.ts";
import { SCHEMES } from "./design.ts";
import { historyStatus } from "./history.ts";
import {
  drawn,
  editorFrame,
  goldenFile,
  MMD,
  openStored,
  RENDER_MS,
  SVG,
  station,
  svgIsCurrent,
  writeFiles,
} from "./metro.ts";
import { appStarted, readFile } from "./projects.ts";
import { openPage } from "./rail.ts";
import { PREVIEW_ORIGIN } from "./urls.ts";

const MAP = `%%metro title: Two steps
%%metro line: main | Main | #4f7cff
graph LR
    trim[Trim]
    align[Align]
    trim -->|main| align
`;

interface Drawing {
  type: "drawing";
  svg: string | null;
  error: string | null;
}

declare global {
  interface Window {
    __editor?: { type: string }[];
  }
}

test("F-727 QA-30: the editor in a frame draws a map it is sent, under the policy and from this origin alone", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  test.setTimeout(180_000);
  const watch = await watchForCspViolations(page);
  const urls: string[] = [];
  page.context().on("request", (request) => urls.push(request.url()));
  await page.goto("./");
  await appStarted(page);

  // the app's page as the host, as the Metro map page will be
  await page.evaluate(() => {
    const messages: { type: string }[] = [];
    window.__editor = messages;
    const frame = document.createElement("iframe");
    frame.title = "Metro map editor";
    frame.style.cssText = "position:fixed;inset:0;width:100%;height:100%";
    window.addEventListener("message", (event) => {
      if (event.source === frame.contentWindow) messages.push(event.data);
    });
    frame.src = "metro/playground/index.html";
    document.body.append(frame);
  });
  const messages = () => page.evaluate(() => window.__editor ?? []);
  await expect
    .poll(async () => (await messages()).some((m) => m.type === "ready"))
    .toBe(true);
  await page.evaluate((source) => {
    document
      .querySelector<HTMLIFrameElement>('iframe[title="Metro map editor"]')
      ?.contentWindow?.postMessage({ type: "load", source }, location.origin);
  }, MAP);
  const drawing = async () =>
    (await messages()).find((m) => m.type === "drawing") as Drawing | undefined;
  await expect.poll(drawing, { timeout: 150_000 }).toBeDefined();
  expect((await drawing())?.error).toBeNull();
  expect((await drawing())?.svg).toContain("<svg");
  const editor = page.frameLocator('iframe[title="Metro map editor"]');
  await expect(
    editor.locator('[data-station-id="trim"]').first(),
  ).toBeVisible();

  expect(await watch.violations()).toEqual([]);
  const frame = page.frames().find((f) => f.url().includes("/playground/"));
  expect(await frame?.evaluate(() => window.__cspViolations)).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
  expect(urls.some((u) => u.includes("/metro/playground/worker.js"))).toBe(
    true,
  );
  expect(
    urls.filter(
      (u) => !(u.startsWith(PREVIEW_ORIGIN) || /^(blob|data):/.test(u)),
    ),
  ).toEqual([]);
});

const proc = (name: string) =>
  `process ${name} {\n    input:\n    val x\n\n    output:\n    val y\n\n    script:\n    '${name}'\n}\n`;
/** FETCH, then TRIM, then each of `calls` on what TRIM makes. */
const mainNf = (...calls: string[]) =>
  [
    ...["FETCH", "TRIM", ...calls].map(proc),
    "workflow {",
    "    trimmed = TRIM(FETCH(channel.of(1)))",
    ...calls.map((name) => `    ${name}(trimmed)`),
    "}",
    "",
  ].join("\n");

const panel = (page: Page) =>
  page.getByRole("complementary", { name: /^Differences from the workflow/ });
const row = (page: Page, name: string) =>
  panel(page).getByRole("listitem", { name, exact: true });
const mmd = async (page: Page) => (await readFile(page, MMD)) ?? "";
const undo = (page: Page) => page.getByRole("button", { name: /^Undo/ });
const saved = (page: Page) =>
  expect
    .poll(() => svgIsCurrent(page), { timeout: RENDER_MS, intervals: [500] })
    .toBe(true);

async function pick(page: Page, label: string, option: string): Promise<void> {
  await panel(page).getByRole("combobox", { name: label }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

/** A stored project with its own main.nf, on the Metro map page with no map yet. */
async function openWorkflow(page: Page, name: string, main: string) {
  await openStored(page, "Hello world", name);
  await writeFiles(page, [{ path: "main.nf", text: main }]);
  await openPage(page, /^Metro map/);
}

async function build(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Build from workflow" }).click();
  await drawn(page, "fetch", "trim");
  await saved(page);
}

/** Drags a station of the map in the editor's Free edit, as a user would. */
async function drag(page: Page, id: string): Promise<void> {
  const freeEdit = editorFrame(page).locator('[data-mode="free-edit"]');
  if ((await freeEdit.getAttribute("aria-pressed")) !== "true")
    await freeEdit.click();
  const box = await station(page, id).boundingBox();
  if (box === null) throw new Error(`no station ${id}`);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 20, y + 60, { steps: 8 });
  await page.mouse.up();
}

test.describe("F-727 the Metro map page", () => {
  test.beforeEach(({ browserName }) => {
    test.skip(browserName !== "chromium", "one browser is enough");
    test.setTimeout(3 * RENDER_MS);
  });

  test("F-727 step 1 step 2 FI-50 FI-54 FI-55 AR-30: Build from workflow links the stations; a drag is one undo step and redraws the SVG; undo brings the map back; building again asks first", async ({
    page,
  }) => {
    const watch = await watchForCspViolations(page);
    await openWorkflow(page, "editor-one", mainNf("ALIGN"));
    await build(page);
    const built = await mmd(page);
    for (const name of ["FETCH", "TRIM", "ALIGN"])
      expect(built).toContain(
        `%%metro process: ${name.toLowerCase()} | ^${name}$`,
      );
    const picture = await readFile(page, SVG);
    const before = await historyStatus(page);

    await drag(page, "align");
    await expect.poll(() => mmd(page)).toContain("%%metro edits:");
    const edited = await mmd(page);
    await saved(page);
    expect(await readFile(page, SVG)).not.toBe(picture);
    const after = await historyStatus(page);
    expect(after.undo).toBe("Edit metro map");
    expect(after.undoCount).toBe(before.undoCount + 1);

    // the app's undo, then the editor's keys
    await undo(page).click();
    await expect.poll(() => mmd(page)).toBe(built);
    await saved(page);
    await page.getByRole("button", { name: /^Redo/ }).click();
    await expect.poll(() => mmd(page)).toBe(edited);
    await editorFrame(page).locator("#btn-map-settings").focus();
    await page.keyboard.press("Control+z");
    await expect.poll(() => mmd(page)).toBe(built);

    // a second change after the undo doesn't bring the first back
    await drag(page, "fetch");
    await expect.poll(() => mmd(page)).toContain("%%metro edits:");
    expect(await mmd(page)).not.toBe(edited);

    const mine = await mmd(page);
    await page.getByRole("button", { name: "Build from workflow…" }).click();
    const dialog = page.getByRole("dialog", { name: "Build from workflow" });
    await expect(dialog.getByTestId("metro-diff")).toContainText("metro edits");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    expect(await mmd(page)).toBe(mine);
    await page.getByRole("button", { name: "Build from workflow…" }).click();
    await dialog.getByRole("button", { name: "Replace map" }).click();
    await expect.poll(() => mmd(page)).toBe(built);

    // a change in Code, beside the map, is loaded into the editor
    await page.getByRole("radio", { name: "Split" }).click();
    await writeFiles(page, [
      { path: MMD, text: built.replace("trim[TRIM]", "trim[CUT]") },
    ]);
    await expect(editorFrame(page).locator("#preview svg")).toContainText(
      "CUT",
    );
    expect(await watch.violations()).toEqual([]);
  });

  test("F-727 UX-70 AR-23: Ctrl+Z and redo in the editor straight after a drag act on the drag", async ({
    page,
  }) => {
    await openWorkflow(page, "editor-keys", mainNf("ALIGN"));
    await build(page);
    const built = await mmd(page);

    await drag(page, "align");
    await page.keyboard.press("Control+z");
    await expect
      .poll(async () => (await historyStatus(page)).redoCount)
      .toBe(1);
    expect(await mmd(page)).toBe(built);

    await page.keyboard.press("Control+Shift+z");
    await expect.poll(() => mmd(page)).toContain("%%metro edits:");
  });

  test("F-727 AR-23: the header's Undo straight after a drag takes the drag back and keeps the map", async ({
    page,
  }) => {
    await openWorkflow(page, "editor-header", mainNf("ALIGN"));
    await build(page);
    const built = await mmd(page);

    await drag(page, "align");
    await undo(page).click();
    await expect
      .poll(async () => (await historyStatus(page)).redoCount)
      .toBe(1);
    expect(await mmd(page)).toBe(built);
  });

  /** The nf-core/rnaseq map: big enough that drawing a drag takes a while. */
  async function openLargeMap(page: Page, name: string): Promise<void> {
    await openStored(page, "Hello world", name);
    await writeFiles(page, [
      { path: MMD, text: goldenFile("rnaseq_metro", "mmd", "upstream") },
    ]);
    await openPage(page, /^Metro map/);
    await drawn(page, "hisat2_align");
  }

  test("F-727 FI-54: a drag made just before switching to Code is in the file", async ({
    page,
  }) => {
    await openLargeMap(page, "editor-switch");

    await drag(page, "hisat2_align");
    await page.getByRole("radio", { name: "Code" }).click();
    await expect(page.locator(".monaco-editor").first()).toBeVisible();
    await expect.poll(() => mmd(page)).toContain("%%metro edits:");
  });

  test("F-727 FI-54: a drag made just before opening another page is in the file", async ({
    page,
  }) => {
    await openLargeMap(page, "editor-leave");

    await drag(page, "hisat2_align");
    await openPage(page, /^Config/);
    await expect(page.locator(".metro-editor")).toHaveCount(0);
    await expect.poll(() => mmd(page)).toContain("%%metro edits:");
  });

  test("F-727 step 3 step 4 FI-52: a workflow change leaves the map's text and shows as a difference, and each one can be settled", async ({
    page,
  }) => {
    await openWorkflow(page, "editor-two", mainNf("ALIGN", "COUNT"));
    await build(page);
    await expect(panel(page)).toContainText("The map shows every process.");
    const built = await mmd(page);
    await writeFiles(page, [
      { path: "main.nf", text: mainNf("SORT", "INDEX", "QC") },
    ]);
    for (const name of ["SORT", "INDEX", "QC", "ALIGN", "COUNT"])
      await expect(row(page, name)).toBeVisible();
    expect(await mmd(page)).toBe(built);

    await row(page, "SORT")
      .getByRole("button", { name: "Add station" })
      .click();
    await expect(row(page, "SORT")).toHaveCount(0);
    expect(await mmd(page)).toContain("%%metro process: sort | ^SORT$");
    expect(await mmd(page)).toMatch(/\btrim -->\|main\| sort\b/);
    await drawn(page, "sort");

    await pick(page, "Link ALIGN to a process", "INDEX");
    await expect(row(page, "ALIGN")).toHaveCount(0);
    await expect(row(page, "INDEX")).toHaveCount(0);
    expect(await mmd(page)).toContain("%%metro process: align | ^INDEX$");
    expect(await mmd(page)).not.toContain("^ALIGN$");

    await row(page, "QC").getByRole("button", { name: "Ignore" }).click();
    await expect(row(page, "QC")).toHaveCount(0);
    expect(await mmd(page)).toContain("%%metro process_ignore: ^QC$");

    await row(page, "COUNT")
      .getByRole("button", { name: "Delete station" })
      .click();
    await expect(panel(page)).toContainText(
      "The map shows every process, apart from 1 ignored.",
    );
    expect(await mmd(page)).not.toContain("count");
    expect((await historyStatus(page)).undo).toBe("Edit metro map");
    await saved(page);

    // link to a station, and keep a station without its link
    await writeFiles(page, [
      { path: "main.nf", text: mainNf("SORT", "INDEX", "QC", "STATS") },
    ]);
    await pick(page, "Link STATS to a station", "SORT");
    await expect(row(page, "STATS")).toHaveCount(0);
    expect(await mmd(page)).toContain("%%metro process: sort | ^STATS$");
    await writeFiles(page, [{ path: "main.nf", text: mainNf("SORT", "QC") }]);
    await row(page, "SORT")
      .getByRole("button", { name: "Remove link" })
      .click();
    await expect(row(page, "SORT")).toHaveCount(0);
    await row(page, "ALIGN")
      .getByRole("button", { name: "Keep without a link" })
      .click();
    await expect(panel(page)).toContainText(
      "The map shows every process, apart from 1 ignored.",
    );
    expect(await mmd(page)).not.toContain("process: align");
    expect(await mmd(page)).toContain("align[ALIGN]");
  });

  for (const scheme of SCHEMES)
    test(`F-727 step 5 FI-52 FI-54 QA-10 in ${scheme}: an imported map is edited and linked by name; opening writes nothing and its SVG isn't saved; axe`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: scheme });
      const theirs = `%%metro title: Mine\n%%metro line: main | Main | #4f7cff\ngraph LR\n    a[Fetch]\n    b[Trim]\n    a -->|main| b\n`;
      await openStored(page, "Hello world", "editor-imported");
      await writeFiles(page, [
        { path: "main.nf", text: mainNf() },
        { path: MMD, text: theirs },
      ]);
      await openPage(page, /^Metro map/);
      await drawn(page, "a", "b");
      await expect(page.locator(".page-bar .badge")).toHaveText("Imported");
      await page.waitForTimeout(2000);
      expect(await mmd(page)).toBe(theirs);
      expect(await readFile(page, SVG)).toBeNull();
      expect((await historyStatus(page)).undoCount).toBe(0);
      await expectNoAxeViolations(page, `the metro map page, ${scheme}`, {
        include: "main",
        exclude: ["iframe"],
      });

      await panel(page)
        .getByRole("button", { name: "Link 2 stations by name" })
        .click();
      await expect(panel(page)).toContainText("The map shows every process.");
      expect(await mmd(page)).toContain("%%metro process: a | ^FETCH$");
      expect(await mmd(page)).toContain("%%metro process: b | ^TRIM$");
      await drag(page, "b");
      await expect.poll(() => mmd(page)).toContain("%%metro edits:");
      await page.waitForTimeout(2000);
      expect(await readFile(page, SVG)).toBeNull();

      const download = page.waitForEvent("download");
      await page.getByRole("button", { name: "Download SVG" }).click();
      expect((await download).suggestedFilename()).toBe("metro_map.svg");
    });

  test("F-727 FI-55: when the renderer can't start the page says why and offers Code", async ({
    page,
  }) => {
    await page.route("**/metro/314.0.8/**", (route) => route.abort());
    await openStored(page, "Hello world", "editor-broken");
    await writeFiles(page, [{ path: MMD, text: MAP }]);
    await openPage(page, /^Metro map/);
    const alert = page.getByRole("alert");
    await expect(alert).toContainText("The map editor couldn't start.", {
      timeout: RENDER_MS,
    });
    await alert.getByRole("button", { name: "Open Code" }).click();
    await expect(page.locator(".monaco-editor").first()).toBeVisible();
  });
});
