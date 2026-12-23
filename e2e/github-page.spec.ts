// F-722: the GitHub page (UX-63, IO-17, IO-18, ADR 0131): the changes beside a side-by-side diff, the commit form, and a
// push and a draft that outlive the page.
import { expect, type Locator, type Page, test } from "@playwright/test";
import { expectNoAxeViolations } from "./a11y.ts";
import { VISUAL_TAG } from "./browsers.ts";
import { monacoChunks } from "./code-view.ts";
import { baselineCollector, grantPersistence, SCHEMES } from "./design.ts";
import {
  accountDialog,
  FAKE_TOKEN,
  signInToGithub,
  tokens,
} from "./github-account.ts";
import { type GithubLog, mockGithub } from "./github-mock.ts";
import {
  closeResult,
  directOption,
  githubControl,
  githubPage,
  githubPageReady,
  importLinked,
  newBranchOption,
  openGithubPage,
  pushButton,
  pushRepo,
  pushWith,
} from "./github-push.ts";
import { applyThroughStore } from "./history.ts";
import {
  appStarted,
  createProjectInUi,
  openProjectFromSwitcher,
  readStoredDatabase,
  saveState,
  switcher,
  writeFiles,
} from "./projects.ts";
import { openPage, rail } from "./rail.ts";
import { horizontalOverflow, resize, WIDE } from "./read-only.ts";

test.beforeEach(({ browserName: _b }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "mocked GitHub, Chromium");
});

type Writes = Parameters<typeof writeFiles>[1];

/** Modifies main.nf, adds added.md and deletes docs/usage.md. */
const THREE_CHANGES: Writes = [
  { path: "main.nf", text: "// edited here\n" },
  { path: "added.md", text: "brand new\n" },
  { path: "docs/usage.md", text: null },
];

/** Signs in (unless `signedOut`), imports the repository and closes the report: its project is open on Workflow. */
async function openLinked(
  page: Page,
  o: { signedOut?: boolean } = {},
): Promise<void> {
  await page.goto("./");
  await appStarted(page);
  if (!o.signedOut) await signInToGithub(page, FAKE_TOKEN);
  await importLinked(page);
}

async function edit(page: Page, files: Writes = THREE_CHANGES): Promise<void> {
  await writeFiles(page, files);
  await expect(saveState(page)).toContainText("Saved");
}

const title = (page: Page): Locator => page.locator("#page-title");
const badgeOf = (page: Page): Locator =>
  githubPage(page).locator(".page-bar .badge");
const railCount = (page: Page): Locator =>
  githubControl(page).locator(".rail-count");
const toasts = (page: Page): Locator => page.locator("[data-toast]");
const file = (page: Page, name: string): Locator =>
  githubPage(page).getByRole("button", { name, exact: true });
const message = (page: Page): Locator =>
  githubPage(page).getByLabel("Commit message");
const description = (page: Page): Locator =>
  githubPage(page).getByLabel("Extended description");
const branchName = (page: Page): Locator =>
  githubPage(page).getByLabel("Branch name");
const alertOf = (page: Page): Locator => githubPage(page).getByRole("alert");

const sides = (page: Page) => ({
  left: githubPage(page).locator(".original-in-monaco-diff-editor"),
  right: githubPage(page).locator(".modified-in-monaco-diff-editor"),
});

/** The diff of the chosen file has loaded and shows `text` on the right. */
const diffShows = (page: Page, text: string): Promise<void> =>
  expect(
    sides(page).right.locator(".view-lines[role=presentation]"),
  ).toContainText(text);

/** Holds every `POST git/blobs` until `release`; `fail` then aborts them as a network error does. */
async function holdBlobs(page: Page) {
  let open!: (fail: boolean) => void;
  const gate = new Promise<boolean>((resolve) => {
    open = resolve;
  });
  await page.route(
    "https://api.github.com/repos/o/n/git/blobs",
    async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      if (await gate) return route.abort("failed");
      return route.fallback();
    },
  );
  return { release: () => open(false), fail: () => open(true) };
}

const writesTo = (log: GithubLog, suffix: string) =>
  log.writes.filter((w) => w.path.endsWith(suffix));

