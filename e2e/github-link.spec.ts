// F-725 (ADR 0137, IO-22, UX-63): a repository for a project that is already open, created from the GitHub page.

import { expect, type Page, test } from "@playwright/test";
import { createFakeRemote } from "../packages/sources/test/fixtures/github/fake-remote.ts";
import { expectNoAxeViolations } from "./a11y.ts";
import { canvasReady } from "./canvas.ts";
import { SCHEMES } from "./design.ts";
import {
  accountDialog,
  FAKE_LOGIN,
  FAKE_TOKEN,
  signInToGithub,
  tokens,
} from "./github-account.ts";
import {
  createRepositoryFromPage,
  ownerField,
  repoNameField,
} from "./github-create.ts";
import { type GithubLog, mockGithub, repoFromFiles } from "./github-mock.ts";
import {
  closeResult,
  directOption,
  githubControl,
  githubPage,
  githubPageReady,
  importLinked,
  PUSH_REPO,
  pushButton,
  pushRepo,
} from "./github-push.ts";
import {
  appStarted,
  confirmDelete,
  createProjectInUi,
  deleteDialog,
  expectNoProject,
  readFile,
  readStoredDatabase,
  reopenAfterReload,
  saveState,
  switcher,
  writeFiles,
} from "./projects.ts";
import { openPage } from "./rail.ts";
import { horizontalOverflow, resize, WIDE } from "./read-only.ts";
import { PREVIEW_ORIGIN } from "./urls.ts";

test.beforeEach(({ browserName: _b }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "mocked GitHub, Chromium");
});

interface StoredProject {
  name: string;
  source?: { kind: string; repo: string; ref: string | null };
}

const sourceOf = async (
  page: Page,
  name: string,
): Promise<StoredProject["source"]> => {
  const db = await readStoredDatabase(page);
  const projects = (db.stores.projects?.records ?? []) as StoredProject[];
  return projects.find((p) => p.name === name)?.source;
};

const posts = (log: GithubLog) =>
  log.writes.filter((w) => w.method === "POST" && w.path === "/user/repos");

const primary = (page: Page, name = "Create repository") =>
  githubPage(page).getByRole("button", { name, exact: true });

/** Signed in (unless `signedOut`), with a blank project on its GitHub page. */
async function openUnlinked(
  page: Page,
  name: string,
  o: { signedOut?: boolean; readme?: string | null } = {},
): Promise<void> {
  await page.goto("./");
  await appStarted(page);
  if (!o.signedOut) await signInToGithub(page, FAKE_TOKEN);
  await createProjectInUi(page, name);
  if (o.readme !== undefined) {
    if (o.readme !== null || (await readFile(page, "README.md")) !== null)
      await writeFiles(page, [{ path: "README.md", text: o.readme }]);
    await expect(saveState(page)).toContainText("Saved");
  }
  await openPage(page, /^GitHub/);
  await expect(githubPage(page)).toContainText("Put this project on GitHub");
}

const asksBeforeLeaving = (page: Page): Promise<boolean> =>
  page.evaluate(() => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });

