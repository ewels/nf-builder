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
  closeResult,
  githubControl,
  githubPage,
  githubPageReady,
  openGithubPage,
  PUSH_REPO,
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
import { openPage, openSettings, railGithub, railItem } from "./rail.ts";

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

  test("F-410 step 1 F-719 step 2 UX-63: the rail's GitHub item reads not linked, signed out, up to date and 2 changes to push, and opens the GitHub page in every state", async ({
    page,
  }) => {
    await mockGithub(page, [pushRepo()], {}, { tokens: tokens() });
    await page.goto("./");
    await appStarted(page);
    // a project that isn't linked: the GitHub item, which says so and opens the GitHub page, with the account dialog a button away
    await createProjectInUi(page, "Blank");
    await expect(railItem(page, "Export")).toBeEnabled();
    await expect(railGithub(page)).toHaveAccessibleName("GitHub, not linked");
    await expect(railGithub(page)).toHaveAttribute("data-state", "account");
    await railGithub(page).click();
    await expect(railGithub(page)).toHaveAttribute("aria-current", "page");
    await expect(githubPage(page)).toContainText(
      "This project isn't linked to a GitHub repository.",
    );
    await githubPage(page)
      .getByRole("button", { name: "GitHub account…" })
      .click();
    await expect(accountDialog(page)).toBeVisible();
    await accountDialog(page).getByRole("button", { name: "Cancel" }).click();
    await accountDialog(page).waitFor({ state: "hidden" });
    await openSettings(page);
    await expect(
      page.getByText("This project isn't linked to a GitHub repository."),
    ).toBeVisible();
    await openPage(page, "Workflow");

    // linked and signed out
    await importProject(page);
    await expect(accountButton(page)).toHaveCount(0);
    await expect(githubControl(page)).toHaveAccessibleName(
      "GitHub, signed out",
    );
    await expect(githubControl(page)).toHaveAttribute(
      "data-state",
      "signed-out",
    );
    // the count badge shows only when there are changes to push (ADR 0131)
    const badge = githubControl(page).locator(".rail-count");
    await expect(badge).toHaveCount(0);
    // linked: the repository and View on GitHub are in Settings (ADR 0123, ADR 0131)
    await openSettings(page);
    await expect(page.locator(".settings-value").first()).toHaveText("o/n");
    const viewOnGithub = page.getByRole("link", { name: /^View on GitHub/ });
    await expect(viewOnGithub).toHaveAttribute("target", "_blank");
    await expect(viewOnGithub).toHaveAttribute("rel", "noopener noreferrer");
    await expect(viewOnGithub).toHaveAttribute(
      "href",
      "https://github.com/o/n",
    );
    await openPage(page, "Workflow");
    // the switcher's Export project… route stays for a linked project (ADR 0123)
    await switcher(page).click();
    await page.getByRole("button", { name: "Export project…" }).click();
    const exportDialog = page.getByRole("dialog", { name: "Export project" });
    await expect(exportDialog).toBeVisible();
    await page.keyboard.press("Escape");
    await exportDialog.waitFor({ state: "hidden" });
    await githubControl(page).click();
    await expect(githubControl(page)).toHaveAttribute("aria-current", "page");
    await expect(
      githubPage(page).getByRole("button", { name: "Sign in to GitHub…" }),
    ).toHaveCount(1);

    // signed in: up to date, then two changes
    await signInToGithub(page, FAKE_TOKEN);
    await expect(githubControl(page)).toHaveAccessibleName(
      "GitHub, up to date",
    );
    await expect(badge).toHaveCount(0);
    await githubPageReady(page);
    await expect(githubPage(page)).toContainText(
      "There are no changes to push.",
    );
    await editTwoFiles(page);
    await expect(githubControl(page)).toHaveAccessibleName(
      "GitHub, 2 changes to push",
    );
    await expect(githubControl(page)).toHaveAttribute("data-state", "changes");
    await expect(badge).toHaveText("2");
    await expect(githubPage(page)).toContainText("Added (1)");
    await expect(githubPage(page)).toContainText("Modified (1)");
  });

  test("F-410 step 2 UX-63: the welcome page rows read · 2 changes and · no changes for linked projects and no count for the other project", async ({
    page,
  }) => {
    await mockGithub(page, [pushRepo()], {}, { tokens: tokens() });
    await page.goto("./");
    await appStarted(page);
    await createProjectInUi(page, "Blank");
    await signInToGithub(page, FAKE_TOKEN);
    await expect(railGithub(page)).toHaveAccessibleName("GitHub, not linked");
    await importProject(page);
    await importProject(page);
    await editTwoFiles(page);
    await expect(githubControl(page)).toHaveAccessibleName(
      "GitHub, 2 changes to push",
    );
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
    await expect(githubControl(page)).toHaveAccessibleName(
      "GitHub, up to date",
    );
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
    await expect(githubControl(page)).toHaveAccessibleName(
      "GitHub, up to date",
    );

    // an edit made in the editor (a user gesture, so the browser may ask)
    await radio(page, "Code").click();
    await expect(editor(page)).toBeVisible();
    await appendToLine(page, 1, " // unpushed");
    await expect(syncStatus(page)).toHaveAttribute("data-sync", "idle");
    await expect(githubControl(page)).toHaveAccessibleName(
      "GitHub, 1 change to push",
    );
    await expect(saveState(page)).toHaveText("Saved in this browser");
    await page.evaluate(() => setTimeout(() => window.location.reload(), 0));
    await expect
      .poll(() => prompts.map((d) => d.type()))
      .toEqual(["beforeunload"]);

    // pushed: no question again
    await openGithubPage(page);
    await pushWith(page, "Unpushed edit", { direct: true });
    await expect(githubPage(page)).toContainText("Pushed to main.");
    await closeResult(page);
    await expect(githubControl(page)).toHaveAccessibleName(
      "GitHub, up to date",
    );
    prompts.length = 0;
    await page.reload();
    await appStarted(page);
    expect(prompts).toEqual([]);
  });
});