interface Stored {
  name: string;
  source?: { ref: string | null; sha: string; pushed?: boolean };
}
const storedProjects = async (page: Page): Promise<Stored[]> =>
  ((await readStoredDatabase(page)).stores.projects?.records ?? []) as Stored[];

test("F-722 step 1 UX-63 ADR-0131: the rail counts the changes and the page lists them as Added, Modified and Deleted", async ({
  page,
}) => {
  await mockGithub(page, [pushRepo()], {}, { tokens: tokens() });
  await openLinked(page);
  await edit(page, [
    { path: "main.nf", text: "// edited here\n" },
    { path: "docs/usage.md", text: null },
  ]);
  // an edit made in the app, so that there is something to undo
  await openPage(page, /^Config/);
  await page.getByRole("button", { name: "Create nextflow.config" }).click();
  await expect(githubControl(page)).toHaveAccessibleName(
    "GitHub, 3 changes to push",
  );
  await expect(railCount(page)).toHaveText("3");

  await githubControl(page).click();
  await githubPageReady(page);
  await expect(githubControl(page)).toHaveAttribute("aria-current", "page");
  await expect(title(page)).toHaveText("GitHub");
  await expect(title(page)).toBeFocused();
  await expect(badgeOf(page)).toHaveText("3 changes to push");
  for (const name of ["Added (1)", "Modified (1)", "Deleted (1)"])
    await expect(githubPage(page).getByRole("heading", { name })).toBeVisible();
  await expect(message(page)).toHaveValue("Update 3 files");
  await expect(pushButton(page)).toHaveText("Commit and push 3 files");

  await page.getByRole("banner").getByRole("button", { name: /^Undo/ }).click();
  // undo stays on the page, which has what is left
  await expect(badgeOf(page)).toHaveText("2 changes to push");
  await expect(railCount(page)).toHaveText("2");
  await expect(
    githubPage(page).getByRole("heading", { name: /^Added/ }),
  ).toHaveCount(0);
  await expect(message(page)).toHaveValue("Update 2 files");
  await expect(pushButton(page)).toHaveText("Commit and push 2 files");
});

test("F-722 step 2 UX-63: choosing a file shows its diff and keeps the commit message, also after leaving the page", async ({
  page,
}) => {
  await mockGithub(page, [pushRepo()], {}, { tokens: tokens() });
  await openLinked(page);
  await edit(page);
  await openGithubPage(page);
  await message(page).fill("My subject");
  await description(page).fill("Because of this.\nAnd that.");
  await newBranchOption(page).check();
  await branchName(page).fill("my/branch");
  const draft = async () => {
    await expect(message(page)).toHaveValue("My subject");
    await expect(description(page)).toHaveValue("Because of this.\nAnd that.");
    await expect(newBranchOption(page)).toBeChecked();
    await expect(branchName(page)).toHaveValue("my/branch");
  };

  await file(page, "main.nf").click();
  await expect(file(page, "main.nf")).toBeFocused();
  await expect(file(page, "main.nf")).toHaveAttribute("aria-current", "true");
  await diffShows(page, "// edited here");
  await draft();

  await openPage(page, "Workflow");
  await openGithubPage(page);
  await draft();
  await expect(file(page, "main.nf")).toHaveAttribute("aria-current", "true");

  await createProjectInUi(page, "Other");
  await openProjectFromSwitcher(page, "n");
  await expect(switcher(page)).toContainText("n");
  await openGithubPage(page);
  await draft();
});

