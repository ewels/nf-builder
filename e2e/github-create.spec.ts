import { expect, type Page, test } from "@playwright/test";
import {
  accountDialog,
  FAKE_LOGIN,
  FAKE_TOKEN,
  openAccountDialog,
  signInToGithub,
  tokens,
} from "./github-account.ts";
import {
  createRepoOption,
  createWithRepository,
  ownerField,
  repoNameField,
} from "./github-create.ts";
import { mockGithub, repoFromFiles } from "./github-mock.ts";
import {
  changesPanel,
  directOption,
  githubControl,
  newBranchOption,
  pushDialog,
} from "./github-push.ts";
import {
  appStarted,
  readFile,
  readStoredDatabase,
  saveState,
} from "./projects.ts";
import { openNewProjectDialog } from "./templates.ts";

interface StoredProject {
  id: string;
  name: string;
  source?: {
    kind: string;
    repo: string;
    ref: string | null;
    sha: string;
    pushed?: boolean;
  };
}

async function projectsOf(page: Page): Promise<StoredProject[]> {
  const db = await readStoredDatabase(page);
  return (db.stores.projects?.records ?? []) as StoredProject[];
}

/** Presses Commit and push with the dialog's own message, waits for the push and closes the dialog. */
async function pushAsOpened(page: Page): Promise<void> {
  const dialog = pushDialog(page);
  await dialog.getByRole("button", { name: "Commit and push" }).click();
  await expect(dialog).toContainText("Pushed to main.");
  await dialog
    .getByRole("button", { name: "Close", exact: true })
    .last()
    .click();
  await dialog.waitFor({ state: "hidden" });
}

