import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { selectNode } from "./canvas.ts";
import { watchForCspViolations } from "./csp.ts";
import { detailsPane, detailsReady } from "./details.ts";
import { historyStatus, openStoredFixture } from "./history.ts";
import { caseFiles, projectFiles } from "./palette-add.ts";
import { readFile } from "./projects.ts";
import {
  applyOutcome,
  NARROW,
  READ_ONLY_ALLOWED,
  resize,
  visibleControls,
} from "./read-only.ts";

const MODULE = "nf-core/fastqc";
const FOLDER = "modules/nf-core/fastqc";
const VERSION = "0.0.0-6d1763b";
const FASTQC = "main.nf#/FASTQC@1";
const OLDER = join(REPO_ROOT, "tools/oracle/cases/f507-older-fastqc");

/** The fixture snapshot's bundle for fastqc, as the page passes it to Update. */
const latestBundle = () => {
  const raw = JSON.parse(
    readFileSync(
      join(
        REPO_ROOT,
        "tools/registry-snapshot/test/fixtures/expected/registry/modules",
        MODULE,
        `${VERSION}.json`,
      ),
      "utf8",
    ),
  ) as { files: unknown[] };
  return { name: MODULE, version: VERSION, files: raw.files, requires: [] };
};

const updateButton = (page: import("@playwright/test").Page) =>
  detailsPane(page).locator('[data-action="update-registry-module"]');

test("F-507 step 1 UX-32 IO-32: a folder holding an older release: Update replaces it with the latest in one undo step, and the details show the new version", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const watch = await watchForCspViolations(page);
  await openStoredFixture(page, "Registry update", OLDER);
  const steps = (await historyStatus(page)).undoCount;
  await selectNode(page, FASTQC);
  await detailsReady(page);
  const pane = detailsPane(page);
  await expect(pane.locator(".details-registry-version")).toHaveText(
    "Unknown version",
  );
  await expect(pane).toContainText(`Update available: ${VERSION}`);
  await updateButton(page).click();
  await expect
    .poll(() => projectFiles(page))
    .toEqual(caseFiles("f504-insert-fastqc"));
  expect((await historyStatus(page)).undoCount).toBe(steps + 1);
  await expect(pane.locator(".details-registry-version")).toHaveText(
    `Version ${VERSION}`,
  );
  await expect(updateButton(page)).toHaveCount(0);
  await page
    .locator(".history-controls")
    .getByRole("button", { name: "Undo", exact: true })
    .click();
  await expect
    .poll(() => projectFiles(page))
    .toEqual(caseFiles("f507-older-fastqc"));
  expect(await watch.violations()).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
});

test("F-507 step 2 UX-32: a folder modified locally offers no Update and says why", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openStoredFixture(page, "Registry update modified", OLDER);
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
  await selectNode(page, FASTQC);
  await detailsReady(page);
  const pane = detailsPane(page);
  await expect(
    pane.locator(".details-note", { hasText: "Modified locally" }).first(),
  ).toBeVisible();
  await expect(
    pane.locator(".details-note", {
      hasText: "Update would discard the changes",
    }),
  ).toBeVisible();
  await expect(updateButton(page)).toHaveCount(0);
  const before = await projectFiles(page);
  const outcome = await applyOutcome(page, {
    kind: "updateRegistryModule",
    folder: FOLDER,
    bundle: latestBundle(),
  });
  expect(outcome.ok).toBe(false);
  expect(outcome.message).toContain("Modified locally");
  expect(await projectFiles(page)).toEqual(before);
});

test("F-507 F-703: in read-only the Update button is absent", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openStoredFixture(page, "Registry update narrow", OLDER);
  await selectNode(page, FASTQC);
  await detailsReady(page);
  await expect(updateButton(page)).toBeVisible();
  await resize(page, NARROW);
  await expect(detailsPane(page)).toContainText(`Update available: ${VERSION}`);
  await expect(updateButton(page)).toHaveCount(0);
  const unexpected = (await visibleControls(page)).filter(
    (c) => !READ_ONLY_ALLOWED.some((allowed) => allowed.test(c)),
  );
  expect(unexpected).toEqual([]);
});