test("F-722 step 2 UX-63: undo and redo on the page reload the diff, the list and the count", async ({
  page,
}) => {
  await mockGithub(page, [pushRepo()], {}, { tokens: tokens() });
  await openLinked(page);
  // through the store, so that each edit is an undo step
  for (const text of ["// first edit\n", "// second edit\n"]) {
    await applyThroughStore(page, {
      kind: "replaceFileText",
      path: "main.nf",
      text,
    });
    await expect(saveState(page)).toContainText("Saved");
  }
  await openGithubPage(page);
  await diffShows(page, "// second edit");
  const press = (name: RegExp) =>
    page.getByRole("banner").getByRole("button", { name }).click();
  const modified = githubPage(page).getByRole("heading", {
    name: "Modified (1)",
  });

  await press(/^Undo/);
  await diffShows(page, "// first edit");
  await expect(modified).toBeVisible();
  await expect(railCount(page)).toHaveText("1");
  await expect(githubControl(page)).toHaveAttribute("aria-current", "page");

  // the only edit left: the file is no change any more
  await press(/^Undo/);
  await expect(githubPage(page)).toContainText("No changes to push");
  await expect(modified).toHaveCount(0);
  await expect(railCount(page)).toHaveCount(0);

  await press(/^Redo/);
  await diffShows(page, "// first edit");
  await press(/^Redo/);
  await diffShows(page, "// second edit");
  await expect(modified).toBeVisible();
  await expect(railCount(page)).toHaveText("1");
});

for (const width of [1440, 1200, 1024])
  test(`F-722 step 2 UX-63: the diff is side by side at ${width} px`, async ({
    page,
  }) => {
    await mockGithub(page, [pushRepo()], {}, { tokens: tokens() });
    await openLinked(page);
    await edit(page);
    await resize(page, { width, height: 800 });
    await openGithubPage(page);
    await file(page, "main.nf").click();
    await diffShows(page, "// edited here");
    const { left, right } = sides(page);
    const boxes = {
      left: await left.boundingBox(),
      right: await right.boundingBox(),
      // each name sits over its side of the diff
      onGithub: await githubPage(page)
        .getByText("On GitHub", { exact: true })
        .boundingBox(),
      here: await githubPage(page)
        .getByText("In this project", { exact: true })
        .boundingBox(),
    };
    expect(boxes.left?.width ?? 0).toBeGreaterThanOrEqual(300);
    expect(boxes.right?.width ?? 0).toBeGreaterThanOrEqual(300);
    expect(
      Math.abs((boxes.onGithub?.x ?? 0) - (boxes.left?.x ?? 99)),
    ).toBeLessThanOrEqual(4);
    expect(
      Math.abs((boxes.here?.x ?? 0) - (boxes.right?.x ?? 99)),
    ).toBeLessThanOrEqual(12);
  });

test("F-722 step 2 QA-01: a project with no changes loads no Monaco on the GitHub page", async ({
  page,
}) => {
  const chunks = monacoChunks().map((f) => `/${f}`);
  const asked: string[] = [];
  page.on("request", (r) => {
    if (chunks.some((c) => r.url().endsWith(c))) asked.push(r.url());
  });
  await mockGithub(page, [pushRepo()], {}, { tokens: tokens() });
  await openLinked(page);
  await openGithubPage(page);
  await expect(githubPage(page)).toContainText("No changes to push");
  await expect(badgeOf(page)).toHaveText("Up to date");
  await expect(pushButton(page)).toHaveCount(0);
  await expect(message(page)).toHaveCount(0);
  expect(asked).toEqual([]);
});

test("F-722 step 3 IO-17: a push to the branch and one to a new branch both end up to date", async ({
  page,
}) => {
  const repo = pushRepo();
  await mockGithub(page, [repo], {}, { tokens: tokens() });
  await openLinked(page);
  await edit(page);
  await openGithubPage(page);
  await pushWith(page, "To main", { direct: true });
  await expect(githubPage(page)).toContainText("Pushed to main.");
  await expect(badgeOf(page)).toHaveText("Up to date");
  await expect(githubControl(page)).toHaveAccessibleName("GitHub, up to date");
  await expect(
    githubPage(page).getByRole("link", { name: "Start a pull request" }),
  ).toHaveCount(0);
  await expect(
    githubPage(page).getByRole("link", { name: "View commit" }),
  ).toBeFocused();
  expect(repo.remote.messageOf(repo.remote.headOf("main") as string)).toContain(
    "To main",
  );
  await closeResult(page);
  await expect(title(page)).toBeFocused();

  await edit(page, [{ path: "main.nf", text: "// again\n" }]);
  await newBranchOption(page).check();
  await branchName(page).fill("feature/side");
  await pushWith(page, "To a branch");
  await expect(githubPage(page)).toContainText(
    "Pushed to the new branch feature/side.",
  );
  await expect(badgeOf(page)).toHaveText("Up to date");
  await expect(
    githubPage(page).getByRole("link", { name: "Start a pull request" }),
  ).toBeFocused();
  expect(repo.remote.headOf("feature/side")).not.toBeNull();
});