test.describe("F-413", () => {
  test.beforeEach(({ browserName: _b }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "mocked GitHub, Chromium");
  });

  test("F-413 step 1 UX-60 IO-22 UX-63: Start blank with Create a GitHub repository ticked creates a private repository, links the project, opens Commit and push on the direct option, and the rail's GitHub item reads up to date after the push", async ({
    page,
  }) => {
    const log = await mockGithub(page, [], {}, { tokens: tokens() });
    await page.goto("./");
    await appStarted(page);
    await signInToGithub(page, FAKE_TOKEN);
    const dialog = await createWithRepository(page, {
      route: "blank",
      name: "f413-blank",
      submit: false,
    });
    await expect(ownerField(dialog)).toHaveValue(FAKE_LOGIN);
    await expect(repoNameField(dialog)).toHaveValue("f413-blank");
    await expect(dialog.getByLabel("Private")).toBeChecked();
    await dialog.getByRole("button", { name: "Create project" }).click();
    await dialog.waitFor({ state: "hidden" });

    const posts = log.writes.filter((w) => w.method === "POST");
    expect(posts).toHaveLength(1);
    expect(posts[0]?.path).toBe("/user/repos");
    expect(posts[0]?.body).toEqual({
      name: "f413-blank",
      private: true,
      auto_init: true,
    });
    expect(JSON.stringify(posts[0]?.body)).not.toContain("hash_algorithm");
    expect(log.unexpected).toEqual([]);

    // Commit and push opens by itself on the direct option
    const push = pushDialog(page);
    await push.waitFor();
    await expect(directOption(page)).toBeChecked();
    await expect(newBranchOption(page)).not.toBeChecked();
    await expect(push.getByLabel("Commit message")).toHaveValue(
      "Create f413-blank with nf-builder",
    );
    await expect(
      push.getByRole("button", { name: "Commit and push" }),
    ).toBeEnabled();
    await pushAsOpened(page);
    await expect(githubControl(page)).toHaveAccessibleName(
      "GitHub, up to date",
    );

    const created = log.created[0];
    expect(created?.repo).toBe(`${FAKE_LOGIN}/f413-blank`);
    expect(created?.private).toBe(true);
    const remote = created?.remote;
    const head = remote?.headOf("main") as string;
    expect(remote?.parentsOf(head)).toEqual([remote?.initialCommit]);
    expect(remote?.messageOf(head)).toBe("Create f413-blank with nf-builder");
    // docs publishing is on by default
    expect(remote?.treeOf(head).has(".github/workflows/docs.yml")).toBe(true);
    const [project] = await projectsOf(page);
    expect(project?.source).toEqual({
      kind: "github",
      repo: `${FAKE_LOGIN}/f413-blank`,
      ref: "main",
      sha: head,
      pushed: true,
    });
  });

  test("F-413 step 2 UX-60 IO-16: From a template does the same; the template's README.md shows as modified and replaces GitHub's starting README on the first push", async ({
    page,
  }) => {
    const log = await mockGithub(page, [], {}, { tokens: tokens() });
    await page.goto("./");
    await appStarted(page);
    await signInToGithub(page, FAKE_TOKEN);
    const dialog = await createWithRepository(page, {
      route: "template",
      name: "f413-template",
      publishDocs: false,
    });
    await dialog.waitFor({ state: "hidden" });
    const push = pushDialog(page);
    await push.waitFor();
    await expect(directOption(page)).toBeChecked();
    await expect(push).toContainText("Modified (1)");
    await expect(push).toContainText("Added (");
    await expect(push).toContainText("README.md");
    expect(log.created).toHaveLength(1);
    const remote = log.created[0]?.remote;
    const starting = remote?.treeOf(remote.initialCommit).get("README.md");
    expect(remote?.blobText(starting?.sha ?? "")).toBe("# f413-template\n");

    await pushAsOpened(page);
    await expect(githubControl(page)).toHaveAccessibleName(
      "GitHub, up to date",
    );
    const head = remote?.headOf("main") as string;
    expect(remote?.parentsOf(head)).toEqual([remote?.initialCommit]);
    const tree = remote?.treeOf(head);
    const mine = await readFile(page, "README.md");
    expect(mine).not.toBeNull();
    expect(mine).not.toBe("# f413-template\n");
    expect(remote?.blobText(tree?.get("README.md")?.sha ?? "")).toBe(mine);
    expect(tree?.has("main.nf")).toBe(true);
    await expect(saveState(page)).toContainText("Saved");
  });

  test("F-413 step 3 IO-22 QA-33: a name that exists, a token that may not create repositories and an organisation it can't use each keep the dialog open with the message on the field, and create nothing", async ({
    page,
  }) => {
    let refuse = false;
    const log = await mockGithub(
      page,
      [repoFromFiles(`${FAKE_LOGIN}/taken`, "c".repeat(40), [])],
      {
        api: (key, method) =>
          refuse && method === "POST" && key === "/user/repos"
            ? {
                status: 403,
                headers: { "content-type": "application/json" },
                body: JSON.stringify({
                  message: "Resource not accessible by personal access token",
                }),
              }
            : undefined,
      },
      { tokens: tokens(), orgs: { "some-org": ["someone-else"] } },
    );
    await page.goto("./");
    await appStarted(page);
    await signInToGithub(page, FAKE_TOKEN);
    const before = (await projectsOf(page)).length;
    const dialog = await createWithRepository(page, {
      route: "blank",
      name: "taken",
    });

    // (a) the name exists
    await expect(repoNameField(dialog)).toHaveAttribute("aria-invalid", "true");
    await expect(dialog).toContainText(
      `${FAKE_LOGIN}/taken already exists on GitHub. Choose another repository name. Nothing was created.`,
    );
    await expect(dialog).toBeVisible();
    expect(log.writes.filter((w) => w.method === "POST")).toHaveLength(1);

    // (b) the token may not create repositories
    refuse = true;
    await repoNameField(dialog).fill("fresh");
    await dialog.getByRole("button", { name: "Create project" }).click();
    await expect(ownerField(dialog)).toHaveAttribute("aria-invalid", "true");
    await expect(dialog).toContainText("Repository creation: Read and write");
    await expect(dialog).toContainText("Nothing was created.");
    await expect(dialog).toBeVisible();
    refuse = false;

    // (c) an organisation the token can't use
    await ownerField(dialog).fill("some-org");
    await dialog.getByRole("button", { name: "Create project" }).click();
    await expect(ownerField(dialog)).toHaveAttribute("aria-invalid", "true");
    await expect(dialog).toContainText(
      "Couldn't create a repository in some-org.",
    );
    await expect(dialog).toBeVisible();

    expect(log.created).toEqual([]);
    expect(await projectsOf(page)).toHaveLength(before);
    expect(log.writes.map((w) => w.path)).toEqual([
      "/user/repos",
      "/user/repos",
      "/orgs/some-org/repos",
    ]);
    expect(log.api.some((k) => k.includes(FAKE_TOKEN))).toBe(false);
  });

  test("F-413 step 4 UX-60: signed out, Create a GitHub repository is unavailable and offers Sign in to GitHub…", async ({
    page,
  }) => {
    await mockGithub(page, [], {}, { tokens: tokens() });
    await page.goto("./");
    await appStarted(page);
    const dialog = await openNewProjectDialog(page);
    await expect(createRepoOption(dialog)).toBeDisabled();
    await expect(dialog).toContainText(
      "Sign in to GitHub to create a repository.",
    );
    await dialog.getByRole("button", { name: "Sign in to GitHub…" }).click();
    await expect(accountDialog(page)).toBeVisible();
    await accountDialog(page)
      .getByLabel("Personal access token")
      .fill(FAKE_TOKEN);
    await accountDialog(page)
      .getByRole("button", { name: "Sign in", exact: true })
      .click();
    await accountDialog(page).getByText("Signed in as").waitFor();
    await accountDialog(page)
      .locator(".btn-primary", { hasText: "Close" })
      .click();
    await expect(createRepoOption(dialog)).toBeEnabled();
    await createRepoOption(dialog).check();
    await expect(ownerField(dialog)).toHaveValue(FAKE_LOGIN);
  });

  test("F-413 step 5 IO-15 UX-63: the account dialog asks for Contents, Workflows and Repository creation, and its token link opens GitHub's new-token page with them filled in", async ({
    page,
  }) => {
    await mockGithub(page, [], {}, { tokens: tokens() });
    await page.goto("./");
    await appStarted(page);
    await openAccountDialog(page);
    const dialog = accountDialog(page);
    await expect(dialog).toContainText(
      "Contents, Workflows and Repository creation: Read and write",
    );
    await expect(dialog).toContainText(
      "Repository creation is needed only to create new repositories",
    );
    await expect(dialog).not.toContainText("Administration");
    const link = dialog.getByRole("link", { name: "Create a token on GitHub" });
    await expect(link).toHaveAttribute("target", "_blank");
    const href = (await link.getAttribute("href")) ?? "";
    const url = new URL(href);
    expect(`${url.origin}${url.pathname}`).toBe(
      "https://github.com/settings/personal-access-tokens/new",
    );
    expect(url.searchParams.get("contents")).toBe("write");
    expect(url.searchParams.get("workflows")).toBe("write");
    expect(url.searchParams.get("repository_creation")).toBe("write");
    expect(url.searchParams.has("administration")).toBe(false);
  });
});
