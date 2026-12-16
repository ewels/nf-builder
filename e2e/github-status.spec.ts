import { type Dialog, expect, type Page, test } from "@playwright/test";
import { canvasReady } from "./canvas.ts";
import { appendToLine, editor, radio, syncStatus } from "./code-view.ts";
import {
  accountButton,
  accountDialog,
  FAKE_TOKEN,
  signInToGithub,
  tokens,
} from "./github-account.ts";
import { importFromGithub, reportDialog } from "./github-import.ts";
import { mockGithub } from "./github-mock.ts";
import {
  githubControl,
  PUSH_REPO,
  pushDialog,
  pushRepo,
  pushWith,
} from "./github-push.ts";
import {
  appStarted,
  createProjectInUi,
  expectNoProject,
  reopenAfterReload,
  saveState,
  switcher,
} from "./projects.ts";

/** Imports the repository (the project opens) and closes the report. */
async function importProject(page: Page): Promise<void> {
  const dialog = await importFromGithub(page, PUSH_REPO, "");
  await dialog.waitFor({ state: "hidden" });
  const report = reportDialog(page);
  await expect(report).toBeVisible({ timeout: 30_000 });
  await report.getByRole("button", { name: "Done" }).click();
  await canvasReady(page);
}

/** Edits main.nf and adds a file, through the workspace. */
const editTwoFiles = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as {
        nfBuilderEngine: {
          writeFiles(
            f: { path: string; text: string | null }[],
          ): Promise<unknown>;
        };
      }
    ).nfBuilderEngine.writeFiles([
      { path: "main.nf", text: "// edited\n" },
      { path: "added.md", text: "new\n" },
    ]),
  );

