import { expect, type Locator, type Page, test } from "@playwright/test";
import { canvasReady, layoutSettled, node } from "./canvas.ts";
import { dragConnection } from "./connect.ts";
import { watchForCspViolations } from "./csp.ts";
import { exportZip, stripFolder } from "./export.ts";
import { historyStatus } from "./history.ts";
import {
  addStatus,
  caseFiles,
  expectBoxContains,
  nodeBox,
  paneCentre,
  projectFiles,
} from "./palette-add.ts";
import { engineDiagnostics } from "./problems.ts";
import { switcher } from "./projects.ts";
import { moduleButton } from "./registry-snapshots.ts";
import {
  createFromTemplate,
  openNewProjectDialog,
  setMetroMap,
} from "./templates.ts";
import { PREVIEW_URL } from "./urls.ts";

const MODULE = "nf-core/fastqc";
const FOLDER = "modules/nf-core/fastqc";
const FASTQC = "main.nf#/FASTQC@1";
const FASTQC_2 = "main.nf#/FASTQC_2@1";
const GREETING = "main.nf#/greeting_file";

const decode = (bytes: Uint8Array | undefined): string =>
  new TextDecoder().decode(bytes);

const search = (scope: Page): Locator =>
  scope
    .getByRole("tabpanel", { name: "Components" })
    .getByRole("searchbox", { name: "Search components" });

/** A Hello world project with its canvas drawn and the fastqc module listed in the palette. */
async function helloWithSearch(page: Page, name: string): Promise<void> {
  await page.goto("./");
  await expect(switcher(page)).toBeEnabled();
  await createFromTemplate(page, "Hello world", name);
  await canvasReady(page);
  await layoutSettled(page);
  await search(page).fill("fastqc");
  await expect(moduleButton(page, MODULE)).toBeVisible();
}

const dropModule = (page: Page): Promise<void> =>
  moduleButton(page, MODULE).dragTo(page.locator(".workflow-canvas"), {
    targetPosition: { x: 500, y: 260 },
  });

/** The handle id of the first input of a node, as the canvas draws it. */
async function firstInput(page: Page, id: string): Promise<string> {
  const handle = node(page, id)
    .locator('.react-flow__handle[data-handleid^="in:"]')
    .first();
  await expect(handle).toBeAttached();
  return (await handle.getAttribute("data-handleid")) ?? "";
}

async function connectGreeting(page: Page, to: string): Promise<void> {
  await dragConnection(
    page,
    { node: GREETING, handle: "out:out" },
    { node: to, handle: await firstInput(page, to) },
  );
}

/** The diagnostics outside the vendored module, whose own suggestions and warnings are its authors' (LA-14). */
const callerDiagnostics = async (page: Page) =>
  (await engineDiagnostics(page)).filter(
    (d) => !d.path.startsWith("modules/nf-core/"),
  );

const undoCount = async (page: Page): Promise<number> =>
  (await historyStatus(page)).undoCount;

const withoutLayout = (files: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(files).filter(([path]) => !path.startsWith(".nf-builder/")),
  );

test("F-504 step 1 IO-32 LA-14 LA-23: drop nf-core/fastqc into Hello world, connect it, export: the zip equals oracle case f504-insert-fastqc", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await helloWithSearch(page, "Insert one");
  await dropModule(page);
  await expect(addStatus(page)).toHaveText(
    "Inserted nf-core/fastqc as FASTQC in the entry workflow.",
  );
  const fastqc = node(page, FASTQC);
  await expect(fastqc).toBeVisible();
  await expect(fastqc).toContainText("nf-core"); // the strip shows the namespace only (ADR 0103)
  // the ports come from the inserted main.nf (LA-23)
  for (const port of ["html", "zip", "versions_fastqc"])
    await expect(fastqc).toContainText(port);
  await connectGreeting(page, FASTQC);
  // LA-14: a legacy module in a typed workflow raises nothing once it is connected
  expect(await callerDiagnostics(page)).toEqual([]);
  expect(await projectFiles(page)).toEqual(caseFiles("f504-insert-fastqc"));
  const out = await exportZip(page, { layout: false });
  const files = stripFolder(out.files, "Insert one");
  expect(
    Object.fromEntries(
      Object.entries(files).map(([path, bytes]) => [path, decode(bytes)]),
    ),
  ).toEqual(caseFiles("f504-insert-fastqc"));
  // CI's oracle job lints this case (IO-21, M5 exit)
});