test("F-725 step 1 UX-63 IO-22 IO-17: a project started blank is linked to a new repository from the GitHub page, then pushed", async ({
  page,
}) => {
  const log = await mockGithub(page, [], {}, { tokens: tokens() });
  await openUnlinked(page, "f725-linked", { readme: "# mine\n" });
  const view = githubPage(page);
  await expect(ownerField(view)).toHaveValue(FAKE_LOGIN);
  await expect(repoNameField(view)).toHaveValue("f725-linked");
  await expect(view.getByLabel("Private")).toBeChecked();
  const undo = page.getByRole("button", { name: /^Undo/ });
  const undoable = await undo.isEnabled();
  await createRepositoryFromPage(page);

  await githubPageReady(page);
  await expect(page.locator("#page-title")).toBeFocused();
  expect(posts(log).map((w) => w.body)).toEqual([
    { name: "f725-linked", private: true, auto_init: true },
  ]);
  await expect(view).toContainText("Modified (1)");
  await expect(view).toContainText("Added (");
  await expect(view).not.toContainText("Deleted (");
  await expect(directOption(page)).toBeChecked();
  await expect(view.getByLabel("Commit message")).toHaveValue(
    "Create f725-linked with nf-builder",
  );
  expect(await undo.isEnabled()).toBe(undoable);
  await expect(
    page.getByText(
      `Created ${FAKE_LOGIN}/f725-linked and linked f725-linked to it.`,
    ),
  ).toBeVisible();
  expect(await sourceOf(page, "f725-linked")).toMatchObject({
    kind: "github",
    repo: `${FAKE_LOGIN}/f725-linked`,
    ref: null,
  });

  await pushButton(page).click();
  await expect(view).toContainText("Pushed to main.");
  await closeResult(page);
  await expect(githubControl(page)).toHaveAccessibleName("GitHub, up to date");
  const remote = log.created[0]?.remote;
  const tree = remote?.treeOf(remote.headOf("main") as string);
  expect(remote?.blobText(tree?.get("README.md")?.sha ?? "")).toBe("# mine\n");
  expect(tree?.has("main.nf")).toBe(true);
  expect(log.unexpected).toEqual([]);
});

test("F-725 step 1 IO-16: without a README, GitHub's shows as deleted and the first push removes it", async ({
  page,
}) => {
  const log = await mockGithub(page, [], {}, { tokens: tokens() });
  await openUnlinked(page, "f725-bare", { readme: null });
  await createRepositoryFromPage(page);
  await githubPageReady(page);
  const view = githubPage(page);
  await expect(view).toContainText("Deleted (1)");
  await expect(view).toContainText("README.md");
  await pushButton(page).click();
  await expect(view).toContainText("Pushed to main.");
  const remote = log.created[0]?.remote;
  const tree = remote?.treeOf(remote.headOf("main") as string);
  expect(tree?.has("README.md")).toBe(false);
  expect(tree?.has("main.nf")).toBe(true);
});

test("F-725 step 2 IO-22 QA-33: a taken name and a refused token keep the form open, say what to do, and link nothing", async ({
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
    { tokens: tokens() },
  );
  await openUnlinked(page, "taken");
  const view = githubPage(page);
  // a held Enter sends the form once
  await repoNameField(view).focus();
  for (let i = 0; i < 10; i++) {
    await page.keyboard.down("Enter");
    await page.waitForTimeout(100);
  }
  await page.keyboard.up("Enter");
  await expect(view).toContainText(
    `${FAKE_LOGIN}/taken already exists on GitHub. Choose another repository name. Nothing was created.`,
  );
  await expect(repoNameField(view)).toHaveAttribute("aria-invalid", "true");
  await expect(repoNameField(view)).toBeFocused();
  expect(posts(log)).toHaveLength(1);

  refuse = true;
  await createRepositoryFromPage(page, { name: "fresh" });
  await expect(ownerField(view)).toHaveAttribute("aria-invalid", "true");
  await expect(view).toContainText("Repository creation: Read and write");
  await expect(view).toContainText("Nothing was created.");
  refuse = false;
  expect(await sourceOf(page, "taken")).toBeUndefined();
  expect(log.created).toEqual([]);
  expect(log.api.some((k) => k.includes(FAKE_TOKEN))).toBe(false);

  await createRepositoryFromPage(page, { name: "free" });
  await githubPageReady(page);
  expect((await sourceOf(page, "taken"))?.repo).toBe(`${FAKE_LOGIN}/free`);
});

