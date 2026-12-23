// F-726 (ADR 0140): the Docs site page as a preview of the site that is edited in place, with the code beside it in Split.
import { join } from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { expectNoAxeViolations } from "./a11y.ts";
import { VISUAL_TAG } from "./browsers.ts";
import { openProject } from "./canvas.ts";
import { clickCode, codeReady, monacoChunks, radio } from "./code-view.ts";
import { watchForCspViolations } from "./csp.ts";
import { baselineCollector, freshPage, SCHEMES } from "./design.ts";
import { readProject } from "./engine.ts";
import { applyThroughStore, historyStatus } from "./history.ts";
import { problemsReady } from "./problems.ts";
import { readFile } from "./projects.ts";
import { openPage } from "./rail.ts";
import { PREVIEW_ORIGIN } from "./urls.ts";

const TEMPLATE = join(
  REPO_ROOT,
  "packages/lang-2610/templates/samplesheet-multiqc",
);
const FASTQC = "modules/local/fastqc/main.nf";
const SCHEMA = "nextflow_schema.json";
const ABOUT = "Runs FastQC on the reads of one sample.";
const SETUP =
  "One-time setup: in the repository's Settings → Pages, set Source to GitHub Actions.";
const README = `# Demo pipeline

A first paragraph.

## Running it

Run it with Nextflow.

${SETUP}
`;

type Files = { path: string; text: string }[];

function project(readme = README): Files {
  return [
    ...readProject(TEMPLATE).filter((f) => f.path !== "README.md"),
    { path: ".github/workflows/docs.yml", text: "on: push\n" },
    { path: "README.md", text: readme },
    { path: "docs/usage.md", text: "# Usage\n\nHow to run it.\n" },
    { path: "docs/output.md", text: "# Output\n\nWhat it writes.\n" },
    {
      path: "lib/utils.nf",
      text: "/**\n * Doubles a number.\n */\ndef twice(x) {\n    x * 2\n}\n",
    },
  ];
}

const nav = (page: Page) =>
  page.getByRole("navigation", { name: "Documentation" });
const section = (page: Page, name: string) =>
  nav(page).getByRole("button", { name, exact: true }).click();
const field = (page: Page, name: string) =>
  page.getByRole("textbox", { name, exact: true });
const path = (page: Page) => page.locator(".page-path");
const codeHost = (page: Page) => page.locator(".code-editor-host");

async function open(page: Page, files: Files = project()): Promise<void> {
  await page.goto("./");
  await openProject(page, files);
  await openPage(page, /^Docs site/);
  await expect(field(page, "README")).toHaveClass(/rt-content/);
}

/** Puts the cursor at the end of the line that is clicked. */
async function atEnd(page: Page, target: Locator): Promise<void> {
  await target.click();
  await page.keyboard.press("End");
}

/** An editor, not the text that stands in for it until it is near the view. */
async function editorOf(page: Page, name: string): Promise<Locator> {
  const editor = field(page, name);
  // again if the stand-in is replaced by the editor during the scroll, which fails on a detached element
  await expect(async () => {
    await editor.scrollIntoViewIfNeeded({ timeout: 2000 });
    await expect(editor).toHaveClass(/rt-content/, { timeout: 2000 });
  }).toPass({ timeout: 15_000 });
  return editor;
}

const file = async (page: Page, name: string): Promise<string> =>
  (await readFile(page, name)) ?? "";
const expectFile = (page: Page, name: string, text: string) =>
  expect.poll(() => file(page, name)).toBe(text);

/** The code beside the preview, as drawn. */
const codeText = async (page: Page): Promise<string> =>
  (await page.locator(".code-editor-host .view-lines").innerText()).replaceAll(
    "\u00a0",
    " ",
  );

test.beforeEach(({ browserName }) => {
  test.skip(browserName !== "chromium", "one browser is enough");
});

test("F-726 step 1 UX-80: the site's sections, then what stays in the repository, then Publishing", async ({
  page,
}) => {
  await open(page);
  await expect(page.locator(".page-bar .badge")).toHaveText("Set up");
  await expect(nav(page).locator(".docs-nav-item")).toHaveText([
    "Overview",
    "Parameters",
    "Workflows",
    "Processes",
    "Functions",
    "Usage",
    "Output",
    "Publishing",
  ]);
  await expect(
    nav(page).getByRole("region", {
      name: "In the repository, not on the site",
    }),
  ).toContainText("Usage");
  await expect(path(page)).toHaveText("README.md");

  await section(page, "Processes");
  await expect(
    page.getByRole("heading", { name: "process FASTQC" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "process MULTIQC" }),
  ).toBeVisible();
  await expect(path(page)).toHaveText(FASTQC);
  await section(page, "Functions");
  await expect(
    page.getByRole("heading", { name: "function twice" }),
  ).toBeVisible();
  await section(page, "Usage");
  await expect(await editorOf(page, "Usage")).toContainText("How to run it.");
  await section(page, "Publishing");
  await expect(
    page.getByText(
      "In the repository's Settings → Pages, set Source to GitHub Actions.",
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: ".github/workflows/docs.yml" }),
  ).toBeVisible();
  await expect(path(page)).toHaveText(".github/workflows/docs.yml");
  await expect(page.getByRole("radiogroup", { name: "View mode" })).toHaveCount(
    0,
  );
});