test.describe("F-410", () => {
  test.beforeEach(({ browserName: _b }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "mocked GitHub, Chromium");
  });

  test("F-410 step 1 UX-63: the header control reads the account, Sync · signed out, Sync · up to date and Sync · 2 changes, and opens the matching dialog", async ({
    page,
  }) => {
    await mockGithub(page, [pushRepo()], {}, { tokens: tokens() });
    await page.goto("./");
    await appStarted(page);
    // a project that isn't linked: the account button, which says so
    await createProjectInUi(page, "Blank");
    const exportButton = page
      .getByRole("banner")
      .getByRole("button", { name: "Export .zip" });
    await expect(exportButton).toHaveClass(/\bbtn-primary\b/);
    await expect(accountButton(page)).toHaveText("Connect GitHub");
    await expect(accountButton(page)).toHaveAccessibleName(
      /isn't linked to a GitHub repository/,
    );
    await accountButton(page).click();
    await expect(accountDialog(page)).toBeVisible();
    await accountDialog(page).getByRole("button", { name: "Cancel" }).click();
    await accountDialog(page).waitFor({ state: "hidden" });

    // linked and signed out
    await importProject(page);
    await expect(accountButton(page)).toHaveCount(0);
    await expect(githubControl(page)).toHaveText("Sync · signed out");
    // linked: no Export .zip, View on GitHub links to the repository, the Sync control is secondary unless there are changes to push (ADR 0123, ADR 0124)
    await expect(exportButton).toHaveCount(0);
    const viewOnGithub = page
      .getByRole("banner")
      .getByRole("link", { name: /^View on GitHub/ });
    await expect(viewOnGithub).toHaveClass(/\bbtn-ghost\b/);
    await expect(viewOnGithub).toHaveAttribute("target", "_blank");
    await expect(viewOnGithub).toHaveAttribute("rel", "noopener noreferrer");
    await expect(viewOnGithub).toHaveAttribute(
      "href",
      "https://github.com/o/n",
    );
    await expect(githubControl(page)).toHaveClass(/\bbtn-secondary\b/);
    await expect(githubControl(page)).not.toHaveClass(/\bbtn-primary\b/);
    await expect(githubControl(page)).toHaveAccessibleName(
      /^Sync · signed out: GitHub repository o\/n\./,
    );
    await githubControl(page).click();
    await expect(pushDialog(page)).toBeVisible();
    await expect(
      pushDialog(page).getByRole("button", { name: "Sign in to GitHub…" }),
    ).toHaveCount(1);
    await pushDialog(page).getByRole("button", { name: "Cancel" }).click();

    // signed in: up to date, then two changes
    await signInToGithub(page, FAKE_TOKEN);
    await expect(githubControl(page)).toHaveText("Sync · up to date");
    await expect(githubControl(page)).toHaveClass(/\bbtn-secondary\b/);
    await expect(githubControl(page)).not.toHaveClass(/\bbtn-primary\b/);
    await githubControl(page).click();
    await expect(pushDialog(page)).toContainText(
      "There are no changes to push.",
    );
    await pushDialog(page).getByRole("button", { name: "Cancel" }).click();
    await editTwoFiles(page);
    await expect(githubControl(page)).toHaveText("Sync · 2 changes");
    // changes to push: the GitHub control is the header's primary button
    await expect(githubControl(page)).toHaveClass(/\bbtn-primary\b/);
    await expect(exportButton).toHaveCount(0);
    await expect(githubControl(page)).toHaveAccessibleName(
      "Sync · 2 changes: GitHub repository o/n. Opens Commit and push.",
    );
    await githubControl(page).click();
    const dialog = pushDialog(page);
    await expect(dialog).toContainText("Added (1)");
    await expect(dialog).toContainText("Modified (1)");
  });

  test("F-410 step 2 UX-63: the welcome page rows read · 2 changes and · no changes for linked projects and no count for the other project", async ({
    page,
  }) => {
    await mockGithub(page, [pushRepo()], {}, { tokens: tokens() });
    await page.goto("./");
    await appStarted(page);
    await createProjectInUi(page, "Blank");
    await signInToGithub(page, FAKE_TOKEN);
    await expect(accountButton(page)).toHaveText("Not linked");
    await importProject(page);
    await importProject(page);
    await editTwoFiles(page);
    await expect(githubControl(page)).toHaveText("Sync · 2 changes");
    await expect(saveState(page)).toContainText("Saved");
    await switcher(page).click();
    await page
      .locator(".project-panel")
      .getByRole("button", { name: "Close project" })
      .click();
    await expectNoProject(page);
    const rows = page.locator(
      ".welcome-projects li .welcome-project-text .hint",
    );
    // newest first: the edited import, the untouched import, the blank project
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText(/ · \d+ files · 2 changes$/);
    await expect(rows.nth(1)).toContainText(/ · \d+ files · no changes$/);
    await expect(rows.nth(2)).not.toContainText("change");
  });

  test("F-410 step 3 IO-01 ADR-0114: a reload asks only while the linked project has unpushed changes", async ({
    page,
  }) => {
    const repo = pushRepo();
    await mockGithub(page, [repo], {}, { tokens: tokens() });
    await page.goto("./");
    await appStarted(page);
    await signInToGithub(page, FAKE_TOKEN, { remember: true });
    await importProject(page);
    await expect(githubControl(page)).toHaveText("Sync · up to date");
    const prompts: Dialog[] = [];
    page.on("dialog", (d) => {
      prompts.push(d);
      void d.dismiss();
    });

    // no changes: nothing to ask about
    await expect(saveState(page)).toHaveText("Saved in this browser");
    await page.reload();
    await appStarted(page);
    expect(prompts).toEqual([]);
    await reopenAfterReload(page);
    await canvasReady(page);
    await expect(githubControl(page)).toHaveText("Sync · up to date");

    // an edit made in the editor (a user gesture, so the browser may ask)
    await radio(page, "Code").click();
    await expect(editor(page)).toBeVisible();
    await appendToLine(page, 1, " // unpushed");
    await expect(syncStatus(page)).toHaveAttribute("data-sync", "idle");
    await expect(githubControl(page)).toHaveText("Sync · 1 change");
    await expect(saveState(page)).toHaveText("Saved in this browser");
    await page.evaluate(() => setTimeout(() => window.location.reload(), 0));
    await expect
      .poll(() => prompts.map((d) => d.type()))
      .toEqual(["beforeunload"]);

    // pushed: no question again
    await githubControl(page).click();
    await pushWith(page, "Unpushed edit", { direct: true });
    await expect(pushDialog(page)).toContainText("Pushed to main.");
    await pushDialog(page)
      .getByRole("button", { name: "Close", exact: true })
      .last()
      .click();
    await expect(githubControl(page)).toHaveText("Sync · up to date");
    prompts.length = 0;
    await page.reload();
    await appStarted(page);
    expect(prompts).toEqual([]);
  });
});