test("F-725 step 3 IO-22: when GitHub's answer can't be read, Link this project links it without creating a second one", async ({
  page,
}) => {
  let fail = 1;
  const log = await mockGithub(
    page,
    [],
    {
      api: (key) => {
        if (fail > 0 && key.endsWith("/git/ref/heads/main")) {
          fail--;
          return { status: 500, body: "{}" };
        }
        return undefined;
      },
    },
    { tokens: tokens() },
  );
  await openUnlinked(page, "f725-later");
  expect(await asksBeforeLeaving(page)).toBe(false);
  await createRepositoryFromPage(page);
  const view = githubPage(page);
  await expect(view.getByRole("alert")).toContainText(
    `Created ${FAKE_LOGIN}/f725-later on GitHub, but couldn't read it yet. Choose Link this project to try again.`,
  );
  await expect(view.getByRole("status").last()).toHaveText(
    `Created ${FAKE_LOGIN}/f725-later on GitHub. This project isn't linked to it yet.`,
  );
  await expect(repoNameField(view)).not.toBeEditable();
  expect(await asksBeforeLeaving(page)).toBe(true);
  await primary(page, "Link this project").click();
  await githubPageReady(page);
  expect(posts(log)).toHaveLength(1);
  expect((await sourceOf(page, "f725-later"))?.kind).toBe("github");
});

test("F-725 IO-22: a network failure creates nothing and the form can be sent again", async ({
  page,
}) => {
  let drop = 1;
  const log = await mockGithub(
    page,
    [],
    {
      api: (key, method) => {
        if (drop > 0 && method === "POST" && key === "/user/repos") {
          drop--;
          return { status: 0, abort: true };
        }
        return undefined;
      },
    },
    { tokens: tokens() },
  );
  await openUnlinked(page, "f725-offline");
  await createRepositoryFromPage(page);
  const view = githubPage(page);
  await expect(view.getByRole("alert")).toContainText("Couldn't reach GitHub");
  await expect(view.getByRole("alert")).toContainText("Nothing was created.");
  expect(log.created).toEqual([]);
  await createRepositoryFromPage(page);
  await githubPageReady(page);
  expect(log.created).toHaveLength(1);
});

test("F-725 UX-63: creating goes on after leaving the page and opening another project, and can't be started twice", async ({
  page,
}) => {
  const log = await mockGithub(page, [], {}, { tokens: tokens() });
  await openUnlinked(page, "f725-a");
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let asked = 0;
  await page.route("https://api.github.com/user/repos", async (route) => {
    asked++;
    await gate;
    await route.fallback();
  });
  await createRepositoryFromPage(page);
  const busy = primary(page, "Creating…");
  await expect(busy).toHaveAttribute("aria-disabled", "true");
  await expect(busy).toBeFocused();
  await page.keyboard.press("Enter");
  await busy.click({ force: true });
  expect(await asksBeforeLeaving(page)).toBe(true);

  await createProjectInUi(page, "f725-b");
  await openPage(page, /^GitHub/);
  const view = githubPage(page);
  await expect(repoNameField(view)).toHaveValue("f725-b");
  await expect(repoNameField(view)).toBeEditable();
  await expect(primary(page)).not.toHaveAttribute("aria-disabled");
  release();
  await expect(
    page.getByText(`Created ${FAKE_LOGIN}/f725-a and linked f725-a to it.`),
  ).toBeVisible();
  await expect(primary(page)).toBeVisible();
  expect(asked).toBe(1);
  expect(posts(log)).toHaveLength(1);
  expect((await sourceOf(page, "f725-a"))?.kind).toBe("github");
  expect(await sourceOf(page, "f725-b")).toBeUndefined();
});

