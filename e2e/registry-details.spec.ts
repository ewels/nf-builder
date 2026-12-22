import { expect, type Page, test } from "@playwright/test";
import {
  canvasReady,
  clickEmptyCanvas,
  layoutSettled,
  node,
  selectNode,
} from "./canvas.ts";
import { clickCode } from "./code-view.ts";
import { dragConnection } from "./connect.ts";
import { watchForCspViolations } from "./csp.ts";
import { detailsPane, detailsReady } from "./details.ts";
import { expandPath, showFiles, treeRow } from "./files.ts";
import { historyStatus } from "./history.ts";
import { addStatus, caseFiles, projectFiles } from "./palette-add.ts";
import { popup } from "./popup.ts";
import { appStarted, readFile } from "./projects.ts";
import {
  applyOutcome,
  NARROW,
  READ_ONLY_ALLOWED,
  resize,
  visibleControls,
} from "./read-only.ts";
import { moduleButton } from "./registry-snapshots.ts";
import { createFromTemplate } from "./templates.ts";

const MODULE = "nf-core/fastqc";
const FOLDER = "modules/nf-core/fastqc";
const VERSION = "0.0.0-6d1763b";
const FASTQC = "main.nf#/FASTQC@1";
const GREETING = "main.nf#/greeting_file";
const UPSTREAM = `https://registry.nextflow.io/modules/${MODULE}@${VERSION}`;

/** Hello world with nf-core/fastqc inserted and connected: the f504-insert-fastqc project. */
async function helloWithFastqc(page: Page, name: string): Promise<void> {
  await page.goto("./");
  await appStarted(page);
  await createFromTemplate(page, "Hello world", name);
  await canvasReady(page);
  await layoutSettled(page);
  await page
    .getByRole("tabpanel", { name: "Components" })
    .getByRole("searchbox", { name: "Search components" })
    .fill("fastqc");
  await expect(moduleButton(page, MODULE)).toBeVisible();
  await moduleButton(page, MODULE).dragTo(page.locator(".workflow-canvas"), {
    targetPosition: { x: 500, y: 260 },
  });
  await expect(addStatus(page)).toHaveText(
    "Inserted nf-core/fastqc as FASTQC in the entry workflow.",
  );
  await expect(node(page, FASTQC)).toBeVisible();
  const handle = node(page, FASTQC)
    .locator('.react-flow__handle[data-handleid^="in:"]')
    .first();
  await expect(handle).toBeAttached();
  await dragConnection(
    page,
    { node: GREETING, handle: "out:out" },
    {
      node: FASTQC,
      handle: (await handle.getAttribute("data-handleid")) ?? "",
    },
  );
  expect(await projectFiles(page)).toEqual(caseFiles("f504-insert-fastqc"));
}

const editButton = (page: Page) =>
  detailsPane(page).page().getByRole("button", { name: "Edit", exact: true });

test("F-506 step 1 UX-32: select an inserted module: details show version and upstream link", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await helloWithFastqc(page, "Registry details");
  await selectNode(page, FASTQC);
  await detailsReady(page);
  const pane = detailsPane(page);
  await expect(pane.locator(".details-registry-version")).toHaveText(
    `Version ${VERSION}`,
  );
  await expect(pane).not.toContainText("Update available");
  await expect(pane).not.toContainText("Modified locally");
  const link = pane.getByRole("link", { name: "View on the registry" });
  await expect(link).toHaveAttribute("href", UPSTREAM);
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", /noopener/);
  // the summary's registry row says the same
  await clickEmptyCanvas(page);
  await expect(pane.locator("[data-registry-status]")).toHaveText(
    `Version ${VERSION}`,
  );
  // an edit made outside the app (a raw write) shows as modified
  const main = await readFile(page, `${FOLDER}/main.nf`);
  await page.evaluate(
    async ({ path, text }) => {
      await (
        window as unknown as {
          nfBuilderEngine: {
            writeFiles(f: { path: string; text: string }[]): Promise<unknown>;
          };
        }
      ).nfBuilderEngine.writeFiles([{ path, text }]);
    },
    { path: `${FOLDER}/main.nf`, text: `${main}// edited\n` },
  );
  await expect(pane.locator("[data-registry-status]")).toContainText(
    "Modified locally",
  );
  await selectNode(page, FASTQC);
  await expect(
    pane.locator(".details-note", { hasText: "Modified locally" }),
  ).toBeVisible();
});