test("F-726 step 2 FI-45: an edit changes only that text in the README, the schema or the doc comment, and a region opens its source", async ({
  page,
}) => {
  const watch = await watchForCspViolations(page);
  await open(page);

  await atEnd(
    page,
    field(page, "README").getByText("A first paragraph.", { exact: true }),
  );
  await page.keyboard.type(" And a second sentence.");
  await expectFile(
    page,
    "README.md",
    README.replace(
      "A first paragraph.",
      "A first paragraph. And a second sentence.",
    ),
  );

  await section(page, "Parameters");
  const schema = await file(page, SCHEMA);
  await atEnd(page, await editorOf(page, "Description of --input"));
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" Required.");
  await expectFile(
    page,
    SCHEMA,
    schema.replace("single-end reads.", "single-end reads. Required."),
  );

  await section(page, "Processes");
  const process = await file(page, FASTQC);
  await atEnd(page, await editorOf(page, "Description of FASTQC"));
  await page.keyboard.type(" It is quick.");
  await expectFile(
    page,
    FASTQC,
    process.replace(ABOUT, `${ABOUT} It is quick.`),
  );

  // the source link opens the file at the declaration, beside the preview
  const link = page.getByRole("button", { name: new RegExp(`^${FASTQC}:`) });
  const line = (await link.innerText()).split(":").at(-1);
  await link.click();
  await expect(radio(page, "Split")).toBeChecked();
  await expect(path(page)).toHaveText(FASTQC);
  await expect(codeHost(page)).toHaveAttribute(
    "data-mark-lines",
    new RegExp(`^${line}-`),
  );
  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
});

test("F-726 step 3 FI-46: front matter, HTML, an alert, a task list and an image keep every byte", async ({
  page,
}) => {
  const readme = `---
title: Demo
---

# Demo pipeline

<p align="center">Centred <b>HTML</b></p>

> [!NOTE]
> Keep   this.

- [ ] task one
- [x] task two

![logo](docs/missing.png)

*   An odd   list marker

Edit this paragraph.

${SETUP}
`;
  await open(page, project(readme));
  await atEnd(
    page,
    field(page, "README").getByText("Edit this paragraph.", { exact: true }),
  );
  await page.keyboard.type(" Done.");
  await expectFile(
    page,
    "README.md",
    readme.replace("Edit this paragraph.", "Edit this paragraph. Done."),
  );
  // the note above the editor stays clear of its focus ring
  const note = await page.locator(".docs-field > .docs-note").boundingBox();
  const editor = await field(page, "README").boundingBox();
  expect((note?.y ?? 0) + (note?.height ?? 0)).toBeLessThanOrEqual(
    (editor?.y ?? 0) - 4,
  );
});

test("F-726 step 4 UX-83: a burst is one undo step, */ is refused and stays, and an undo from elsewhere shows in the focused field", async ({
  page,
}) => {
  await open(page);
  await section(page, "Processes");
  const before = await file(page, FASTQC);
  const history = await historyStatus(page);
  const about = await editorOf(page, "Description of FASTQC");
  await atEnd(page, about);
  await page.keyboard.type(" One.");
  await expectFile(page, FASTQC, before.replace(ABOUT, `${ABOUT} One.`));
  await page.keyboard.type(" Two.");
  await expectFile(page, FASTQC, before.replace(ABOUT, `${ABOUT} One. Two.`));
  expect((await historyStatus(page)).undoCount).toBe(history.undoCount + 1);

  // from elsewhere: the button is pressed without taking the focus
  await page
    .getByRole("button", { name: "Undo", exact: true })
    .evaluate((button: HTMLButtonElement) => button.click());
  await expectFile(page, FASTQC, before);
  await expect(about).toHaveText(ABOUT);
  await expect(about).toBeFocused();
  // cleared, then brought back: no empty paragraph is left above it
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await expect.poll(() => file(page, FASTQC)).not.toContain(ABOUT);
  await page
    .getByRole("button", { name: "Undo", exact: true })
    .evaluate((button: HTMLButtonElement) => button.click());
  await expectFile(page, FASTQC, before);
  await expect(about).toHaveText(ABOUT);
  await expect(about.locator("p")).toHaveCount(1);
  await applyThroughStore(page, {
    kind: "replaceFileText",
    path: FASTQC,
    text: before.replace(ABOUT, "Written elsewhere."),
  });
  await expect(about).toHaveText("Written elsewhere.");
  await expect(about).toBeFocused();

  await atEnd(page, about);
  await page.keyboard.type(" a */ b");
  await expect(page.getByRole("alert")).toContainText(
    "A description can't contain */ because it would end the comment.",
  );
  await expect(about).toContainText("a */ b");
  expect(await file(page, FASTQC)).toBe(
    before.replace(ABOUT, "Written elsewhere."),
  );
});