test("F-725 UX-63: signed out it offers Sign in to GitHub…, then the form with the login as Owner", async ({
  page,
}) => {
  await mockGithub(page, [], {}, { tokens: tokens() });
  await openUnlinked(page, "f725-out", { signedOut: true });
  const view = githubPage(page);
  await expect(view).toContainText("Sign in to GitHub to create a repository.");
  await expect(view.getByRole("textbox")).toHaveCount(0);
  await view.getByRole("button", { name: "Sign in to GitHub…" }).click();
  const dialog = accountDialog(page);
  await dialog.getByLabel("Personal access token").fill(FAKE_TOKEN);
  await dialog.getByRole("button", { name: "Sign in", exact: true }).click();
  await dialog.getByText("Signed in as").waitFor();
  await dialog.locator(".btn-primary", { hasText: "Close" }).click();
  await dialog.waitFor({ state: "hidden" });
  await expect(page.locator("#page-title")).toBeFocused();
  await expect(ownerField(view)).toHaveValue(FAKE_LOGIN);
  await expect(primary(page)).toBeVisible();
});

/** A stand-in for a Studio's proxy: GET /user, creating a repository, and then that repository. */
async function studio(page: Page) {
  const seen: { path: string; authorization: string | null }[] = [];
  let remote: ReturnType<typeof createFakeRemote> | undefined;
  // the fake remote lists no tree, as in `mockGithub`
  let tree: unknown;
  await page.route("**/nf-builder-runtime.json", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ github: { proxy: "/github/", token: true } }),
    }),
  );
  await page.route(`${PREVIEW_ORIGIN}/github/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/github\/api/, "");
    seen.push({
      path: `${request.method()} ${path}`,
      authorization: await request.headerValue("authorization"),
    });
    const json = (status: number, body: unknown) =>
      route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    if (path === "/user") return json(200, { login: "studio-user" });
    if (path === "/user/repos") {
      const { name } = request.postDataJSON() as { name: string };
      const readme = `# ${name}\n`;
      remote = createFakeRemote({
        repo: `studio-user/${name}`,
        files: { "README.md": { text: readme } },
      });
      tree = repoFromFiles(`studio-user/${name}`, remote.initialCommit, [
        { path: "README.md", bytes: Buffer.from(readme) },
      ]).tree;
      return json(201, {
        name,
        full_name: `studio-user/${name}`,
        private: true,
        default_branch: "main",
        owner: { login: "studio-user" },
        html_url: `https://github.com/studio-user/${name}`,
      });
    }
    if (remote === undefined) return json(404, { message: "Not Found" });
    if (path.startsWith(`/repos/studio-user/`) && path.includes("/git/trees/"))
      return json(200, tree);
    const answer = remote.handle({
      method: request.method(),
      path: `${path}${url.search}`,
      headers: {},
      body: request.postDataJSON() ?? undefined,
    });
    return json(answer.status, answer.body);
  });
  return seen;
}

test("F-725 IO-19: in a Studio it goes through the proxy, with Owner from GET /user and no Authorization header", async ({
  page,
}) => {
  const hits: string[] = [];
  page.on("request", (r) => {
    if (r.url().startsWith("https://api.github.com/")) hits.push(r.url());
  });
  const seen = await studio(page);
  await openUnlinked(page, "f725-studio", { signedOut: true });
  await expect(ownerField(githubPage(page))).toHaveValue("studio-user");
  await createRepositoryFromPage(page);
  await githubPageReady(page);
  expect(seen.filter((s) => s.path === "POST /user/repos")).toHaveLength(1);
  expect(seen.filter((s) => s.authorization !== null)).toEqual([]);
  expect(hits).toEqual([]);
  expect((await sourceOf(page, "f725-studio"))?.repo).toBe(
    "studio-user/f725-studio",
  );
});

test("F-725 UX-63: a GitHub import whose repository is gone isn't offered the form", async ({
  page,
}) => {
  let gone = false;
  await mockGithub(
    page,
    [pushRepo()],
    {
      api: (key) =>
        gone && key.startsWith(`/repos/${PUSH_REPO}`)
          ? {
              status: 404,
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ message: "Not Found" }),
            }
          : undefined,
    },
    { tokens: tokens() },
  );
  await page.goto("./");
  await appStarted(page);
  await signInToGithub(page, FAKE_TOKEN);
  await importLinked(page);
  gone = true;
  await openPage(page, /^GitHub/);
  await expect(githubPage(page).locator(".page-path")).toHaveText(PUSH_REPO);
  await expect(githubPage(page)).not.toContainText(
    "Put this project on GitHub",
  );
  await expect(primary(page)).toHaveCount(0);
});