test("F-506 FI-22: registry files open read-only, and Edit and Code are disabled on a registry call", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await helloWithFastqc(page, "Registry read-only");
  await showFiles(page);
  await expandPath(page, `${FOLDER}/main.nf`);
  await treeRow(page, `${FOLDER}/main.nf`).click();
  await expect(page.locator(".code-pane-readonly")).toHaveText(
    "Read-only: registry module nf-core/fastqc. Make a local copy to edit it.",
  );
  const before = await readFile(page, `${FOLDER}/main.nf`);
  const lines = page.locator(".monaco-editor .view-lines");
  await clickCode(page);
  await page.keyboard.type("x");
  await page.keyboard.press("ControlOrMeta+s");
  await page.waitForTimeout(500);
  expect(await readFile(page, `${FOLDER}/main.nf`)).toBe(before);
  // the engine refuses a command that writes there too, saying why
  const outcome = await applyOutcome(page, {
    kind: "replaceFileText",
    path: `${FOLDER}/main.nf`,
    text: "// nope\n",
  });
  expect(outcome.ok).toBe(false);
  expect(outcome.message).toContain("registry module nf-core/fastqc");
  // back on the canvas, the call's Edit and Code say why they can't open
  await page.getByRole("tab", { name: "main.nf", exact: true }).first().click();
  await canvasReady(page);
  await selectNode(page, FASTQC);
  await detailsReady(page);
  const reason =
    "nf-core/fastqc is a registry module, so it is read-only. Make a local copy to edit it.";
  for (const name of ["Edit", "Code"]) {
    const button = page.getByRole("button", { name, exact: true });
    await expect(button).toBeDisabled();
    // described by a hidden span before the tooltip shows (which adds its own description)
    await expect(button).toHaveAccessibleDescription(reason);
    await button.hover();
    await expect(page.getByRole("tooltip")).toHaveText(reason);
  }
});

test("F-506 step 2 FI-22: Make local copy: module moves to modules/local/, include updated, editing allowed", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await helloWithFastqc(page, "Registry copy");
  const start = await projectFiles(page);
  const steps = (await historyStatus(page)).undoCount;
  await selectNode(page, FASTQC);
  await detailsReady(page);
  await detailsPane(page)
    .getByRole("button", { name: "Make local copy" })
    .click();
  await expect
    .poll(() => projectFiles(page))
    .toEqual(caseFiles("f506-local-copy"));
  expect(
    Object.keys(await projectFiles(page)).some((p) =>
      p.startsWith(`${FOLDER}/`),
    ),
  ).toBe(false);
  expect((await historyStatus(page)).undoCount).toBe(steps + 1);
  // the call is still selected, no longer a registry module, and Edit opens the popup
  await expect(
    detailsPane(page).getByText("Registry module", { exact: true }),
  ).toHaveCount(0);
  await expect(editButton(page)).toBeEnabled();
  await editButton(page).click();
  await expect(popup(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(popup(page)).toHaveCount(0);
  // an edit of the copy is accepted, and is one more step
  const edit = await applyOutcome(page, {
    kind: "replaceFileText",
    path: "modules/local/fastqc/main.nf",
    text: `${(await projectFiles(page))["modules/local/fastqc/main.nf"]}// mine\n`,
  });
  expect(edit.ok).toBe(true);
  // one Undo for the edit, one more for the copy: the inserted module is back byte for byte
  await page
    .locator(".history-controls")
    .getByRole("button", { name: "Undo", exact: true })
    .click();
  await expect
    .poll(async () =>
      (await projectFiles(page))["modules/local/fastqc/main.nf"]?.endsWith(
        "// mine\n",
      ),
    )
    .toBe(false);
  await page
    .locator(".history-controls")
    .getByRole("button", { name: "Undo", exact: true })
    .click();
  await expect.poll(() => projectFiles(page)).toEqual(start);
});

test("F-506 F-703 UX-04: read-only, the details show version and link, Make local copy is absent", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await helloWithFastqc(page, "Registry narrow");
  await selectNode(page, FASTQC);
  await detailsReady(page);
  await expect(
    detailsPane(page).getByRole("button", { name: "Make local copy" }),
  ).toBeVisible();
  // the toasts have their own Dismiss buttons; they aren't what this test is about
  for (const dismiss of await page
    .getByRole("button", { name: "Dismiss" })
    .all())
    await dismiss.click();
  await resize(page, NARROW);
  const pane = detailsPane(page);
  await expect(pane.locator(".details-registry-version")).toHaveText(
    `Version ${VERSION}`,
  );
  await expect(
    pane.getByRole("link", { name: "View on the registry" }),
  ).toHaveAttribute("href", UPSTREAM);
  await expect(
    pane.getByRole("button", { name: "Make local copy" }),
  ).toHaveCount(0);
  const unexpected = (await visibleControls(page)).filter(
    (c) => !READ_ONLY_ALLOWED.some((allowed) => allowed.test(c)),
  );
  expect(unexpected).toEqual([]);
});

test("F-506 QA-30: details and Make local copy log no CSP violation", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const watch = await watchForCspViolations(page);
  await helloWithFastqc(page, "Registry csp");
  await selectNode(page, FASTQC);
  await detailsReady(page);
  await expect(
    detailsPane(page).locator(".details-registry-version"),
  ).toHaveText(`Version ${VERSION}`);
  await detailsPane(page)
    .getByRole("button", { name: "Make local copy" })
    .click();
  await expect(
    detailsPane(page).getByText("Registry module", { exact: true }),
  ).toHaveCount(0);
  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
});