test("F-722 step 3 IO-17: a push goes on after leaving the page, and can't be started twice", async ({
  page,
}) => {
  const repo = pushRepo();
  const log = await mockGithub(page, [repo], {}, { tokens: tokens() });
  await openLinked(page);
  await edit(page);
  await openGithubPage(page);
  const held = await holdBlobs(page);
  await pushWith(page, "Slow", { direct: true });
  const button = pushButton(page);
  await expect(githubPage(page)).toContainText(/Creating \d+ of 3 files…/);
  // it keeps the focus, but does nothing
  await expect(button).toBeFocused();
  await expect(button).toHaveAttribute("aria-disabled", "true");
  await button.click({ force: true });
  await page.keyboard.press("Enter");
  await expect(
    githubPage(page).getByRole("button", { name: "Check the branch again" }),
  ).toBeDisabled();
  await expect(message(page)).toBeDisabled();

  await openPage(page, "Workflow");
  await openPage(page, /^GitHub/);
  await expect(button).toHaveAttribute("aria-disabled", "true");
  await button.click({ force: true });
  await openPage(page, "Workflow");
  held.release();

  await expect(toasts(page)).toContainText(/Pushed .+ to main\./);
  await expect.poll(() => repo.remote.headOf("main")).not.toBe(repo.sha);
  expect(writesTo(log, "/git/commits")).toHaveLength(1);
  expect(writesTo(log, "/git/refs/heads/main")).toHaveLength(1);

  await openGithubPage(page);
  await expect(githubPage(page)).toContainText("Pushed to main.");
  await expect(
    githubPage(page).getByRole("link", { name: "View commit" }),
  ).toBeVisible();
  // the draft is dropped with the push that used it
  await edit(page, [{ path: "main.nf", text: "// again\n" }]);
  await expect(message(page)).toHaveValue("Update main.nf");
});

test("F-722 step 3 IO-18: a push goes on after opening another project", async ({
  page,
}) => {
  const repo = pushRepo();
  await mockGithub(page, [repo], {}, { tokens: tokens() });
  await openLinked(page);
  await edit(page);
  await openGithubPage(page);
  const held = await holdBlobs(page);
  await pushWith(page, "Slow", { direct: true });
  await expect(githubPage(page)).toContainText(/Creating \d+ of 3 files…/);
  await createProjectInUi(page, "Other");
  held.release();

  await expect(toasts(page)).toContainText("Pushed n to main.");
  const head = repo.remote.headOf("main") as string;
  expect(head).not.toBe(repo.sha);
  await expect
    .poll(async () => (await storedProjects(page)).map((p) => p.source?.sha))
    .toContain(head);
  const other = (await storedProjects(page)).find((p) => p.name === "Other");
  expect(other?.source?.sha).not.toBe(head);
  await openPage(page, /^GitHub/);
  await expect(githubPage(page)).not.toContainText("Pushed to main.");
  await expect(githubPage(page)).toContainText(
    "This project isn't linked to a GitHub repository.",
  );
});

