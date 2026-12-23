// F-724 (FI-52, FI-54, FI-55, UX-16): a metro map nf-builder didn't make is drawn in the page and never written; replacing
// it is one undo step.
import { expect, type Page, test } from "@playwright/test";
import { expectNoAxeViolations } from "./a11y.ts";
import { VISUAL_TAG } from "./browsers.ts";
import { canvasReady, layoutSettled } from "./canvas.ts";
import {
  baselineCollector,
  freshPage,
  grantPersistence,
  SCHEMES,
} from "./design.ts";
import { showFiles, treeRow } from "./files.ts";
import { FAKE_TOKEN, signInToGithub, tokens } from "./github-account.ts";
import { importFromGithub, reportDialog } from "./github-import.ts";
import { mockGithub } from "./github-mock.ts";
import { githubControl, PUSH_REPO, pushRepo } from "./github-push.ts";
import { historyStatus } from "./history.ts";
import {
  goldenFile,
  MMD,
  SVG,
  svgIsCurrent,
  watchMetroRequests,
  withoutMarker,
} from "./metro.ts";
import { problemsReady } from "./problems.ts";
import { appStarted, readFile } from "./projects.ts";
import { openPage, railItem } from "./rail.ts";
import { createFromTemplate } from "./templates.ts";

const RENDER_MS = 150_000;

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

type Hook = {
  nfBuilderEngine: {
    writeFiles(f: { path: string; text: string }[]): Promise<unknown>;
    listFiles(): Promise<{ files: { path: string }[] }>;
    readFile(path: string): Promise<string | null>;
  };
};

const write = (page: Page, files: Record<string, string>) =>
  page.evaluate(
    (list) => (window as unknown as Hook).nfBuilderEngine.writeFiles(list),
    Object.entries(files).map(([path, text]) => ({ path, text })),
  );

/** Every text file of the project, by path. */
const allFiles = (page: Page): Promise<Record<string, string | null>> =>
  page.evaluate(async () => {
    const engine = (window as unknown as Hook).nfBuilderEngine;
    const out: Record<string, string | null> = {};
    for (const { path } of (await engine.listFiles()).files)
      out[path] = await engine.readFile(path);
    return out;
  });

const pane = (page: Page) => page.locator(".metro-pane");
const image = (page: Page) => page.locator(".metro-pane img.metro-map-image");
const note = (page: Page) => page.getByRole("note");
const badge = (page: Page) => page.locator(".page-bar .badge");
const undo = (page: Page) => page.getByRole("button", { name: /^Undo/ });
const bar = (page: Page, name: string) =>
  page.locator(".page-bar").getByRole("button", { name, exact: true });
const picker = (page: Page) =>
  page.getByRole("combobox", { name: "Metro map file" });
const replaceDialog = (page: Page) =>
  page.getByRole("dialog", { name: "Replace with a generated map" });

/** The pane's picture is drawn and nothing is being drawn. */
async function drawn(page: Page): Promise<void> {
  await expect(pane(page)).toHaveAttribute("data-metro-status", "idle", {
    timeout: RENDER_MS,
  });
  await expect(image(page)).toBeVisible({ timeout: RENDER_MS });
  await expect
    .poll(() => image(page).evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBeGreaterThan(0);
}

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
  await page.goto("./");
  await appStarted(page);
  await createFromTemplate(page, "Hello world", "imported-map");
  await canvasReady(page);
  await layoutSettled(page);
  await write(page, files);
}

async function openMap(
  page: Page,
  files: Record<string, string>,
): Promise<void> {
  await importedProject(page, files);
  await openPage(page, /^Metro map/);
  await drawn(page);
}

async function openReplace(page: Page): Promise<void> {
  await bar(page, "Replace with a generated map…").click();
  await expect(
    replaceDialog(page).getByTestId("metro-diff").locator("*").first(),
  ).toBeVisible();
  await expect(
    replaceDialog(page).getByRole("button", { name: "Replace map" }),
  ).toBeEnabled();
}

test.beforeEach(({ browserName }) => {
  test.skip(browserName !== "chromium", "one browser is enough");
});

