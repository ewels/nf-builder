// The remaining palette items (F-314, UX-12, UX-15, AR-21, AR-23, LA-40): channel factories, records, enums, functions,
// includes, params, output, Exec process, Agent and Include pipeline. The oracle cases are the byte-for-byte expectations:
// f314-palette-start is the project, f314-palette-adds what the adds produce (without the agent, whose run needs a
// plugin) and f314-blank-output what the first output in a blank project writes.
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { canvasReady, layoutSettled, node } from "./canvas.ts";
import { chooseOption } from "./controls.ts";
import { readProject } from "./engine.ts";
import { historyStatus, openStoredFixture, pressUndo } from "./history.ts";
import {
  addStatus,
  dragToCanvas,
  expectBoxContains,
  nodeBox,
  paletteItem,
  projectFiles,
} from "./palette-add.ts";
import { appStarted, createProjectInUi, readFile } from "./projects.ts";
import { openPage } from "./rail.ts";
import { canvasNodeIds } from "./templates.ts";

const CASES = join(REPO_ROOT, "tools/oracle/cases");
const tree = (name: string): Record<string, string> =>
  Object.fromEntries(
    readProject(join(CASES, name))
      .filter((f) => !f.path.startsWith(".nf-builder/"))
      .map((f) => [f.path, f.text]),
  );

const PARAMS = "main.nf#/:params";
const OUTPUT = "main.nf#/:output";

const panel = (page: Page) =>
  page.getByRole("tabpanel", { name: "Components" });

async function openCategory(page: Page, label: string): Promise<void> {
  const button = panel(page).getByRole("button", { name: label, exact: true });
  if ((await button.getAttribute("aria-expanded")) !== "true")
    await button.click();
}

/** The palette item `label` (an Agent's accessible name also holds its preview badge). */
const item = (page: Page, label: string) =>
  label === "Agent"
    ? panel(page).getByRole("button", { name: /^Agent/ })
    : paletteItem(page, label);

const undoCount = (page: Page) =>
  expect.poll(async () => (await historyStatus(page)).undoCount);

/** Focuses an item and presses Enter. */
async function add(page: Page, label: string): Promise<void> {
  await item(page, label).focus();
  await page.keyboard.press("Enter");
}

/** Include and Include pipeline ask first: choose `option` in the dialog and confirm. */
async function addFromDialog(
  page: Page,
  label: "Include" | "Include pipeline",
  option: string,
): Promise<void> {
  await add(page, label);
  const dialog = page.getByRole("dialog", { name: label, exact: true });
  await expect(dialog).toBeVisible();
  await chooseOption(dialog.getByRole("listbox"), { label: option });
  await dialog.getByRole("button", { name: label, exact: true }).click();
  await expect(dialog).toBeHidden();
  // confirming returns focus to the palette item, as Cancel does (UX-15, QA-11)
  await expect(item(page, label)).toBeFocused();
}

/** The sample project (oracle case f314-palette-start), its canvas drawn and settled, with every category open. */
async function start(page: Page, name: string): Promise<void> {
  await openStoredFixture(page, name, join(CASES, "f314-palette-start"));
  for (const label of [
    "Params & outputs",
    "Channel factories",
    "Types, functions & includes",
  ])
    await openCategory(page, label);
}

async function outline(page: Page, path: string): Promise<string[]> {
  return page.evaluate(async (p) => {
    const engine = (
      window as unknown as {
        nfBuilderEngine: {
          outline(
            path: string,
          ): Promise<{ items?: { kind: string; name: string }[] }>;
        };
      }
    ).nfBuilderEngine;
    return ((await engine.outline(p)).items ?? []).map(
      (i) => `${i.kind} ${i.name}`,
    );
  }, path);
}

test("F-314 step 1 UX-15 AR-23: drag channel.of onto the canvas: a factory node at the drop point; one undo removes it", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await start(page, "factory-drag");
  const before = await canvasNodeIds(page);
  const files = await projectFiles(page);
  const dropped = await dragToCanvas(page, "of", { x: 500, y: 300 });
  await expect
    .poll(async () => (await canvasNodeIds(page)).length)
    .toBe(before.length + 1);
  const added = (await canvasNodeIds(page)).filter(
    (id) => !before.includes(id),
  );
  expect(added).toHaveLength(1);
  await layoutSettled(page);
  expectBoxContains(await nodeBox(page, added[0] as string), dropped);
  await expect(node(page, added[0] as string)).toHaveClass(/selected/);
  expect(await readFile(page, "main.nf")).toContain("    channel.of()\n");
  await undoCount(page).toBe(1);
  await expect(addStatus(page)).toHaveText(
    "Added channel.of to the entry workflow.",
  );
  await pressUndo(page);
  await undoCount(page).toBe(0);
  // The undo count changes before the canvas shows the new projection.
  await expect.poll(() => canvasNodeIds(page)).toEqual(before);
  expect(await projectFiles(page)).toEqual(files);
});

test("F-314 step 2 AR-21: Enter on Record, Enum and Function: each is in the file outline, three undo steps", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await start(page, "declarations");
  for (const [label, entry] of [
    ["Record", "record NewRecord"],
    ["Enum", "enum NewEnum"],
    ["Function", "function new_function"],
  ] as const) {
    const count = (await historyStatus(page)).undoCount;
    await add(page, label);
    await undoCount(page).toBe(count + 1);
    expect(await outline(page, "main.nf")).toContain(entry);
  }
  await undoCount(page).toBe(3);
  const main = (await readFile(page, "main.nf")) ?? "";
  expect(main).toContain("record NewRecord {\n    id: String\n}");
  expect(main).toContain("enum NewEnum {\n    VALUE,\n}");
  expect(main).toContain("def new_function() {\n}");
});