test("F-722 step 4 IO-17: a taken name and a refused fast-forward go back to the branch name", async ({
  page,
}) => {
  const repo = pushRepo();
  await mockGithub(page, [repo], {}, { tokens: tokens() });
  await openLinked(page);
  await edit(page);
  await openGithubPage(page);

  repo.remote.addBranch("taken");
  await newBranchOption(page).check();
  await branchName(page).fill("taken");
  await pushWith(page, "Mine");
  await expect(alertOf(page)).toContainText("That branch already exists");
  await expect(branchName(page)).toBeFocused();
  await expect(branchName(page)).toHaveAttribute("aria-invalid", "true");
  await branchName(page).fill("mine");
  await expect(alertOf(page)).toHaveCount(0);
  await expect(message(page)).toHaveValue("Mine");
  await pushButton(page).click();
  await expect(githubPage(page)).toContainText(
    "Pushed to the new branch mine.",
  );

  await edit(page, [{ path: "main.nf", text: "// again\n" }]);
  await expect(directOption(page, "mine")).toBeChecked();
  repo.remote.moveBranch("mine");
  await pushWith(page, "Too late");
  await expect(alertOf(page)).toContainText("changed on GitHub while pushing");
  await expect(directOption(page, "mine")).toBeDisabled();
  await expect(newBranchOption(page)).toBeChecked();
  await expect(branchName(page)).toBeFocused();
  await expect(message(page)).toHaveValue("Too late");
  const name = await branchName(page).inputValue();
  await pushButton(page).click();
  await expect(githubPage(page)).toContainText(
    `Pushed to the new branch ${name}.`,
  );
});

test("F-722 step 4 UX-63: a failed check and a failed push each offer Retry, and it works", async ({
  page,
}) => {
  let offline = false;
  let drop = false;
  await mockGithub(
    page,
    [pushRepo()],
    {
      api(key, method) {
        if (offline && method === "GET" && key.includes("/git/"))
          return { status: 0, abort: true };
        if (drop && method === "POST" && key.endsWith("/git/commits")) {
          drop = false;
          return { status: 0, abort: true };
        }
        return undefined;
      },
    },
    { tokens: tokens() },
  );
  await openLinked(page);
  await edit(page);
  offline = true;
  await openGithubPage(page);
  const retry = alertOf(page).getByRole("button", { name: "Retry" });
  await expect(retry).toBeVisible();
  offline = false;
  await retry.click();
  await expect(alertOf(page)).toHaveCount(0);
  await expect(directOption(page)).toBeEnabled();

  drop = true;
  await pushWith(page, "Try", { direct: true });
  await expect(alertOf(page)).toContainText("Couldn't reach GitHub");
  await alertOf(page).getByRole("button", { name: "Retry" }).click();
  await expect(githubPage(page)).toContainText("Pushed to main.");
});

test("F-722 step 4: a push that fails while another page shows says so there and on return", async ({
  page,
}) => {
  await mockGithub(page, [pushRepo()], {}, { tokens: tokens() });
  await openLinked(page);
  await edit(page);
  await openGithubPage(page);
  const held = await holdBlobs(page);
  await pushWith(page, "Doomed", { direct: true });
  await openPage(page, "Workflow");
  held.fail();
  await expect(toasts(page)).toContainText(
    "Couldn't push n: Couldn't reach GitHub.",
  );
  await openPage(page, /^GitHub/);
  await expect(alertOf(page)).toContainText("Couldn't reach GitHub");
  await expect(
    alertOf(page).getByRole("button", { name: "Retry" }),
  ).toBeVisible();
  await expect(message(page)).toHaveValue("Doomed");
});

test("F-722 UX-63: a moved branch shows ! on the rail and disables the direct option", async ({
  page,
}) => {
  const repo = pushRepo();
  await mockGithub(page, [repo], {}, { tokens: tokens() });
  await openLinked(page);
  await edit(page);
  repo.remote.moveBranch("main");
  await openGithubPage(page);
  await expect(railCount(page)).toHaveText("!");
  await expect(githubControl(page)).toHaveAccessibleName(
    "GitHub, branch moved",
  );
  await expect(badgeOf(page)).toHaveText("Branch moved");
  await expect(directOption(page)).toBeDisabled();
  await expect(newBranchOption(page)).toBeChecked();
});

/** The first `n` commits are dropped, as by a network that is down. */
const dropCommits = (n: number) => {
  let left = n;
  return {
    api(key: string, method: string) {
      if (left > 0 && method === "POST" && key.endsWith("/git/commits")) {
        left--;
        return { status: 0 as const, abort: true };
      }
      return undefined;
    },
  };
};

const commitsSent = (log: GithubLog) =>
  log.writes.filter((w) => w.path.endsWith("/git/commits")).length;

