// F-724 (FI-52, FI-54, FI-55, UX-16): a metro map nf-builder didn't make is drawn in the page, its drawing never saved, and
// opening it writes nothing; building over it is one undo step.
import { expect, type Page, test } from "@playwright/test";
import { expectNoAxeViolations } from "./a11y.ts";
import { VISUAL_TAG } from "./browsers.ts";
import { canvasReady } from "./canvas.ts";
import {
  baselineCollector,
  freshPage,
  grantPersistence,
  SCHEMES,
} from "./design.ts";
import type { EngineHook } from "./engine.ts";
import { showFiles, treeRow } from "./files.ts";
import { FAKE_TOKEN, signInToGithub, tokens } from "./github-account.ts";
import { importFromGithub, reportDialog } from "./github-import.ts";
import { mockGithub } from "./github-mock.ts";
import { githubControl, PUSH_REPO, pushRepo } from "./github-push.ts";
import { historyStatus } from "./history.ts";
import {
  goldenFile,
  MMD,
  openStored,
  RENDER_MS,
  SVG,
  svgIsCurrent,
  watchMetroRequests,
  withoutMarker,
  writeFiles,
} from "./metro.ts";
import { problemsReady } from "./problems.ts";
import {
  appStarted,
  readFile,
  saveState,
  type WorkspaceHook,
} from "./projects.ts";
import { openPage, railItem } from "./rail.ts";

const RNASEQ = goldenFile("rnaseq_metro", "mmd", "upstream");
/** The upstream map with a logo line, which the drawing leaves out. */
const WITH_LOGO = RNASEQ.replace(
  "\n",
  "\n%%metro logo: docs/images/logo.png\n",
);
const THEIRS =
  '<svg xmlns="http://www.w3.org/2000/svg"><!-- theirs --></svg>\n';
const SMALL = (title: string) =>
  `%%metro title: ${title}\n%%metro line: a | Reads | #4f7cff\ngraph LR\n    x[Fetch]\n    y[Count]\n    x -->|a| y\n`;

const write = (page: Page, files: Record<string, string | null>) =>
  writeFiles(
    page,
    Object.entries(files).map(([path, text]) => ({ path, text })),
  );

/** Every text file of the project, by path. */
const allFiles = (page: Page): Promise<Record<string, string | null>> =>
  page.evaluate(async () => {
    const engine = (
      window as unknown as {
        nfBuilderEngine: WorkspaceHook & Pick<EngineHook, "listFiles">;
      }
    ).nfBuilderEngine;
    const out: Record<string, string | null> = {};
    for (const { path } of (await engine.listFiles()).files ?? [])
      out[path] = await engine.readFile(path);
    return out;
  });

const note = (page: Page) => page.getByRole("note");
const editor = (page: Page) => page.locator(".metro-editor");
const badge = (page: Page) => page.locator(".page-bar .badge");
const undo = (page: Page) => page.getByRole("button", { name: /^Undo/ });
const bar = (page: Page, name: string) =>
  page.locator(".page-bar").getByRole("button", { name, exact: true });
const picker = (page: Page) =>
  page.getByRole("combobox", { name: "Metro map file" });
const replaceDialog = (page: Page) =>
  page.getByRole("dialog", { name: "Build from workflow" });

/** What Download SVG saves. */
async function download(page: Page): Promise<{ name: string; text: string }> {
  const waiting = page.waitForEvent("download");
  await bar(page, "Download SVG").click();
  const saved = await waiting;
  const chunks: Buffer[] = [];
  for await (const chunk of await saved.createReadStream()) chunks.push(chunk);
  return {
    name: saved.suggestedFilename(),
    text: Buffer.concat(chunks).toString("utf8"),
  };
}

/** Waits until the pane's drawing is of the map with this title. */
async function shows(page: Page, title: string): Promise<void> {
  await expect
    .poll(
      async () =>
        (await bar(page, "Download SVG").isEnabled()) &&
        (await download(page)).text.includes(title),
      { timeout: RENDER_MS, intervals: [500] },
    )
    .toBe(true);
}

