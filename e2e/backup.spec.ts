import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import {
  clearStorage,
  exportAll,
  openFromPanel,
  restoreBackup,
} from "./backup.ts";
import { canvasReady, node } from "./canvas.ts";
import { F208_BEFORE } from "./code-view.ts";
import { watchForCspViolations } from "./csp.ts";
import { readProject } from "./engine.ts";
import { importZip } from "./export.ts";
import { dragNode, nodePosition, SIDECAR, waitSaved } from "./layout.ts";
import {
  appStarted,
  expectNoProject,
  readStoredDatabase,
  switcher,
} from "./projects.ts";
import { PHONE } from "./read-only.ts";
import { canvasNodeIds, createFromTemplate } from "./templates.ts";
import { PREVIEW_URL } from "./urls.ts";
import { writeZip } from "./zips.ts";

interface StoredProject {
  id: string;
  name: string;
  openedAt: number;
  source?: unknown;
  [key: string]: unknown;
}
interface StoredFile {
  projectId: string;
  path: string;
  text: string;
}

/** Every stored project with its files by path, in name order, from the raw database. */
async function stored(page: Page) {
  const db = await readStoredDatabase(page);
  const projects = (db.stores.projects?.records ?? []) as StoredProject[];
  const files = (db.stores.files?.records ?? []) as StoredFile[];
  return projects
    .map((meta) => ({
      meta,
      files: Object.fromEntries(
        files
          .filter((f) => f.projectId === meta.id)
          .map((f) => [f.path, f.text]),
      ),
    }))
    .sort((a, b) => (a.meta.name < b.meta.name ? -1 : 1));
}

/** The canvas of the open project: node ids and every node's position. */
async function canvasState(page: Page) {
  const ids = await canvasNodeIds(page);
  const positions: Record<string, { x: number; y: number }> = {};
  for (const id of ids) positions[id] = await nodePosition(page, id);
  return { ids, positions };
}

/** Creates a template project, drags one of its nodes and waits until the new position is saved. */
async function templateWithDrag(page: Page, template: string, name: string) {
  await createFromTemplate(page, template, name);
  await canvasReady(page);
  const target = "main.nf#/:params";
  const placed = await nodePosition(page, target);
  await dragNode(page, target, 50, 60);
  await expect
    .poll(async () => (await nodePosition(page, target)).x)
    .not.toBe(placed.x);
  await waitSaved(page);
}

const withoutId = ({
  meta,
  files,
}: Awaited<ReturnType<typeof stored>>[number]) => ({
  meta: { ...meta, id: "" },
  files,
});

test("F-406 step 1 IO-04 IO-02 ADR-0008: export all, clear storage, import the backup: every project restored with layout", async ({
  page,
}, testInfo) => {
  await page.goto("./");
  await appStarted(page);
  await templateWithDrag(page, "Hello world", "Hello one");
  await templateWithDrag(page, "Samplesheet to MultiQC", "Samplesheet two");
  const zip = testInfo.outputPath("small.zip");
  writeZip(
    Object.fromEntries(
      readProject(F208_BEFORE).map((f) => [`small/${f.path}`, f.text]),
    ),
    zip,
  );
  await importZip(page, zip, "Zipped three");
  await canvasReady(page);
  await waitSaved(page);

  const names = ["Hello one", "Samplesheet two", "Zipped three"];
  const before: Record<string, Awaited<ReturnType<typeof canvasState>>> = {};
  for (const name of names) {
    await openFromPanel(page, name);
    await waitSaved(page);
    before[name] = await canvasState(page);
  }
  const storedBefore = await stored(page);
  expect(storedBefore).toHaveLength(3);
  for (const p of storedBefore) expect(p.files[SIDECAR]).toBeDefined();
  expect(
    storedBefore.find((p) => p.meta.name === "Zipped three")?.meta.source,
  ).toMatchObject({ kind: "zip" });
  const lastOpened = [...storedBefore].sort(
    (a, b) => b.meta.openedAt - a.meta.openedAt,
  )[0]?.meta.name;

  const backup = await exportAll(page);
  expect(backup.fileName).toMatch(/^nf-builder-backup-\d{4}-\d{2}-\d{2}\.zip$/);
  expect(Object.keys(backup.files)).toContain("nf-builder-backup.json");

  await clearStorage(page);
  await restoreBackup(page, backup.path, 3);
  await expect(switcher(page)).toHaveText(lastOpened ?? "");

  const storedAfter = await stored(page);
  expect(storedAfter).toHaveLength(3);
  storedAfter.forEach((after, i) => {
    const was = storedBefore[i];
    expect(after.meta.id).not.toBe(was?.meta.id);
    expect(after.files).toEqual(was?.files);
    const { id: _a, openedAt: openedAfter, ...restAfter } = after.meta;
    const {
      id: _b,
      openedAt: openedBefore,
      ...restBefore
    } = (was as (typeof storedBefore)[number]).meta;
    expect(restAfter).toEqual(restBefore);
    // the app opened the latest project, which touches its openedAt
    if (after.meta.name !== lastOpened) expect(openedAfter).toBe(openedBefore);
  });
  for (const name of names) {
    await openFromPanel(page, name);
    expect(await canvasState(page), name).toEqual(before[name]);
    await expect(page.locator(".canvas-notices")).not.toContainText(
      "Laying out nodes…",
    );
    await expect(node(page, "main.nf#/:params")).toHaveCount(
      name === "Zipped three" ? 0 : 1,
    );
  }
});