test("F-722 step 4 UX-63: holding Enter on Retry sends one commit, not one per repeat", async ({
  page,
}) => {
  const log = await mockGithub(page, [pushRepo()], dropCommits(1000), {
    tokens: tokens(),
  });
  await openLinked(page);
  await edit(page);
  await openGithubPage(page);
  await pushWith(page, "x", { direct: true });
  const alert = githubPage(page).getByRole("alert");
  await expect(alert).toContainText("Couldn't reach GitHub");
  await alert.getByRole("button", { name: "Retry" }).focus();
  const before = commitsSent(log);
  // down again without up is a repeat, as a held key sends
  for (let i = 0; i < 30; i++) {
    await page.keyboard.down("Enter");
    await page.waitForTimeout(50);
  }
  await page.keyboard.up("Enter");
  await expect(alert).toContainText("Couldn't reach GitHub");
  expect(commitsSent(log) - before).toBe(1);
});

test("F-722 step 4 WCAG-2.4.3: a taken name leaves the focus in the diff's find box", async ({
  page,
}) => {
  const repo = pushRepo();
  await mockGithub(page, [repo], {}, { tokens: tokens() });
  await openLinked(page);
  await edit(page);
  await openGithubPage(page);
  repo.remote.addBranch("taken");
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("https://api.github.com/**/git/blobs", async (route) => {
    await gate;
    await route.fallback();
  });
  await newBranchOption(page).check();
  await githubPage(page).getByLabel("Branch name").fill("taken");
  await pushWith(page, "Mine");
  await githubPage(page)
    .locator(".modified-in-monaco-diff-editor .view-line")
    .first()
    .click();
  await page.keyboard.press("ControlOrMeta+f");
  const find = githubPage(page).locator(".find-widget textarea").first();
  await expect(find).toBeFocused();
  release();
  await expect(githubPage(page).getByRole("alert")).toContainText(
    "already exists",
  );
  await expect(find).toBeFocused();
});

test("F-722 UX-63: a check that fails while the branch name is typed keeps the field and the focus", async ({
  page,
}) => {
  await mockGithub(page, [pushRepo()], {}, { tokens: tokens() });
  await openLinked(page);
  await edit(page);
  await openGithubPage(page);
  await newBranchOption(page).check();
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("https://api.github.com/**", async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    await gate;
    await route.abort("failed");
  });
  await githubPage(page)
    .getByRole("button", { name: "Check the branch again" })
    .click();
  const name = githubPage(page).getByLabel("Branch name");
  await name.fill("feature/");
  await name.focus();
  release();
  await expect(githubPage(page).getByRole("alert")).toContainText(
    "Couldn't reach GitHub",
  );
  await expect(name).toBeFocused();
  await page.keyboard.type("x");
  await expect(name).toHaveValue("feature/x");
  await expect(
    githubPage(page).getByRole("button", { name: /^Commit and push/ }),
  ).toBeDisabled();
});

test("F-722 step 4 UX-63: Retry with a blank commit message does nothing, and typing a new one pushes nothing", async ({
  page,
}) => {
  let drop = 1;
  const log = await mockGithub(
    page,
    [pushRepo()],
    {
      api(key, method) {
        if (drop > 0 && method === "POST" && key.endsWith("/git/commits")) {
          drop--;
          return { status: 0, abort: true };
        }
        return undefined;
      },
    },
    { tokens: tokens() },
  );
  await openLinked(page);
  await edit(page);
  await openGithubPage(page);
  await pushWith(page, "x", { direct: true });
  const alert = githubPage(page).getByRole("alert");
  await expect(alert).toContainText("Couldn't reach GitHub");
  const commits = () =>
    log.writes.filter((w) => w.path.endsWith("/git/commits")).length;
  const sent = commits();
  const subject = githubPage(page).getByLabel("Commit message");
  await subject.fill("");
  const retry = alert.getByRole("button", { name: "Retry" });
  // forced: Playwright waits for an aria-disabled button to be enabled
  await retry.click({ force: true });
  await subject.click();
  await page.keyboard.type("A better message", { delay: 30 });
  await expect(subject).toBeFocused();
  await expect(subject).toHaveValue("A better message");
  await expect(retry).not.toHaveAttribute("aria-disabled");
  expect(commits()).toBe(sent);
});

