import { expect, type Locator, type Page, test } from "@playwright/test";
import { canvasReady } from "./canvas.ts";
import { FAKE_TOKEN, signInToGithub, tokens } from "./github-account.ts";
import { importFromGithub, reportDialog } from "./github-import.ts";
import { type GithubLog, mockGithub } from "./github-mock.ts";
import {
  githubPage,
  openGithubPage,
  PUSH_REPO,
  pushRepo,
  pushWith,
} from "./github-push.ts";
import { appStarted, createProjectInUi, saveState } from "./projects.ts";
import { openPage, rail } from "./rail.ts";

/** Signs in, imports the repository, edits it (modify main.nf, add added.md, delete docs/usage.md) and opens the GitHub page. */
async function openPageWithChanges(
  page: Page,
  beforeOpening: () => void = () => {},
): Promise<Locator> {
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
  beforeOpening();
  return openGithubPage(page);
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

/** A changed path's button in the page's list. */
const path = (scope: Locator, name: string) =>
  scope.getByRole("button", { name, exact: true });

test.describe("F-411", () => {
  test.beforeEach(({ browserName: _b }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "mocked GitHub, Chromium");
  });

  test("F-411 step 1 UX-63: choosing a modified file on the GitHub page shows Monaco's diff beside the list, baseline left and current text right; choosing it again, or after leaving the page and coming back, makes no second blob request", async ({
    page,
  }) => {
    const log = await mockGithub(page, [pushRepo()], {}, { tokens: tokens() });
    const before = { count: 0 };
    const view = await openPageWithChanges(page, () => {
      before.count = blobReads(log); // the import's own reads
    });
    const { diff, left, right } = sides(view);
    // the first change shows without a choice: the added file, which needs no blob
    await expect(view.locator('[aria-current="true"]')).toHaveText("added.md");
    await expect(right).toContainText("brand new");
    expect(blobReads(log) - before.count).toBe(0);
    await path(view, "main.nf").click();
    // the selected row keeps the focus (WCAG 2.4.3)
    await expect(view.locator('[aria-current="true"]')).toHaveText("main.nf");
    await expect(view.locator('[aria-current="true"]')).toBeFocused();
    await expect(diff).toBeVisible();
    await expect(left).toContainText("Spike S1 (F-005");
    await expect(right).toContainText("// edited here");
    expect(blobReads(log) - before.count).toBe(1);
    // another file and back: the baseline comes from the cache
    await path(view, "added.md").click();
    await expect(right).toContainText("brand new");
    await path(view, "main.nf").click();
    await expect(left).toContainText("Spike S1 (F-005");
    expect(blobReads(log) - before.count).toBe(1);
    // leave the page and come back
    await openPage(page, "Workflow");
    await openGithubPage(page);
    await path(view, "main.nf").click();
    await expect(left).toContainText("Spike S1 (F-005");
    expect(blobReads(log) - before.count).toBe(1);
    expect(log.unexpected).toEqual([]);
  });

  test("F-411 step 2 UX-63: on the GitHub page an added file shows an empty left side with no blob request; a deleted file an empty right side", async ({
    page,
  }) => {
    const log = await mockGithub(page, [pushRepo()], {}, { tokens: tokens() });
    const before = { count: 0 };
    const view = await openPageWithChanges(page, () => {
      before.count = blobReads(log); // the import's own reads
    });
    const { diff, left, right } = sides(view);
    await path(view, "added.md").click();
    await expect(diff).toBeVisible();
    await expect(right).toContainText("brand new");
    await expect(left).not.toContainText("brand");
    expect((await left.innerText()).trim()).toBe("");
    expect(blobReads(log) - before.count).toBe(0);
    await path(view, "docs/usage.md").click();
    await expect(left).toContainText("Run it.");
    await expect(right).not.toContainText("Run it.");
    expect((await right.innerText()).trim()).toBe("");
    expect(blobReads(log) - before.count).toBe(1);
  });

  test("F-411 step 3 UX-63: the GitHub page lists Added (1), Modified (1), Deleted (1) beside Commit and push; after a push it says there are no changes to push; another project opens on Workflow", async ({
    page,
  }) => {
    await mockGithub(page, [pushRepo()], {}, { tokens: tokens() });
    const view = await openPageWithChanges(page);
    await expect(
      view.getByRole("heading", { name: "Added (1)" }),
    ).toBeVisible();
    await expect(
      view.getByRole("heading", { name: "Modified (1)" }),
    ).toBeVisible();
    await expect(
      view.getByRole("heading", { name: "Deleted (1)" }),
    ).toBeVisible();
    await pushWith(page, "Push from the page", { direct: true });
    await expect(view).toContainText("Pushed to main.");
    await expect(view).toContainText("There are no changes to push.");
    await expect(view).toContainText("No changes to push");
    await createProjectInUi(page, "Blank");
    await expect(githubPage(page)).toHaveCount(0);
    await expect(
      rail(page).locator('[aria-current="page"]'),
    ).toHaveAccessibleName("Workflow");
  });
});
