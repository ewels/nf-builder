import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { layoutSettled, node, selectNode } from "./canvas.ts";
import { calleeNodeId, detailsPane, detailsSection } from "./details.ts";
import { readProject } from "./engine.ts";
import {
  currentFiles,
  historyStatus,
  openStoredFixture,
  storedFiles,
} from "./history.ts";
import {
  CONFIGURE_START,
  GREET_NODE,
  openPopupByDoubleClick,
  popup,
} from "./popup.ts";

const caseDir = (id: string) => join(REPO_ROOT, "tools/oracle/cases", id);
const DESCRIBED = caseDir("f311-doc-described");
const RENAMED = caseDir("f311-doc-renamed");
const LISTS = caseDir("f311-doc-lists");

const files = (dir: string): Record<string, string> =>
  Object.fromEntries(readProject(dir).map((f) => [f.path, f.text]));
/** The files of `all` that the fixture `dir` also has (a new project holds a template's files besides). */
const ofFixture = (all: Record<string, string>, dir: string) =>
  Object.fromEntries(
    Object.entries(all).filter(([path]) => path in files(dir)),
  );

test("F-311 step 1 LA-50 UX-46: describe GREET and its input in Configure and its output in Docs, Apply: the module equals f311-doc-described", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openStoredFixture(page, "doc-described", CONFIGURE_START);
  await openPopupByDoubleClick(page, GREET_NODE);
  const dialog = popup(page);
  await dialog
    .locator('[data-field="description"]')
    .fill("Writes a greeting to a file.");
  await dialog
    .locator('[data-field="inputs.0.description"]')
    .fill("Who to greet");
  // outputs are one line in Configure (ADR 0119): their description is edited in the Docs tab
  await expect(
    dialog.locator('[data-field="outputs.0.description"]'),
  ).toHaveCount(0);
  await dialog.getByRole("tab", { name: "Docs" }).click();
  await dialog
    .locator('[data-field="outputs.0.description"]')
    .fill("The greeting file");
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(dialog).toHaveCount(0);
  await layoutSettled(page);
  expect(ofFixture(await storedFiles(page), DESCRIBED)).toEqual(
    files(DESCRIBED),
  );
});

test("F-311 step 2 LA-52: renaming the input renames its @param, and one undo restores the described module", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openStoredFixture(page, "doc-renamed", DESCRIBED);
  const startFiles = ofFixture(await storedFiles(page), DESCRIBED);
  expect(startFiles).toEqual(files(DESCRIBED));
  const before = await historyStatus(page);
  await openPopupByDoubleClick(page, GREET_NODE);
  const dialog = popup(page);
  await expect(
    dialog.locator('[data-field="inputs.0.description"]'),
  ).toHaveValue("Who to greet");
  await dialog.locator('[data-field="inputs.0.name"]').fill("who");
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(dialog).toHaveCount(0);
  await layoutSettled(page);
  expect(ofFixture(await storedFiles(page), RENAMED)).toEqual(files(RENAMED));
  expect((await historyStatus(page)).undoCount).toBe(before.undoCount + 1);
  await page.keyboard.press("ControlOrMeta+z");
  await expect
    .poll(async () => ofFixture(await currentFiles(page), DESCRIBED))
    .toEqual(startFiles);
});

test("F-311 step 3 LA-51 UX-46: a legacy process documented with Inputs:/Outputs: lists shows its descriptions in the details, and nothing is rewritten", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openStoredFixture(page, "doc-lists", LISTS);
  const id = await calleeNodeId(page, "LEGACY_COUNT");
  await expect(node(page, id)).toBeVisible();
  await selectNode(page, id);
  await expect(detailsPane(page).locator(".details-description")).toHaveText(
    "Counts numbers.",
  );
  await expect(
    detailsSection(page, "Inputs").locator(".details-port-description"),
  ).toHaveText([
    "the numbers to count",
    "meta: the sample id; label: the sample label",
  ]);
  // the backtick spans are code elements (ADR 0106)
  await expect(
    detailsSection(page, "Inputs")
      .locator(".details-port-description")
      .nth(1)
      .locator("code"),
  ).toHaveText(["meta", "label"]);
  await expect(
    detailsSection(page, "Outputs").locator(".details-port-description"),
  ).toHaveText(["the count file"]);
  expect(ofFixture(await storedFiles(page), LISTS)).toEqual(files(LISTS));
});