test("F-722 step 5 UX-63: signed out, the page shows the changes and offers Sign in to GitHub…", async ({
  page,
}) => {
  await mockGithub(page, [pushRepo()], {}, { tokens: tokens() });
  await openLinked(page, { signedOut: true });
  await edit(page);
  await expect(githubControl(page)).toHaveAccessibleName("GitHub, signed out");
  await expect(railCount(page)).toHaveCount(0);
  await openGithubPage(page);
  await expect(badgeOf(page)).toHaveText("Signed out");
  await expect(
    githubPage(page).getByRole("heading", { name: "Modified (1)" }),
  ).toBeVisible();
  await file(page, "main.nf").click();
  await diffShows(page, "// edited here");
  await expect(pushButton(page)).toHaveCount(0);
  await message(page).fill("Kept");
  await githubPage(page)
    .getByRole("button", { name: "Sign in to GitHub…" })
    .click();
  const dialog = accountDialog(page);
  await dialog.getByLabel("Personal access token").fill(FAKE_TOKEN);
  await dialog.getByRole("button", { name: "Sign in", exact: true }).click();
  await dialog.getByText("Signed in as").waitFor();
  await dialog.locator(".btn-primary", { hasText: "Close" }).click();
  await dialog.waitFor({ state: "hidden" });
  // the button it was opened from has gone: the focus goes to the title
  await expect(title(page)).toBeFocused();
  await expect(pushButton(page)).toBeEnabled();
  await expect(message(page)).toHaveValue("Kept");
});

test("F-722 UX-63: a project that isn't linked says so and offers Export project… and GitHub account…", async ({
  page,
}) => {
  await page.goto("./");
  await appStarted(page);
  await createProjectInUi(page, "Blank");
  await openPage(page, /^GitHub/);
  await expect(title(page)).toBeFocused();
  await expect(badgeOf(page)).toHaveText("Not linked");
  await expect(githubPage(page)).toContainText(
    "This project isn't linked to a GitHub repository.",
  );
  for (const [button, dialog] of [
    ["Export project…", "Export project"],
    ["GitHub account…", "GitHub account"],
  ] as const) {
    const opener = githubPage(page).getByRole("button", { name: button });
    await opener.click();
    const opened = page.getByRole("dialog", { name: dialog });
    await expect(opened).toBeVisible();
    await page.keyboard.press("Escape");
    await opened.waitFor({ state: "hidden" });
    await expect(opener).toBeFocused();
  }
});

test("F-722 UX-01 at 1440, 1200 and 1024 px, and at 1200 by 480: nothing overflows and Commit and push can be reached", async ({
  page,
}) => {
  await mockGithub(page, [pushRepo()], {}, { tokens: tokens() });
  await openLinked(page);
  await edit(page);
  await openGithubPage(page);
  await newBranchOption(page).check();
  await branchName(page).fill(
    "a-very-long-branch-name/that-does-not-fit-in-the-commit-column-at-all",
  );
  for (const size of [
    { width: 1440, height: 900 },
    { width: 1200, height: 800 },
    { width: 1024, height: 768 },
    { width: 1200, height: 480 },
  ]) {
    await resize(page, size);
    expect(await horizontalOverflow(page), `${size.width}`).toBe(0);
    for (const part of [".github-side", ".github-diff"])
      expect(
        await githubPage(page)
          .locator(part)
          .evaluate((el) => el.scrollWidth - el.clientWidth),
        `${part} at ${size.width}`,
      ).toBeLessThanOrEqual(0);
    await pushButton(page).scrollIntoViewIfNeeded();
    await expect(pushButton(page)).toBeInViewport({ ratio: 1 });
  }
});