test("F-724 step 1 FI-54 FI-55 QA-01: an nf-core style map is drawn once the page opens, and no file changes", async ({
  page,
}) => {
  test.setTimeout(2 * RENDER_MS);
  const requests = watchMetroRequests(page);
  await importedProject(page, { [MMD]: WITH_LOGO });
  const before = await allFiles(page);
  await page.waitForTimeout(2000);
  expect(requests).toEqual([]);
  await openPage(page, /^Metro map/);
  await drawn(page);
  expect(requests.length).toBeGreaterThan(0);
  await expect(badge(page)).toHaveText("Imported");
  await expect(note(page)).toHaveText(
    "nf-builder draws this map but doesn't change it. Edit it in Code, or replace it with one that follows the workflow. Its logo isn't drawn here.",
  );
  await expect(page.getByRole("region", { name: "Map settings" })).toHaveCount(
    0,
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
  await expect(page.locator(".save-state")).toHaveText("Saved in this browser");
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
  await drawn(page);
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
  expect(text.trimEnd()).toBe(
    goldenFile("rnaseq_metro", "svg", "upstream").trimEnd(),
  );
});

test("F-724 step 3 FI-52: Cancel changes nothing; unticked leaves the SVG alone; one undo restores the map", async ({
  page,
}) => {
  test.setTimeout(2 * RENDER_MS);
  await openMap(page, { [MMD]: RNASEQ, [SVG]: THEIRS });
  const before = await allFiles(page);
  await openReplace(page);
  const box = replaceDialog(page).getByRole("checkbox", {
    name: "Also replace docs/images/metro_map.svg",
  });
  await expect(box).not.toBeChecked();
  await replaceDialog(page).getByRole("button", { name: "Cancel" }).click();
  await expect(replaceDialog(page)).toHaveCount(0);
  await expect(bar(page, "Replace with a generated map…")).toBeFocused();
  expect(await allFiles(page)).toEqual(before);

  await openReplace(page);
  await replaceDialog(page)
    .getByRole("button", { name: "Replace map" })
    .click();
  await expect(replaceDialog(page)).toHaveCount(0);
  await expect(page.getByText("Replaced the metro map.")).toBeVisible();
  await expect(bar(page, "Regenerate…")).toBeFocused();
  await expect(badge(page)).toHaveText("Follows the workflow");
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
  await replaceDialog(page)
    .getByRole("checkbox", { name: "Also replace docs/images/metro_map.svg" })
    .check();
  await replaceDialog(page)
    .getByRole("button", { name: "Replace map" })
    .click();
  await expect(replaceDialog(page)).toHaveCount(0);
  await expect
    .poll(() => svgIsCurrent(page), { timeout: RENDER_MS })
    .toBe(true);
  await drawn(page);
  await undo(page).click();
  await expect.poll(() => readFile(page, SVG)).toBe(THEIRS);
  expect(await allFiles(page)).toEqual(before);
  await expect(badge(page)).toHaveText("Imported");
});

test("F-724 FI-54: a generated map beside the user's own SVG is drawn on the page, and saved again once that picture goes", async ({
  page,
}) => {
  test.setTimeout(2 * RENDER_MS);
  await importedProject(page, {});
  await openPage(page, /^Metro map/);
  await page.getByRole("button", { name: "Add metro map" }).click();
  await expect
    .poll(() => svgIsCurrent(page), { timeout: RENDER_MS })
    .toBe(true);
  await write(page, {
    [SVG]: THEIRS,
    [MMD]: (await readFile(page, MMD)) ?? "",
  });
  await drawn(page);
  await expect(pane(page)).toContainText("so it isn't replaced");
  expect((await download(page)).text).not.toContain("theirs");
  expect(await readFile(page, SVG)).toBe(THEIRS);
  // the picture is deleted: the map is drawn and saved as usual
  await page.evaluate(
    (path) =>
      (window as unknown as Hook).nfBuilderEngine.writeFiles([
        { path, text: null as unknown as string },
      ]),
    SVG,
  );
  await expect
    .poll(() => svgIsCurrent(page), { timeout: RENDER_MS })
    .toBe(true);
  await drawn(page);
  await expect(pane(page)).not.toContainText("so it isn't replaced");
});

test("F-724 step 4: a broken map shows nf-metro's reason without a traceback, and Open Code", async ({
  page,
}) => {
  test.setTimeout(2 * RENDER_MS);
  await importedProject(page, { [MMD]: "%%metro title: empty\ngraph LR\n" });
  await openPage(page, /^Metro map/);
  const alert = pane(page).getByRole("alert");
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
  await expect(pane(page)).toHaveCount(0);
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
  await drawn(page);
  await expect(picker(page)).toContainText("docs/flow.mmd");
  await expect(bar(page, "Replace with a generated map…")).toHaveCount(0);
  await expect(note(page)).toHaveText(
    "nf-builder draws this map but doesn't change it. Edit it in Code.",
  );
  await picker(page).click();
  await page.getByRole("option", { name: /Not created yet/ }).click();
  await expect(badge(page)).toHaveText("Not created yet");
  await expect(
    page.getByRole("button", { name: "Add metro map" }),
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
    await expectNoAxeViolations(page, `the imported metro map, ${scheme}`);
    await openReplace(page);
    await expectNoAxeViolations(page, `the replace dialog, ${scheme}`);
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
      const still = async () => {
        await page.evaluate(() =>
          (document.activeElement as HTMLElement | null)?.blur(),
        );
        await page.mouse.move(0, 0);
        await expect(page.locator(".save-state")).toHaveText(
          "Saved in this browser",
        );
        await expect(problemsReady(page)).toBeVisible();
      };
      await still();
      await baseline(page, testInfo, `f724-metro-imported-${scheme}.png`);
      await openReplace(page);
      await page.mouse.move(0, 0);
      await baseline(page, testInfo, `f724-metro-replace-${scheme}.png`);
      await page.context().close();
    }
    assertNone();
  },
);