test("F-725 UX-01 at 1440, 1200 and 1024 px, and at 1200 by 480: nothing overflows and the button can be reached", async ({
  page,
}) => {
  await mockGithub(
    page,
    [],
    {
      api: (key) =>
        key.endsWith("/git/ref/heads/main")
          ? { status: 500, body: "{}" }
          : undefined,
    },
    { tokens: tokens() },
  );
  await openUnlinked(
    page,
    "a-project-with-a-rather-long-name-for-its-repository",
  );
  for (const size of [
    { width: 1440, height: 900 },
    { width: 1200, height: 800 },
    { width: 1024, height: 768 },
    { width: 1200, height: 480 },
  ]) {
    await resize(page, size);
    expect(await horizontalOverflow(page), `${size.width}`).toBe(0);
    await primary(page).scrollIntoViewIfNeeded();
    await expect(primary(page)).toBeInViewport({ ratio: 1 });
  }

  // the longest name GitHub takes, in the status and the alert
  await resize(page, { width: 1024, height: 768 });
  await createRepositoryFromPage(page, { name: "a".repeat(100) });
  await expect(githubPage(page).getByRole("alert")).toContainText(
    "couldn't read it yet",
  );
  expect(await horizontalOverflow(page)).toBe(0);
  // nor inside the page: nothing scrolls or spills sideways
  expect(
    await primary(page, "Link this project").evaluate((button) => {
      const wide: string[] = [];
      for (let el = button.parentElement; el; el = el.parentElement)
        if (el.scrollWidth > el.clientWidth) wide.push(el.className);
      return wide;
    }),
  ).toEqual([]);
});

/** A second tab of the same context, signed in, with `name` open on its GitHub page and still showing the form. */
async function secondTab(page: Page, name: string) {
  const second = await page.context().newPage();
  const log = await mockGithub(second, [], {}, { tokens: tokens() });
  await second.goto("./");
  await appStarted(second);
  await signInToGithub(second, FAKE_TOKEN);
  await reopenAfterReload(second, name);
  // a project still opening shows Workflow when it arrives, so wait for it before leaving
  await canvasReady(second);
  await openPage(second, /^GitHub/);
  await expect(primary(second)).toBeVisible();
  return { second, log };
}

async function deleteProject(page: Page): Promise<void> {
  await switcher(page).click();
  await page.getByRole("button", { name: "Delete project…" }).click();
  await confirmDelete(deleteDialog(page));
  await expectNoProject(page);
}

/** The focus stays in the form, not on the body. */
const focusInForm = (page: Page): Promise<boolean> =>
  page.evaluate(
    () => document.activeElement?.closest(".github-create") !== null,
  );

test("F-725 IO-22: a project linked in another tab gets no second repository, and the stale tab changes nothing", async ({
  page,
}) => {
  const log = await mockGithub(page, [], {}, { tokens: tokens() });
  const name = "f725-tabs-linked";
  await openUnlinked(page, name, { readme: "# before\n" });
  const { second, log: otherLog } = await secondTab(page, name);

  // the two tabs' files now differ
  await writeFiles(page, [{ path: "README.md", text: "# from tab A\n" }]);
  await expect(saveState(page)).toContainText("Saved");
  await createRepositoryFromPage(page);
  await githubPageReady(page);
  await pushButton(page).click();
  await expect(githubPage(page)).toContainText("Pushed to main.");

  await createRepositoryFromPage(second);
  const view = githubPage(second);
  await expect(view.getByRole("alert")).toHaveText(
    `${name} was linked to GitHub in another tab. Nothing was created. Reload this page to see it.`,
  );
  expect(await focusInForm(second)).toBe(true);
  await expect(view).toContainText("Not linked");
  await expect(view.getByLabel("Commit message")).toHaveCount(0);
  expect(posts(otherLog)).toEqual([]);
  expect(otherLog.writes).toEqual([]);
  const remote = log.created[0]?.remote;
  const tree = remote?.treeOf(remote.headOf("main") as string);
  expect(remote?.blobText(tree?.get("README.md")?.sha ?? "")).toBe(
    "# from tab A\n",
  );

  await second.reload();
  await appStarted(second);
  await reopenAfterReload(second, name);
  // a project still opening shows Workflow when it arrives, so wait for it before leaving
  await canvasReady(second);
  await openPage(second, /^GitHub/);
  await expect(githubPage(second).locator(".page-path")).toHaveText(
    `${FAKE_LOGIN}/${name}`,
  );
});