test("F-314 step 3: add an include, a param and an output to f314-palette-start: the params and output nodes show the new ports; one undo step each", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await start(page, "include-params-output");
  const files = await projectFiles(page);
  await addFromDialog(
    page,
    "Include",
    "shout (function) from lib/greetings.nf",
  );
  await undoCount(page).toBe(1);
  expect(await readFile(page, "main.nf")).toContain(
    "include { shout } from './lib/greetings.nf'",
  );
  await add(page, "Params");
  await undoCount(page).toBe(2);
  await expect(node(page, PARAMS)).toContainText("new_param");
  await add(page, "Output");
  await undoCount(page).toBe(3);
  await expect(node(page, OUTPUT)).toContainText("new_output");
  await pressUndo(page);
  await expect(node(page, OUTPUT)).not.toContainText("new_output");
  await expect(node(page, PARAMS)).toContainText("new_param");
  await pressUndo(page);
  await expect(node(page, PARAMS)).not.toContainText("new_param");
  await pressUndo(page);
  await undoCount(page).toBe(0);
  expect(await projectFiles(page)).toEqual(files);
});

test("F-314 step 4 LA-40: in a new blank project add an output: the output node shows and the files equal f314-blank-output", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.goto("./");
  await createProjectInUi(page, "blank-output");
  await canvasReady(page);
  await layoutSettled(page);
  await openCategory(page, "Params & outputs");
  await add(page, "Output");
  await expect(node(page, OUTPUT)).toBeVisible();
  await expect(node(page, OUTPUT)).toContainText("new_output");
  await undoCount(page).toBe(1);
  expect(await projectFiles(page)).toEqual(tree("f314-blank-output"));
});

test("F-314 step 5: Exec process, Agent and Include pipeline each add a definition or include and a call node", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await start(page, "calls");
  await add(page, "Exec process");
  await expect(node(page, "main.nf#/NEW_EXEC_PROCESS@1")).toBeVisible();
  expect(
    await readFile(page, "modules/local/new_exec_process/main.nf"),
  ).toContain("exec:");
  await add(page, "Agent");
  await expect(node(page, "main.nf#/NEW_AGENT@1")).toBeVisible();
  expect(await readFile(page, "modules/local/new_agent/main.nf")).toContain(
    "agent NEW_AGENT {",
  );
  await addFromDialog(page, "Include pipeline", "pipelines/greet/main.nf");
  await expect(node(page, "main.nf#/GREET@1")).toBeVisible();
  expect(await readFile(page, "main.nf")).toContain(
    "include { workflow as GREET } from './pipelines/greet/main.nf'",
  );
  await undoCount(page).toBe(3);
  await pressUndo(page);
  await expect(node(page, "main.nf#/GREET@1")).toHaveCount(0);
  await undoCount(page).toBe(2);
});

test("F-314 step 6 UX-12: the files after the factory, record, enum, function, include, param, output, exec process and pipeline adds equal f314-palette-adds", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await start(page, "adds-oracle");
  let steps = 0;
  const done = async () => {
    steps += 1;
    await undoCount(page).toBe(steps);
  };
  for (const label of ["of", "Record", "Enum", "Function"]) {
    await add(page, label);
    await done();
  }
  await addFromDialog(
    page,
    "Include",
    "shout (function) from lib/greetings.nf",
  );
  await done();
  for (const label of ["Params", "Output", "Exec process"]) {
    await add(page, label);
    await done();
  }
  await addFromDialog(page, "Include pipeline", "pipelines/greet/main.nf");
  await done();
  expect(await projectFiles(page)).toEqual(tree("f314-palette-adds"));
});

test("F-314 QA-11: Escape closes the Include picker with nothing changed and focus back on the palette item", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await start(page, "picker-escape");
  const files = await projectFiles(page);
  await add(page, "Include");
  const dialog = page.getByRole("dialog", { name: "Include", exact: true });
  await expect(dialog.getByRole("listbox")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(item(page, "Include")).toBeFocused();
  await undoCount(page).toBe(0);
  expect(await projectFiles(page)).toEqual(files);
});

test("F-314 UX-12: Plugins & config items add an empty scope to nextflow.config and open it; one that is there opens it with no edit", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await start(page, "config-scope");
  await openCategory(page, "Plugins & config");
  const before = await readFile(page, "nextflow.config");
  await add(page, "docker");
  await expect(addStatus(page)).toHaveText(
    "Added a docker scope to nextflow.config.",
  );
  expect(await readFile(page, "nextflow.config")).toBe(
    `${before}\ndocker {\n}\n`,
  );
  await undoCount(page).toBe(1);
  // the Configuration page shows the file now (ADR 0132); back on Workflow the next item is added
  await expect(page.locator(".page-path")).toHaveText("nextflow.config");
  await openPage(page, "Workflow");
  await openCategory(page, "Plugins & config");
  await add(page, "manifest");
  await expect(addStatus(page)).toHaveText(
    "nextflow.config already has a manifest scope.",
  );
  await undoCount(page).toBe(1);
});