test("F-406 ADR-0045: the backup restores in a fresh browser context", async ({
  page,
  browser,
}) => {
  await page.goto("./");
  await appStarted(page);
  await templateWithDrag(page, "Hello world", "Origin one");
  await templateWithDrag(page, "Samplesheet to MultiQC", "Origin two");
  const origin = await stored(page);
  const backup = await exportAll(page);

  const context = await browser.newContext({ baseURL: PREVIEW_URL });
  try {
    const fresh = await context.newPage();
    await fresh.goto("./");
    await appStarted(fresh);
    await expectNoProject(fresh);
    await restoreBackup(fresh, backup.path, 2);
    await canvasReady(fresh);
    const moved = await stored(fresh);
    expect(moved.map(withoutId).map((p) => p.files)).toEqual(
      origin.map(withoutId).map((p) => p.files),
    );
    expect(moved.map((p) => p.meta.name)).toEqual(["Origin one", "Origin two"]);
  } finally {
    await context.close();
  }
});

test("F-406 ADR-0056: read-only shows neither Import nor Export all projects", async ({
  page,
}) => {
  await page.goto("./");
  await appStarted(page);
  await createFromTemplate(page, "Hello world", "Read only");
  await canvasReady(page);
  const header = page.getByRole("banner");
  // F-719: New project… is in the switcher, not the header
  const newProject = page.getByRole("button", { name: "New project…" });
  await switcher(page).click();
  await expect(newProject).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(header.getByRole("button", { name: "Import" })).toHaveCount(0);
  await page.setViewportSize(PHONE);
  await expect(
    header.getByRole("button", { name: "New project…" }),
  ).toHaveCount(0);
  await switcher(page).click();
  await expect(page.locator(".project-panel")).toBeVisible();
  await expect(newProject).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Export all projects…" }),
  ).toHaveCount(0);
});

test("F-406 QA-30: export all and restore log no CSP violation, at top level and in a cross-origin iframe", async ({
  page,
}) => {
  const watch = await watchForCspViolations(page);
  await page.goto("./");
  await appStarted(page);
  await createFromTemplate(page, "Hello world", "Csp one");
  await canvasReady(page);
  const top = await exportAll(page);
  await clearStorage(page);
  await restoreBackup(page, top.path, 1);
  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);

  const framed = await page.context().newPage();
  const framedWatch = await watchForCspViolations(framed);
  await framed.setContent(
    `<iframe id="app" src="${PREVIEW_URL}" width="1200" height="800"></iframe>`,
  );
  const frame = framed.frameLocator("#app");
  await appStarted(frame);
  await restoreBackup(frame, top.path, 1);
  const again = await exportAll(framed, frame);
  expect(Object.keys(again.files)).toContain("nf-builder-backup.json");
  expect(framedWatch.consoleErrors).toEqual([]);
  const appFrame = framed.frames().find((f) => f.url() === PREVIEW_URL);
  expect(await appFrame?.evaluate(() => window.__cspViolations ?? [])).toEqual(
    [],
  );
});