test("F-722 UX-04 at 1023 px: no GitHub page; widening brings it back with its draft", async ({
  page,
}) => {
  await mockGithub(page, [pushRepo()], {}, { tokens: tokens() });
  await openLinked(page);
  await edit(page);
  await openGithubPage(page);
  await message(page).fill("Held");
  await resize(page, { width: 1023, height: 800 });
  await expect(githubPage(page)).toHaveCount(0);
  await expect(rail(page)).toHaveCount(0);
  await resize(page, WIDE);
  await githubPageReady(page);
  await expect(message(page)).toHaveValue("Held");
});

for (const scheme of SCHEMES)
  test(`F-722 QA-10 QA-14 in ${scheme}: axe with changes, after a push, signed out and not linked`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await resize(page, WIDE);
    await mockGithub(page, [pushRepo()], {}, { tokens: tokens() });
    await openLinked(page);
    await edit(page);
    await openGithubPage(page);
    await file(page, "main.nf").click();
    await diffShows(page, "// edited here");
    await expectNoAxeViolations(page, "the GitHub page with changes");
    await pushWith(page, "Axe", { direct: true });
    await expect(githubPage(page)).toContainText("Pushed to main.");
    await expect(githubPage(page)).toContainText("No changes to push");
    await expectNoAxeViolations(page, "the GitHub page after a push");

    await edit(page, [{ path: "main.nf", text: "// again\n" }]);
    await openPage(page, /^GitHub/);
    await githubPage(page)
      .getByRole("button", { name: "GitHub account…" })
      .click();
    await accountDialog(page).getByRole("button", { name: "Sign out" }).click();
    await accountDialog(page).getByRole("button", { name: "Cancel" }).click();
    await accountDialog(page).waitFor({ state: "hidden" });
    await githubPageReady(page);
    await expect(badgeOf(page)).toHaveText("Signed out");
    await diffShows(page, "// again");
    await expectNoAxeViolations(page, "the GitHub page signed out");

    await createProjectInUi(page, "Blank");
    await openPage(page, /^GitHub/);
    await expect(githubPage(page)).toContainText("isn't on GitHub yet");
    await expectNoAxeViolations(page, "the GitHub page of an unlinked project");
  });

for (const scheme of SCHEMES)
  test(
    `F-722 @visual: the GitHub page in ${scheme}`,
    { tag: VISUAL_TAG },
    async ({ page }, testInfo) => {
      const { baseline, assertNone } = baselineCollector();
      await grantPersistence(page);
      await page.emulateMedia({ colorScheme: scheme });
      // the date is in the prefilled branch name
      await page.clock.setFixedTime(new Date(2026, 11, 16, 12, 0, 0));
      await resize(page, WIDE);
      await mockGithub(page, [pushRepo()], {}, { tokens: tokens() });
      await openLinked(page);
      await edit(page);
      await openGithubPage(page);
      await file(page, "main.nf").click();
      await diffShows(page, "// edited here");
      await expect(
        githubPage(page).locator(".line-delete, .line-insert").first(),
      ).toBeVisible();
      await expect(pushButton(page)).toBeEnabled();
      await page.mouse.move(900, 880);
      // the rail's tooltip goes a moment after the pointer
      await expect(page.getByRole("tooltip")).toHaveCount(0);
      await baseline(page, testInfo, `github-page-changes-${scheme}.png`);

      await pushWith(page, "Push", { direct: true });
      await expect(githubPage(page)).toContainText("Pushed to main.");
      await expect(githubPage(page)).toContainText("No changes to push");
      await expect(toasts(page)).toHaveCount(0);
      await page.mouse.move(900, 880);
      await expect(page.getByRole("tooltip")).toHaveCount(0);
      // the commit's SHA is new on each run only in its link, which the shot doesn't show
      await baseline(page, testInfo, `github-page-pushed-${scheme}.png`);

      await createProjectInUi(page, "Blank");
      await openPage(page, /^GitHub/);
      await expect(githubPage(page)).toContainText("isn't on GitHub yet");
      await expect(saveState(page)).toHaveText("Saved in this browser");
      await page.mouse.move(900, 880);
      await expect(page.getByRole("tooltip")).toHaveCount(0);
      await baseline(page, testInfo, `github-page-not-linked-${scheme}.png`);
      assertNone();
    },
  );