/** A stored "Hello world" project with these files written over it; the Metro map page isn't opened. */
async function importedProject(
  page: Page,
  files: Record<string, string>,
): Promise<void> {
  await openStored(page, "Hello world", "imported-map");
  await write(page, files);
}

async function openMap(
  page: Page,
  files: Record<string, string>,
): Promise<void> {
  await importedProject(page, files);
  await openPage(page, /^Metro map/);
  await shows(page, "<svg");
}

async function openReplace(page: Page): Promise<void> {
  await bar(page, "Build from workflow…").click();
  await expect(
    replaceDialog(page).getByTestId("metro-diff").locator("*").first(),
  ).toBeVisible();
  await expect(
    replaceDialog(page).getByRole("button", { name: "Replace map" }),
  ).toBeEnabled();
}

const alsoReplace = (page: Page) =>
  replaceDialog(page).getByRole("checkbox", {
    name: "Also replace docs/images/metro_map.svg",
  });

async function confirmReplace(page: Page): Promise<void> {
  await replaceDialog(page)
    .getByRole("button", { name: "Replace map" })
    .click();
  await expect(replaceDialog(page)).toHaveCount(0);
}

test.beforeEach(({ browserName }) => {
  test.skip(browserName !== "chromium", "one browser is enough");
});

test("F-724 step 1 FI-54 FI-55 QA-01: an nf-core style map is drawn in the editor once the page opens, and no file changes", async ({
  page,
}) => {
  test.setTimeout(2 * RENDER_MS);
  const requests = watchMetroRequests(page);
  await importedProject(page, { [MMD]: WITH_LOGO });
  const before = await allFiles(page);
  await page.waitForTimeout(2000);
  expect(requests).toEqual([]);
  await openPage(page, /^Metro map/);
  await shows(page, "<svg");
  expect(requests.length).toBeGreaterThan(0);
  await expect(badge(page)).toHaveText("Imported");
  await expect(note(page)).toHaveText(
    "nf-builder doesn't save a picture of this map. Use Download SVG to keep one.",
  );
  // past the delay of a generated map's redraw
  await page.waitForTimeout(3000);
  expect(await allFiles(page)).toEqual(before);
  await expect(undo(page)).toBeDisabled();

  const main = `${before["main.nf"]}// a note\n`;
  await write(page, { "main.nf": main });
  await page.waitForTimeout(3000);
  expect(await allFiles(page)).toEqual({ ...before, "main.nf": main });
  // nothing else was saved either
  await expect(saveState(page)).toHaveText("Saved in this browser");
  await page.reload();
  await appStarted(page);
  await page.getByRole("button", { name: "Open imported-map" }).click();
  await canvasReady(page);
  expect(await allFiles(page)).toEqual({ ...before, "main.nf": main });
});

test("F-724 step 1 IO-04: opening an imported map of a GitHub-linked project leaves the change count as it was", async ({
  page,
}) => {
  test.setTimeout(2 * RENDER_MS);
  const repo = pushRepo({ [MMD]: { bytes: Buffer.from(SMALL("Linked")) } });
  await mockGithub(page, [repo], {}, { tokens: tokens() });
  await page.goto("./");
  await appStarted(page);
  await signInToGithub(page, FAKE_TOKEN);
  const dialog = await importFromGithub(page, PUSH_REPO, "");
  await dialog.waitFor({ state: "hidden" });
  await reportDialog(page).getByRole("button", { name: "Done" }).click();
  await canvasReady(page);
  await expect(githubControl(page)).toHaveAccessibleName("GitHub, up to date");

  await openPage(page, /^Metro map/);
  await shows(page, "Linked");
  // past the delay of a generated map's redraw
  await page.waitForTimeout(3000);
  await expect(githubControl(page)).toHaveAccessibleName("GitHub, up to date");
  await expect(githubControl(page).locator(".rail-count")).toHaveCount(0);
  // the count is live: a file written now is the only change
  await write(page, { "added.md": "new\n" });
  await expect(githubControl(page)).toHaveAccessibleName(
    "GitHub, 1 change to push",
  );
});

