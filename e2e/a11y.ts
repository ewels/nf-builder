// Axe on the main screens (F-701, QA-10, QA-14, ADR 0105): WCAG 2.0, 2.1 and 2.2 A and AA rules, in light and dark.
// F-710 to F-717 call `expectNoAxeViolations` for the screens they redesign.
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import {
  canvasReady,
  layoutSettled,
  NODE,
  node,
  openFixture,
  openProject,
  selectNode,
} from "./canvas.ts";
import { editor, radio } from "./code-view.ts";
import { F601_FORMS_AFTER, openConfigPage } from "./config.ts";
import { readProject } from "./engine.ts";
import { showFiles, treeRow } from "./files.ts";
import { openStoredFixture } from "./history.ts";
import { openPathInUi } from "./markdown.ts";
import {
  CONFIGURE_START,
  GREET_NODE,
  openCodeTab,
  openPopupByDoubleClick,
  popup,
} from "./popup.ts";
import { openProblemsFixture, problemsReady, statusCount } from "./problems.ts";
import { createProjectInUi } from "./projects.ts";
import { openPage, openSettings } from "./rail.ts";
import { NARROW, openStoredCanvas, resize } from "./read-only.ts";

/** The rule sets QA-14 asks for: WCAG 2.0, 2.1 and 2.2, levels A and AA. */
const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** The canvas drawing: QA-10 exempts it from colour contrast, and from nothing else. */
const CANVAS_DRAWING = [".react-flow__edges", ".react-flow__nodes"];

/**
 * The chain toggle sits on a node, and the nodes scale with the canvas zoom: at 100 % it is 18 px, so on a fitted graph
 * it is smaller than 24 px on screen (WCAG 2.5.8). Its function has an equivalent control of full size, the Expand chain
 * and Collapse chain items of the node's menu, which WCAG 2.5.8 accepts. Left out of `target-size` only (ADR 0105).
 */
const CHAIN_TOGGLE = [".canvas-chain-toggle"];

export interface AxeOptions {
  /** Limits the check to this selector (the whole page by default). */
  readonly include?: string;
  /** Selectors left out of every rule, such as a frame whose page isn't ours. */
  readonly exclude?: readonly string[];
  /** Selectors left out of the colour-contrast rule only; every other rule still checks them. */
  readonly noContrast?: readonly string[];
  /** Selectors left out of the target-size rule only. */
  readonly noTargetSize?: readonly string[];
}

interface AxeViolation {
  readonly id: string;
  readonly nodes: string[];
}

function summarise(
  violations: {
    id: string;
    nodes: { target: unknown[]; failureSummary?: string }[];
  }[],
): AxeViolation[] {
  return violations.map((v) => ({
    id: v.id,
    nodes: v.nodes.map((n) => `${n.target.join(" ")} ${n.failureSummary}`),
  }));
}

/** Waits past the lazy forms' fallback, so axe doesn't read a spinner. */
async function settled(page: Page): Promise<void> {
  await expect(page.getByText("Loading the form…")).toHaveCount(0);
}

/** Colour-contrast violations under `include` (the whole page by default), drawing included. */
export async function contrastViolations(
  page: Page,
  include?: string,
): Promise<AxeViolation[]> {
  const builder = new AxeBuilder({ page }).withRules(["color-contrast"]);
  if (include) builder.include(include);
  return summarise((await builder.analyze()).violations);
}

/** Every WCAG A and AA violation: contrast with `noContrast` left out, every other rule on the whole of `include`. */
export async function axeViolations(
  page: Page,
  options: AxeOptions = {},
): Promise<AxeViolation[]> {
  await settled(page);
  const rules = new AxeBuilder({ page })
    .withTags(AXE_TAGS)
    .disableRules(["color-contrast", "target-size"]);
  const sizes = new AxeBuilder({ page }).withRules(["target-size"]);
  const contrast = new AxeBuilder({ page }).withRules(["color-contrast"]);
  if (options.include) {
    rules.include(options.include);
    contrast.include(options.include);
    sizes.include(options.include);
  }
  for (const selector of options.exclude ?? [])
    for (const builder of [rules, contrast, sizes]) builder.exclude(selector);
  for (const selector of options.noContrast ?? []) contrast.exclude(selector);
  for (const selector of options.noTargetSize ?? []) sizes.exclude(selector);
  // axe runs once at a time in a page
  const others = await rules.analyze();
  const colours = await contrast.analyze();
  const targets = await sizes.analyze();
  return summarise([
    ...others.violations,
    ...colours.violations,
    ...targets.violations,
  ]);
}

/** Fails, naming the screen and each node, when axe finds a violation. */
export async function expectNoAxeViolations(
  page: Page,
  screen: string,
  options: AxeOptions = {},
): Promise<void> {
  const found = await axeViolations(page, {
    noContrast: CANVAS_DRAWING,
    noTargetSize: CHAIN_TOGGLE,
    ...options,
  });
  expect(found, `axe violations on ${screen}`).toEqual([]);
}

interface MainScreen {
  readonly id: string;
  readonly name: string;
  /** Opens the screen in a fresh page at 1440 px, with the colour scheme already emulated. */
  open(page: Page): Promise<void>;
}

const CASES = join(REPO_ROOT, "tools/oracle/cases");

/** A project opened from the f205 canvas fixture with its graph drawn and still. */
async function openBuilder(page: Page): Promise<void> {
  await page.goto("./");
  await openFixture(page);
  await canvasReady(page);
  await layoutSettled(page);
}