test("F-725 IO-22: a project deleted in another tab gets no repository, and stays open in the stale one", async ({
  page,
}) => {
  await mockGithub(page, [], {}, { tokens: tokens() });
  const name = "f725-tabs-deleted";
  await openUnlinked(page, name);
  const { second, log } = await secondTab(page, name);
  await deleteProject(page);
  await createRepositoryFromPage(second);
  await expect(githubPage(second).getByRole("alert")).toHaveText(
    `${name} was deleted in another tab. Nothing was created.`,
  );
  await expect(primary(second)).toBeVisible();
  expect(posts(log)).toEqual([]);
});

test("F-725 IO-22: a project deleted in another tab while its repository is created keeps the stale tab's edits", async ({
  page,
}) => {
  await mockGithub(page, [], {}, { tokens: tokens() });
  const name = "f725-tabs-late";
  await openUnlinked(page, name);
  const { second, log } = await secondTab(page, name);
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let asked = 0;
  await second.route("https://api.github.com/user/repos", async (route) => {
    asked++;
    await gate;
    await route.fallback();
  });
  await createRepositoryFromPage(second);
  await expect.poll(() => asked).toBe(1);
  await deleteProject(page);
  await writeFiles(second, [{ path: "README.md", text: "# kept\n" }]);
  release();
  await expect(githubPage(second).getByRole("alert")).toHaveText(
    `Created ${FAKE_LOGIN}/${name} on GitHub, but ${name} was deleted before it could be linked.`,
  );
  expect(posts(log)).toHaveLength(1);
  expect(await readFile(second, "README.md")).toBe("# kept\n");
  await expect(switcher(second)).toContainText(name);
  await expect(primary(second)).toBeVisible();
  // nothing left that closing the tab would lose track of, besides the edit itself
  await expect(
    githubPage(second).getByRole("button", { name: "Use another repository" }),
  ).toHaveCount(0);
});

for (const scheme of SCHEMES)
  test(`F-725 QA-10 QA-14 in ${scheme}: axe signed out, ready, with a problem, and created but not linked`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await resize(page, WIDE);
    let fail = true;
    await mockGithub(
      page,
      [repoFromFiles(`${FAKE_LOGIN}/axe`, "c".repeat(40), [])],
      {
        api: (key) =>
          fail && key.endsWith("/git/ref/heads/main")
            ? { status: 500, body: "{}" }
            : undefined,
      },
      { tokens: tokens() },
    );
    await openUnlinked(page, "axe", { signedOut: true });
    await expectNoAxeViolations(page, "the unlinked page signed out");
    await openPage(page, "Workflow");
    await signInToGithub(page, FAKE_TOKEN);
    await openPage(page, /^GitHub/);
    await expectNoAxeViolations(page, "the form");
    await createRepositoryFromPage(page);
    await expect(githubPage(page)).toContainText("already exists on GitHub");
    await expectNoAxeViolations(page, "the form with a problem");
    await createRepositoryFromPage(page, { name: "axe-2" });
    await expect(primary(page, "Link this project")).toBeVisible();
    await expectNoAxeViolations(page, "created but not linked");
    fail = false;
  });