test("F-504 step 2 IO-32: dropping it again reuses the bundle; one Undo removes only the second insert", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await helloWithSearch(page, "Insert two");
  await dropModule(page);
  await expect(node(page, FASTQC)).toBeVisible();
  await connectGreeting(page, FASTQC);
  const first = await projectFiles(page);
  const folderFiles = (files: Record<string, string>) =>
    Object.fromEntries(
      Object.entries(files).filter(([path]) => path.startsWith(`${FOLDER}/`)),
    );
  const steps = await undoCount(page);
  await dropModule(page);
  await expect(node(page, FASTQC_2)).toBeVisible();
  await expect(addStatus(page)).toContainText(
    "Inserted nf-core/fastqc as FASTQC_2 in the entry workflow.",
  );
  await expect(addStatus(page)).toContainText("reused");
  const second = await projectFiles(page);
  expect(folderFiles(second)).toEqual(folderFiles(first));
  expect(Object.keys(second).some((p) => p.includes("fastqc_2"))).toBe(false);
  expect(second["main.nf"]).toContain(
    "include { FASTQC as FASTQC_2 } from 'nf-core/fastqc'",
  );
  expect(await undoCount(page)).toBe(steps + 1);
  await connectGreeting(page, FASTQC_2);
  expect(await callerDiagnostics(page)).toEqual([]);
  expect(await projectFiles(page)).toEqual(caseFiles("f504-insert-twice"));
  // undo the connect, then the second insert: the first state is back, folder included
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(() => projectFiles(page)).toEqual(first);
  // two more: the first connect, then the first insert, which removes the folder
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect
    .poll(async () =>
      Object.keys(await projectFiles(page)).some((p) =>
        p.startsWith("modules/nf-core/"),
      ),
    )
    .toBe(false);
  expect(withoutLayout(await projectFiles(page))["main.nf"]).not.toContain(
    "include { FASTQC }",
  );
});

test("F-504 QA-11: Enter on a focused module row inserts at the viewport centre", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await helloWithSearch(page, "Insert keys");
  const row = moduleButton(page, MODULE);
  await row.focus();
  await expect(row).toBeFocused();
  // the description is the module's, then what meta.yml says about its ports
  await expect(row).toHaveAccessibleDescription(
    /^.+ Inputs: \(meta, reads\)\. Outputs: html \(meta, \*\.html\)/,
  );
  await page.keyboard.press("Enter");
  await expect(addStatus(page)).toHaveText(
    "Inserted nf-core/fastqc as FASTQC in the entry workflow.",
  );
  await expect(row).toBeFocused();
  await expectBoxContains(await nodeBox(page, FASTQC), await paneCentre(page));
});

test("F-504 F-703 UX-04: hiding the palette below 1024 px leaves the project unchanged (the refusal itself is the store unit test)", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await helloWithSearch(page, "Insert read-only");
  const before = await projectFiles(page);
  await page.setViewportSize({ width: 1000, height: 768 });
  await expect(
    page.getByRole("complementary", { name: "Components and files" }),
  ).toHaveCount(0);
  expect(await projectFiles(page)).toEqual(before);
});

test("F-504 QA-30: insert logs no CSP violation at top level and in a cross-origin iframe", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const watch = await watchForCspViolations(page);
  await helloWithSearch(page, "Insert csp");
  await moduleButton(page, MODULE).focus();
  await page.keyboard.press("Enter");
  await expect(node(page, FASTQC)).toBeVisible();
  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);

  const framed = await page.context().newPage();
  const framedWatch = await watchForCspViolations(framed);
  await framed.setContent(
    `<iframe id="app" src="${PREVIEW_URL}" width="1400" height="900"></iframe>`,
  );
  const frame = framed.frameLocator("#app");
  await expect(switcher(frame)).toBeEnabled();
  const dialog = await openNewProjectDialog(frame);
  await dialog.getByLabel("Name").fill("Framed");
  await dialog.getByRole("radio", { name: "From a template" }).check();
  await dialog.getByRole("radio", { name: "Hello world", exact: true }).check();
  await setMetroMap(dialog, false);
  await dialog.getByRole("button", { name: "Create" }).click();
  await dialog.waitFor({ state: "hidden" });
  await frame
    .getByRole("tabpanel", { name: "Components" })
    .getByRole("searchbox", { name: "Search components" })
    .fill("fastqc");
  await moduleButton(frame, MODULE).focus();
  await framed.keyboard.press("Enter");
  await expect(
    frame.locator(`.react-flow__node[data-id="${FASTQC}"]`),
  ).toBeVisible();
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
