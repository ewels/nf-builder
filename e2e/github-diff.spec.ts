import { expect, type Locator, type Page, test } from "@playwright/test";
import { canvasReady } from "./canvas.ts";
import { FAKE_TOKEN, signInToGithub, tokens } from "./github-account.ts";
import { importFromGithub, reportDialog } from "./github-import.ts";
import { type GithubLog, mockGithub } from "./github-mock.ts";
import { openPushDialog, PUSH_REPO, pushRepo } from "./github-push.ts";
import { appStarted, saveState } from "./projects.ts";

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

const sides = (dialog: Locator) => ({
  diff: dialog.locator(".monaco-diff-editor"),
  left: dialog.locator(
    ".original-in-monaco-diff-editor .view-lines[role=presentation]",
  ),
  right: dialog.locator(
    ".modified-in-monaco-diff-editor .view-lines[role=presentation]",
  ),
});

const path = (dialog: Locator, name: string) =>
  dialog.getByRole("button", { name, exact: true });

test.describe("F-411", () => {
  test.beforeEach(({ browserName: _b }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "mocked GitHub, Chromium");
  });

  test("F-411 step 1 UX-63: opening a modified file shows Monaco's diff editor with the baseline text left and the current text right; opening it again makes no second blob request", async ({
    page,
  }) => {
    const log = await mockGithub(page, [pushRepo()], {}, { tokens: tokens() });
    const dialog = await openDialogWithChanges(page);
    const { diff, left, right } = sides(dialog);
    await expect(diff).toHaveCount(0);
    const before = blobReads(log); // the import's own reads
    await path(dialog, "main.nf").click();
    await expect(diff).toBeVisible();
    await expect(left).toContainText("Spike S1 (F-005");
    await expect(right).toContainText("// edited here");
    expect(blobReads(log) - before).toBe(1);
    // close it and open it again: the baseline comes from the cache
    await path(dialog, "main.nf").click();
    await expect(diff).toHaveCount(0);
    await path(dialog, "main.nf").click();
    await expect(left).toContainText("Spike S1 (F-005");
    expect(blobReads(log) - before).toBe(1);
    expect(log.unexpected).toEqual([]);
  });

  test("F-411 step 2 UX-63: an added file shows an empty left side with no blob request; a deleted file an empty right side", async ({
    page,
  }) => {
    const log = await mockGithub(page, [pushRepo()], {}, { tokens: tokens() });
    const dialog = await openDialogWithChanges(page);
    const { diff, left, right } = sides(dialog);
    const before = blobReads(log); // the import's own reads
    await path(dialog, "added.md").click();
    await expect(diff).toBeVisible();
    await expect(right).toContainText("brand new");
    await expect(left).not.toContainText("brand");
    expect((await left.innerText()).trim()).toBe("");
    expect(blobReads(log) - before).toBe(0);
    await path(dialog, "docs/usage.md").click();
    await expect(left).toContainText("Run it.");
    await expect(right).not.toContainText("Run it.");
    expect((await right.innerText()).trim()).toBe("");
    expect(blobReads(log) - before).toBe(1);
  });
});