async function waitForForm(page: Page, state: string): Promise<void> {
  const form = page.locator(`[${state}="ready"]`);
  await expect(form).toBeVisible();
  await expect(form.getByText("Loading the form…")).toHaveCount(0);
  await expect(form.locator("input, textarea, button").first()).toBeVisible();
}

/** The screens QA-14 names, each with what it takes to show it. */
export const MAIN_SCREENS: readonly MainScreen[] = [
  {
    id: "welcome",
    name: "the welcome screen",
    open: async (page) => {
      await page.goto("./");
      await expect(page.locator(".welcome")).toBeVisible();
    },
  },
  {
    id: "new-project",
    name: "the New project dialog",
    open: async (page) => {
      await page.goto("./");
      await page
        .locator(".welcome")
        .getByRole("button", { name: "New project" })
        .click();
      await expect(
        page.getByRole("dialog", { name: "New project" }),
      ).toBeVisible();
    },
  },
  { id: "graph", name: "the builder in Graph mode", open: openBuilder },
  {
    id: "split",
    name: "the builder in Split mode",
    open: async (page) => {
      await openBuilder(page);
      await radio(page, "Split").click();
      await expect(editor(page)).toBeVisible();
      await layoutSettled(page);
    },
  },
  {
    id: "code",
    name: "the builder in Code mode",
    open: async (page) => {
      await openBuilder(page);
      await radio(page, "Code").click();
      await expect(editor(page)).toBeVisible();
    },
  },
  {
    id: "connect",
    name: "the Connect… dialog",
    open: async (page) => {
      await openBuilder(page);
      await selectNode(page, NODE.params);
      await node(page, NODE.params).focus();
      await page.keyboard.press("Shift+F10");
      await page.getByRole("menuitem", { name: "Connect…" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
    },
  },
  {
    id: "popup-configure",
    name: "the edit popup, Configure tab",
    open: async (page) => {
      await openStoredFixture(page, "a11y-popup", CONFIGURE_START);
      await openPopupByDoubleClick(page, GREET_NODE);
      await expect(popup(page)).toBeVisible();
    },
  },
  {
    id: "popup-code",
    name: "the edit popup, Code tab",
    open: async (page) => {
      await openStoredFixture(page, "a11y-popup-code", CONFIGURE_START);
      await openPopupByDoubleClick(page, GREET_NODE);
      await openCodeTab(page);
    },
  },
  {
    id: "config",
    name: "the config form",
    open: async (page) => {
      await page.goto("./");
      await openConfigPage(page, F601_FORMS_AFTER);
      await waitForForm(page, "data-config-state");
    },
  },
  {
    id: "schema",
    name: "the schema builder",
    open: async (page) => {
      await openStoredFixture(page, "a11y-schema", join(CASES, "f602-start"));
      await showFiles(page);
      await treeRow(page, "nextflow_schema.json").click();
      await waitForForm(page, "data-schema-state");
    },
  },
  {
    id: "meta",
    name: "the meta.yml form",
    open: async (page) => {
      await page.goto("./");
      await openProject(page, readProject(join(CASES, "f604-start")));
      await canvasReady(page);
      await expect
        .poll(() => openPathInUi(page, "modules/local/legacy_count/meta.yml"))
        .toBe("file");
      await waitForForm(page, "data-spec-state");
    },
  },
  {
    id: "files",
    name: "the Files panel",
    open: async (page) => {
      await openBuilder(page);
      await showFiles(page);
    },
  },
  {
    id: "problems",
    name: "the problems panel",
    open: async (page) => {
      await page.goto("./");
      await openProblemsFixture(page);
      await canvasReady(page);
      await expect(problemsReady(page)).toBeVisible();
      await statusCount(page, "problems").click();
      await expect(page.locator("main #problems-panel")).toBeVisible();
    },
  },
  {
    id: "settings",
    name: "the Settings page",
    open: async (page) => {
      await page.goto("./");
      await createProjectInUi(page, "a11y-settings");
      await openSettings(page);
      await expect(
        page.getByRole("button", { name: "Delete project…" }),
      ).toBeVisible();
    },
  },
  {
    id: "samplesheets",
    name: "the Samplesheets page",
    open: async (page) => {
      await page.goto("./");
      await openProject(page, readProject(join(CASES, "f721-samplesheets")));
      await canvasReady(page);
      await layoutSettled(page);
      await openPage(page, "Samplesheet");
      await expect(page.locator(".schema-columns")).toBeVisible();
      await expect(page.locator(".sheet-head")).toBeVisible();
    },
  },
  {
    id: "metro-page",
    name: "the Metro map page",
    open: async (page) => {
      await page.goto("./");
      await createProjectInUi(page, "a11y-metro-page");
      await openPage(page, /^Metro map/);
      await expect(
        page.getByRole("button", { name: "Build from workflow" }),
      ).toBeVisible();
    },
  },
  {
    id: "read-only",
    name: "the read-only view",
    open: async (page) => {
      await openStoredCanvas(page, "a11y-read-only");
      await resize(page, NARROW);
      await expect(page.locator(".read-only-note p")).toBeVisible();
      await canvasReady(page);
    },
  },
  {
    id: "github-not-linked",
    name: "the GitHub page of an unlinked project",
    open: async (page) => {
      await page.goto("./");
      await createProjectInUi(page, "a11y-github");
      await openPage(page, /^GitHub/);
      await expect(
        page.getByRole("heading", {
          name: "Put this project on GitHub",
        }),
      ).toBeVisible();
    },
  },
];