for (const scheme of SCHEMES)
  test(`F-726 step 5 QA-10 QA-14: axe on the preview in ${scheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await open(page);
    for (const name of ["Overview", "Parameters", "Processes", "Publishing"]) {
      await section(page, name);
      await expectNoAxeViolations(page, `the ${name} page, ${scheme}`);
    }
  });

test("F-726 step 5 QA-10: with the keyboard alone, into an editor, bold, to the toolbar and out with Tab", async ({
  page,
}) => {
  await open(page);
  const readme = field(page, "README");
  const focusedIn = (selector: string) =>
    page.evaluate((s) => document.activeElement?.closest(s) !== null, selector);
  const press = async (key: string, until: () => Promise<boolean>) => {
    for (let i = 0; i < 40 && !(await until()); i++)
      await page.keyboard.press(key);
    expect(await until()).toBe(true);
  };
  await nav(page)
    .getByRole("button", { name: "Publishing", exact: true })
    .focus();
  await press("Tab", () =>
    readme.evaluate((e) => e === document.activeElement),
  );
  await page.keyboard.press("ControlOrMeta+Home");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ControlOrMeta+Shift+ArrowLeft");
  await page.keyboard.press("ControlOrMeta+b");
  await expect
    .poll(() => file(page, "README.md"))
    .toContain("A first **paragraph**.");

  await page.keyboard.press("Alt+F10");
  expect(await focusedIn(".rt-toolbar")).toBe(true);
  const first = await page.evaluate(() =>
    document.activeElement?.getAttribute("aria-label"),
  );
  await page.keyboard.press("ArrowRight");
  expect(await focusedIn(".rt-toolbar")).toBe(true);
  expect(
    await page.evaluate(() =>
      document.activeElement?.getAttribute("aria-label"),
    ),
  ).not.toBe(first);
  // one tab stop: the next Tab is past it
  await page.keyboard.press("Tab");
  expect(await focusedIn(".rt-toolbar")).toBe(false);
  await press("Tab", () =>
    readme.evaluate((e) => e === document.activeElement),
  );
  await page.keyboard.press("Tab");
  await expect(readme).not.toBeFocused();
});

test("F-726 step 5 QA-31 IO-41: a hostile README runs nothing and requests nothing", async ({
  page,
}) => {
  const watch = await watchForCspViolations(page);
  const outside: string[] = [];
  page.on("request", (r) => {
    const url = r.url();
    if (/^https?:/.test(url) && new URL(url).origin !== PREVIEW_ORIGIN)
      outside.push(url);
  });
  const readme = `# Demo

<script>window.__ran = true;</script>

<img src="https://evil.example/a.png" onerror="window.__ran = true">

Text <img src=x onerror="window.__ran = true"> and <iframe src="https://evil.example/"></iframe> more.

![remote](https://evil.example/b.png)

[click](javascript:window.__ran=true)

Last.

${SETUP}
`;
  await open(page, project(readme));
  await field(page, "README").getByText("click", { exact: true }).click();
  await atEnd(page, field(page, "README").getByText("Last.", { exact: true }));
  await page.keyboard.type(" Edited.");
  await expect
    .poll(() => file(page, "README.md"))
    .toBe(readme.replace("Last.", "Last. Edited."));
  expect(
    await page.evaluate(
      () => (window as unknown as { __ran?: boolean }).__ran ?? false,
    ),
  ).toBe(false);
  expect(outside).toEqual([]);
  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
});

test("F-726 step 6 UX-85: Split shows the file of the focused field, an edit appears in it, and typing in the code changes the preview", async ({
  page,
}) => {
  const watch = await watchForCspViolations(page);
  const requested: string[] = [];
  page.on("request", (r) => requested.push(new URL(r.url()).pathname));
  const chunks = monacoChunks().map((f) => `/${f}`);
  const monaco = () =>
    requested.filter((p) => chunks.some((c) => p.endsWith(c)));
  await open(page);
  await section(page, "Parameters");
  await editorOf(page, "Description of --input");
  // Preview requests no code editor
  expect(chunks.length).toBeGreaterThan(0);
  expect(monaco()).toEqual([]);

  await radio(page, "Split").click();
  await expect(codeHost(page)).toBeVisible();
  await (await editorOf(page, "Description of --input")).click();
  await expect(path(page)).toHaveText(SCHEMA);
  const described = (await file(page, SCHEMA))
    .split("\n")
    .findIndex((l) => l.includes('"description": "The samplesheet'));
  await expect(codeHost(page)).toHaveAttribute(
    "data-mark-lines",
    `${described + 1}-${described + 1}`,
  );
  expect(monaco().length).toBeGreaterThan(0);

  await section(page, "Processes");
  const process = await file(page, FASTQC);
  const about = await editorOf(page, "Description of FASTQC");
  await atEnd(page, about);
  await expect(path(page)).toHaveText(FASTQC);
  const at = process.split("\n").indexOf(` * ${ABOUT}`) + 1;
  await expect(codeHost(page)).toHaveAttribute(
    "data-mark-lines",
    `${at}-${at}`,
  );
  await page.keyboard.type(" It writes an HTML report and a zip archive.");
  await expect.poll(() => codeText(page)).toContain("zip archive.");
  // the long line wraps, and the highlight covers both of its rows
  await expect
    .poll(() => page.locator(".code-editor-host .code-node-lines").count())
    .toBeGreaterThan(1);
  await expect(about).toBeFocused();

  // typing in the code, at the end of the highlighted line
  await clickCode(page);
  await page.keyboard.press("ControlOrMeta+Home");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(page.locator(".code-status-position")).toHaveText(/^Ln 4,/);
  await page.keyboard.press("End");
  await page.keyboard.press("End");
  await page.keyboard.type(" Typed in code.");
  await expect(about).toContainText("Typed in code.");
  await expect.poll(() => file(page, FASTQC)).toContain("Typed in code.");

  // a Markdown block's highlight moves with what is typed above it
  await section(page, "Overview");
  await (await editorOf(page, "README"))
    .getByText("Run it with Nextflow.", { exact: true })
    .click();
  await expect(path(page)).toHaveText("README.md");
  const marked = async () =>
    Number(
      (await codeHost(page).getAttribute("data-mark-lines"))?.split("-")[0],
    );
  await expect.poll(marked).toBe(7);
  await clickCode(page);
  await page.keyboard.press("ControlOrMeta+Home");
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Inserted above.");
  await expect(field(page, "README")).toContainText("Inserted above.");
  await expect.poll(marked).toBe(9);
  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
});

const SHOTS: readonly {
  readonly name: string;
  show(page: Page): Promise<void>;
  /** Waited for once the focus and the pointer are away. */
  settled?(page: Page): Promise<void>;
}[] = [
  { name: "overview", show: async () => {} },
  {
    name: "parameters",
    show: async (page) => {
      await section(page, "Parameters");
      await editorOf(page, "Description of --input");
    },
  },
  {
    name: "processes",
    show: async (page) => {
      await section(page, "Processes");
      await editorOf(page, "Description of FASTQC");
    },
  },
  {
    name: "split",
    show: async (page) => {
      await section(page, "Processes");
      await radio(page, "Split").click();
      await (await editorOf(page, "Description of FASTQC")).click();
      await expect(codeHost(page)).toHaveAttribute("data-mark-lines", /\d/);
      await expect(path(page)).toHaveText(FASTQC);
    },
    settled: async (page) => {
      // Monaco colours the code after it shows it: the comment then has a colour of its own
      const lines = page.locator(".monaco-editor .view-line");
      const spans = lines.locator("span[class^='mtk']");
      await expect
        .poll(() =>
          spans.evaluateAll((els) => new Set(els.map((e) => e.className)).size),
        )
        .toBeGreaterThan(1);
      await expect(
        lines.filter({ hasText: "/**" }).locator("span[class^='mtk']").first(),
      ).not.toHaveClass(/\bmtk1\b/);
      // and its scrollbar has faded
      await codeReady(page);
    },
  },
];

test(
  "F-726 @visual: the preview and Split in light and dark",
  { tag: VISUAL_TAG },
  async ({ browser }, testInfo) => {
    test.setTimeout(180_000);
    const { baseline, assertNone } = baselineCollector();
    for (const scheme of SCHEMES) {
      const page = await freshPage(browser, testInfo, scheme, {
        width: 1440,
        height: 900,
      });
      for (const shot of SHOTS) {
        await open(page);
        await shot.show(page);
        await page.evaluate(() =>
          (document.activeElement as HTMLElement | null)?.blur(),
        );
        await page.mouse.move(0, 0);
        await expect(problemsReady(page)).toBeVisible();
        await shot.settled?.(page);
        await baseline(page, testInfo, `f726-${shot.name}-${scheme}.png`);
      }
      await page.context().close();
    }
    assertNone();
  },
);