test("F-724 step 2 FI-55: Download SVG saves the drawing", async ({ page }) => {
  test.setTimeout(2 * RENDER_MS);
  await openMap(page, { [MMD]: WITH_LOGO });
  const { name, text } = await download(page);
  expect(name).toBe("metro_map.svg");
  expect(withoutMarker(text)).toBe(text);
  expect(text).toContain("data-station-id=");
});

test("F-724 step 3 FI-52: Cancel changes nothing; unticked leaves the SVG alone; one undo restores the map", async ({
  page,
}) => {
  test.setTimeout(2 * RENDER_MS);
  await openMap(page, { [MMD]: RNASEQ, [SVG]: THEIRS });
  const before = await allFiles(page);
  await openReplace(page);
  await expect(alsoReplace(page)).not.toBeChecked();
  await replaceDialog(page).getByRole("button", { name: "Cancel" }).click();
  await expect(replaceDialog(page)).toHaveCount(0);
  await expect(bar(page, "Build from workflow…")).toBeFocused();
  expect(await allFiles(page)).toEqual(before);

  await openReplace(page);
  await confirmReplace(page);
  await expect(page.getByText("Replaced the metro map.")).toBeVisible();
  await expect(bar(page, "Build from workflow…")).toBeFocused();
  await expect(badge(page)).toHaveCount(0);
  expect(await readFile(page, SVG)).toBe(THEIRS);
  expect((await historyStatus(page)).undo).toBe("Replace metro map");
  await undo(page).click();
  await expect.poll(() => readFile(page, MMD)).toBe(RNASEQ);
  expect(await allFiles(page)).toEqual(before);
});

test("F-724 step 3 FI-54: ticked replaces the SVG, and one undo restores both", async ({
  page,
}) => {
  test.setTimeout(2 * RENDER_MS);
  await openMap(page, { [MMD]: RNASEQ, [SVG]: THEIRS });
  const before = await allFiles(page);
  await openReplace(page);
  await alsoReplace(page).check();
  await confirmReplace(page);
  await expect
    .poll(() => svgIsCurrent(page), { timeout: RENDER_MS })
    .toBe(true);
  await undo(page).click();
  await expect.poll(() => readFile(page, SVG)).toBe(THEIRS);
  expect(await allFiles(page)).toEqual(before);
  await expect(badge(page)).toHaveText("Imported");
});

test("F-724 FI-54: a built map beside the user's own SVG is drawn on the page, and saved again once that picture goes", async ({
  page,
}) => {
  test.setTimeout(2 * RENDER_MS);
  await importedProject(page, {});
  await openPage(page, /^Metro map/);
  await page.getByRole("button", { name: "Build from workflow" }).click();
  await expect
    .poll(() => svgIsCurrent(page), { timeout: RENDER_MS })
    .toBe(true);
  await write(page, {
    [SVG]: THEIRS,
    [MMD]: (await readFile(page, MMD)) ?? "",
  });
  await expect(editor(page)).toContainText("so it isn't replaced");
  await shows(page, "<svg");
  expect((await download(page)).text).not.toContain("theirs");
  expect(await readFile(page, SVG)).toBe(THEIRS);
  // the picture is deleted: the map is drawn and saved as usual
  await write(page, { [SVG]: null });
  await expect
    .poll(() => svgIsCurrent(page), { timeout: RENDER_MS })
    .toBe(true);
  await expect(editor(page)).not.toContainText("so it isn't replaced");
});

test("F-724 step 4: a map nf-metro can't draw shows its reason without a traceback, and Open Code", async ({
  page,
}) => {
  test.setTimeout(2 * RENDER_MS);
  await importedProject(page, { [MMD]: "%%metro title: empty\ngraph LR\n" });
  await openPage(page, /^Metro map/);
  const alert = editor(page).getByRole("alert");
  await expect(alert).toContainText("The metro map couldn't be drawn.", {
    timeout: RENDER_MS,
  });
  await expect(alert.locator(".metro-error-reason")).toHaveText(
    /^the map defines no stations/,
  );
  await expect(alert).not.toContainText("Traceback");
  await expect(alert).not.toContainText('File "');
  await expect(bar(page, "Download SVG")).toBeDisabled();
  await alert.getByRole("button", { name: "Open Code" }).click();
  await expect(page.locator(".monaco-editor")).toBeVisible();
  await expect(editor(page)).toHaveCount(0);
  expect(
    await page.evaluate(() => document.activeElement === document.body),
  ).toBe(false);
});

