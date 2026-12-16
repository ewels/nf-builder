import { expect, type Locator, type Page, test } from "@playwright/test";
import { canvasReady } from "./canvas.ts";
import { FAKE_TOKEN, signInToGithub, tokens } from "./github-account.ts";
import { importFromGithub, reportDialog } from "./github-import.ts";
import { type GithubLog, mockGithub } from "./github-mock.ts";
import {
  changesPanel,
  changesTab,
  githubControl,
  openPushDialog,
  PUSH_REPO,
  pushDialog,
  pushRepo,
  pushWith,
} from "./github-push.ts";
import { appStarted, createProjectInUi, saveState } from "./projects.ts";

/** Signs in, imports the repository, edits it (modify main.nf, add added.md, delete docs/usage.md) and opens the push dialog. */
async function openDialogWithChanges(page: Page): Promise<Locator> {
  await page.goto("./");
  await appStarted(page);
  await signInToGithub(page, FAKE_TOKEN);
  const dialog = await importFromGithub(page, PUSH_REPO, "");
  await dialog.waitFor({ state: "hidden" });
  const report = reportDialog(page);
  await expect(report).toBeVisible({ timeout: 30_000 });
  await report.getByRole("button", { name: "Done" }).click();
  await canvasReady(page);
  await page.evaluate(() =>
    (
      window as unknown as {
        nfBuilderEngine: {
          writeFiles(
            f: { path: string; text: string | null }[],
          ): Promise<unknown>;
        };
      }
    ).nfBuilderEngine.writeFiles([
      { path: "main.nf", text: "// edited here\n" },
      { path: "added.md", text: "brand new\n" },
      { path: "docs/usage.md", text: null },
    ]),
  );
  await expect(saveState(page)).toContainText("Saved");
  return openPushDialog(page);
}

const blobReads = (log: GithubLog) =>
  log.api.filter((k) => k.includes("/git/blobs/")).length;

const sides = (scope: Locator) => ({
  diff: scope.locator(".monaco-diff-editor"),
  left: scope.locator(
    ".original-in-monaco-diff-editor .view-lines[role=presentation]",
  ),
  right: scope.locator(
    ".modified-in-monaco-diff-editor .view-lines[role=presentation]",
  ),
});

/** A changed path's button, in the push dialog or in the Changes tab's list. */
const path = (scope: Locator, name: string) =>
  scope.getByRole("button", { name, exact: true });

test.describe("F-411", () => {
  test.beforeEach(({ browserName: _b }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "mocked GitHub, Chromium");
  });

  test("F-411 step 1 UX-63: choosing a modified file in the push dialog closes it and opens the Changes tab on it with Monaco's diff, baseline left and current text right; choosing it again, or after closing and reopening the tab, makes no second blob request", async ({
    page,
  }) => {
    const log = await mockGithub(page, [pushRepo()], {}, { tokens: tokens() });
    const dialog = await openDialogWithChanges(page);
    const panel = changesPanel(page);
    const { diff, left, right } = sides(panel);
    await expect(diff).toHaveCount(0);
    const before = blobReads(log); // the import's own reads
    await path(dialog, "main.nf").click();
    await expect(dialog).toBeHidden();
    await expect(changesTab(page)).toHaveAttribute("aria-selected", "true");
    // the selected row takes the cursor (WCAG 2.4.3)
    await expect(panel.locator('[aria-current="true"]')).toHaveText("main.nf");
    await expect(panel.locator('[aria-current="true"]')).toBeFocused();
    await expect(diff).toBeVisible();
    await expect(left).toContainText("Spike S1 (F-005");
    await expect(right).toContainText("// edited here");
    expect(blobReads(log) - before).toBe(1);
    // another file and back: the baseline comes from the cache
    await path(panel, "added.md").click();
    await expect(right).toContainText("brand new");
    await path(panel, "main.nf").click();
    await expect(left).toContainText("Spike S1 (F-005");
    expect(blobReads(log) - before).toBe(1);
    // close the tab and open it again through the dialog
    await changesTab(page).focus();
    await page.keyboard.press("Delete");
    await expect(changesTab(page)).toHaveCount(0);
    await githubControl(page).click();
    await pushDialog(page).waitFor();
    await path(pushDialog(page), "main.nf").click();
    await expect(left).toContainText("Spike S1 (F-005");
    expect(blobReads(log) - before).toBe(1);
    expect(log.unexpected).toEqual([]);
  });

  test("F-411 step 2 UX-63: in the Changes tab an added file shows an empty left side with no blob request; a deleted file an empty right side", async ({
    page,
  }) => {
    const log = await mockGithub(page, [pushRepo()], {}, { tokens: tokens() });
    const dialog = await openDialogWithChanges(page);
    const panel = changesPanel(page);
    const { diff, left, right } = sides(panel);
    const before = blobReads(log); // the import's own reads
    await path(dialog, "added.md").click();
    await expect(diff).toBeVisible();
    await expect(right).toContainText("brand new");
    await expect(left).not.toContainText("brand");
    expect((await left.innerText()).trim()).toBe("");
    expect(blobReads(log) - before).toBe(0);
    await path(panel, "docs/usage.md").click();
    await expect(left).toContainText("Run it.");
    await expect(right).not.toContainText("Run it.");
    expect((await right.innerText()).trim()).toBe("");
    expect(blobReads(log) - before).toBe(1);
  });

  test("F-411 step 3 UX-63: the Changes tab lists Added (1), Modified (1), Deleted (1) and its Commit and push… button opens the dialog; after a push the tab says No changes to push; opening another project closes the tab", async ({
    page,
  }) => {
    await mockGithub(page, [pushRepo()], {}, { tokens: tokens() });
    const dialog = await openDialogWithChanges(page);
    await path(dialog, "main.nf").click();
    const panel = changesPanel(page);
    await expect(
      panel.getByRole("heading", { name: "Added (1)" }),
    ).toBeVisible();
    await expect(
      panel.getByRole("heading", { name: "Modified (1)" }),
    ).toBeVisible();
    await expect(
      panel.getByRole("heading", { name: "Deleted (1)" }),
    ).toBeVisible();
    await panel.getByRole("button", { name: "Commit and push…" }).click();
    await pushDialog(page).waitFor();
    await pushWith(page, "Push from the tab", { direct: true });
    await expect(pushDialog(page)).toContainText("Pushed to main.");
    await pushDialog(page)
      .getByRole("button", { name: "Close", exact: true })
      .last()
      .click();
    await expect(panel).toContainText("No changes to push");
    await createProjectInUi(page, "Blank");
    await expect(changesTab(page)).toHaveCount(0);
  });
});