test("F-724 UX-16: with two maps the picker switches; a plain Mermaid .mmd opens in a tab; the rail has no +", async ({
  page,
}) => {
  test.setTimeout(2 * RENDER_MS);
  await importedProject(page, {
    "docs/flow.mmd": SMALL("Docs flow"),
    "docs/plain.mmd": "graph LR\n    a --> b\n",
  });
  await expect(
    railItem(page, /^Metro map/).locator(".rail-missing"),
  ).toHaveCount(0);
  await openPage(page, /^Metro map/);
  // the only map isn't the main one: it shows, and the picker offers to create the main one
  await shows(page, "Docs flow");
  await expect(picker(page)).toContainText("docs/flow.mmd");
  await expect(bar(page, "Build from workflow…")).toHaveCount(0);
  await picker(page).click();
  await page.getByRole("option", { name: /Not created yet/ }).click();
  await expect(badge(page)).toHaveText("Not created yet");
  await expect(
    page.getByRole("button", { name: "Build from workflow" }),
  ).toBeVisible();

  await write(page, { [MMD]: SMALL("Main map") });
  await expect(badge(page)).toHaveText("Imported");
  await shows(page, "Main map");
  await picker(page).click();
  await page.getByRole("option", { name: "docs/flow.mmd" }).click();
  await shows(page, "Docs flow");
  expect(await readFile(page, SVG)).toBeNull();

  // from the Files view: the page switches to the file that was opened
  await openPage(page, /^Workflow/);
  await showFiles(page);
  await treeRow(page, "docs").click();
  await treeRow(page, "docs/plain.mmd").click();
  await expect(page.getByRole("tab", { name: /plain\.mmd/ })).toBeVisible();
  await treeRow(page, "assets").click();
  await treeRow(page, MMD).click();
  await shows(page, "Main map");
  await openPage(page, /^Workflow/);
  await treeRow(page, "docs/flow.mmd").click();
  await expect(picker(page)).toContainText("docs/flow.mmd");
});

for (const scheme of SCHEMES) {
  test(`F-724 QA-10 in ${scheme}: axe on the page and dialog`, async ({
    page,
  }) => {
    test.setTimeout(2 * RENDER_MS);
    await page.emulateMedia({ colorScheme: scheme });
    await openMap(page, {
      [MMD]: WITH_LOGO,
      [SVG]: THEIRS,
      "docs/flow.mmd": SMALL("Docs flow"),
    });
    // the editor in the frame is nf-metro's
    await expectNoAxeViolations(page, `the imported metro map, ${scheme}`, {
      exclude: ["iframe"],
    });
    await openReplace(page);
    await expectNoAxeViolations(page, `the replace dialog, ${scheme}`, {
      include: "dialog[open]",
    });
  });
}

test(
  "F-724 @visual: imported map and Replace dialog, light and dark",
  { tag: VISUAL_TAG },
  async ({ browser }, testInfo) => {
    test.setTimeout(4 * RENDER_MS);
    const { baseline, assertNone } = baselineCollector();
    for (const scheme of SCHEMES) {
      const page = await freshPage(browser, testInfo, scheme, {
        width: 1440,
        height: 900,
      });
      await grantPersistence(page);
      await openMap(page, { [MMD]: RNASEQ, [SVG]: THEIRS });
      await page.evaluate(() =>
        (document.activeElement as HTMLElement | null)?.blur(),
      );
      await page.mouse.move(0, 0);
      await expect(saveState(page)).toHaveText("Saved in this browser");
      await expect(problemsReady(page)).toBeVisible();
      await baseline(page, testInfo, `f724-metro-imported-${scheme}.png`);
      await openReplace(page);
      await page.mouse.move(0, 0);
      await baseline(page, testInfo, `f724-metro-replace-${scheme}.png`);
      await page.context().close();
    }
    assertNone();
  },
);
