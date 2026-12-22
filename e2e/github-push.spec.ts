import { expect, type Page, test } from "@playwright/test";
import { canvasReady } from "./canvas.ts";
import { watchForCspViolations } from "./csp.ts";
import { FAKE_TOKEN, signInToGithub, tokens } from "./github-account.ts";
import { importFromGithub, reportDialog } from "./github-import.ts";
import { mockGithub, type Reply } from "./github-mock.ts";
import {
  directOption,
  githubControl,
  newBranchOption,
  openPushDialog,
  PUSH_REPO,
  pushDialog,
  pushRepo,
  pushWith,
} from "./github-push.ts";
import {
  appStarted,
  readStoredDatabase,
  saveState,
  switcher,
} from "./projects.ts";
import { rail } from "./rail.ts";

interface StoredProject {
  id: string;
  source?: {
    kind: string;
    repo: string;
    ref: string | null;
    sha: string;
    pushed?: boolean;
  };
}
interface Baseline {
  projectId: string;
  path: string;
  sha: string;
  mode: string;
}
type Changes =
  | {
      kind: "ok";
      changes: { added: string[]; modified: string[]; deleted: string[] };
      count: number;
    }
  | { kind: "no-baseline" | "not-linked" };

async function stored(page: Page) {
  const db = await readStoredDatabase(page);
  return {
    projects: (db.stores.projects?.records ?? []) as StoredProject[],
    files: db.stores.files?.records ?? [],
    baselines: (db.stores.baselines?.records ?? []) as Baseline[],
  };
}

const changesOf = (page: Page, id: string): Promise<Changes> =>
  page.evaluate(
    (projectId) =>
      (
        window as unknown as {
          nfBuilderEngine: { changes(id: string): Promise<Changes> };
        }
      ).nfBuilderEngine.changes(projectId),
    id,
  );

/** Signs in, imports the repository and closes the report; the project is open. */
async function openLinkedProject(page: Page) {
  await page.goto("./");
  await appStarted(page);
  await signInToGithub(page, FAKE_TOKEN);
  const dialog = await importFromGithub(page, PUSH_REPO, "");
  await dialog.waitFor({ state: "hidden" });
  const report = reportDialog(page);
  await expect(report).toBeVisible({ timeout: 30_000 });
  await report.getByRole("button", { name: "Done" }).click();
  await canvasReady(page);
  return ((await stored(page)).projects[0] as StoredProject).id;
}

/** Edits main.nf, adds two files and deletes one, through the workspace, then waits for the save. */
async function editProject(page: Page, id: string) {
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
      { path: "main.nf", text: "// pushed\n" },
      { path: "added.md", text: "new\n" },
      { path: "bin/run.sh", text: "#!/bin/sh\necho run\n" },
      { path: "docs/usage.md", text: null },
    ]),
  );
  await expect
    .poll(async () => {
      const c = await changesOf(page, id);
      return c.kind === "ok" ? c.count : -1;
    })
    .toBe(4);
  await expect(saveState(page)).toContainText("Saved");
}

/** A second edit after a push: one modified file. */
async function editAgain(page: Page, id: string) {
  await page.evaluate(() =>
    (
      window as unknown as {
        nfBuilderEngine: {
          writeFiles(
            f: { path: string; text: string | null }[],
          ): Promise<unknown>;
        };
      }
    ).nfBuilderEngine.writeFiles([{ path: "main.nf", text: "// again\n" }]),
  );
  await expect
    .poll(async () => {
      const c = await changesOf(page, id);
      return c.kind === "ok" ? c.count : -1;
    })
    .toBe(1);
  await expect(saveState(page)).toContainText("Saved");
}

const localDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

test.describe("F-409", () => {
  test.beforeEach(({ browserName: _b }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "mocked GitHub, Chromium");
  });

  test("UX-01 UX-63 ADR-0129: the header of a linked project with a long name and unpushed changes, with its Docs link, fits from 1024 px", async ({
    page,
  }) => {
    await mockGithub(page, [pushRepo()], {}, { tokens: tokens() });
    const id = await openLinkedProject(page);
    await editProject(page, id);
    await switcher(page).click();
    await page.getByRole("button", { name: "Rename project…" }).click();
    const rename = page.getByRole("dialog", { name: "Rename project" });
    await rename
      .getByRole("textbox")
      .fill("differentialabundance-with-a-very-long-project-name");
    await rename.getByRole("button", { name: "Rename" }).click();
    await expect(rename).toBeHidden();
    const header = page.locator(".app-header");
    for (const width of [1024, 1200, 1280]) {
      await page.setViewportSize({ width, height: 768 });
      await expect(header.getByRole("link", { name: /^Docs/ })).toBeVisible();
      await expect(
        header.getByRole("heading", { name: "nf-builder" }),
      ).toBeAttached();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
      expect((await switcher(page).boundingBox())?.width).toBeGreaterThan(40);
      expect(await header.evaluate((h) => h.scrollWidth - h.clientWidth)).toBe(
        0,
      );
      // F-719: the rail, with its GitHub count, fits too
      await expect(githubControl(page)).toBeVisible();
      expect(
        await rail(page).evaluate((r) => r.scrollWidth - r.clientWidth),
      ).toBe(0);
    }
  });

  test("F-409 step 1 IO-17 IO-18 UX-63: signed in, edit, add and delete, then open the dialog from the header and push", async ({
    page,
  }) => {
    const repo = pushRepo();
    const log = await mockGithub(page, [repo], {}, { tokens: tokens() });
    const id = await openLinkedProject(page);
    await editProject(page, id);
    const dialog = await openPushDialog(page);
    // like GitHub's dialog: a project nf-builder hasn't pushed starts on the new branch
    await expect(newBranchOption(page)).toBeChecked();
    await expect(directOption(page)).toBeEnabled();
    // the two options stack, one per row, as in GitHub's dialog
    const direct = await directOption(page).boundingBox();
    const fresh = await newBranchOption(page).boundingBox();
    expect(fresh?.y ?? 0).toBeGreaterThan(
      (direct?.y ?? 0) + (direct?.height ?? 0),
    );
    await expect(dialog).toContainText("Added (2)");
    await expect(dialog).toContainText("Modified (1)");
    await expect(dialog).toContainText("Deleted (1)");
    await expect(dialog.getByLabel("Commit message")).toHaveValue(
      "Update 4 files",
    );
    await expect(dialog.getByLabel("Extended description")).toHaveValue(
      /^Added: added\.md, bin\/run\.sh\nModified: main\.nf\nDeleted: docs\/usage\.md/,
    );
    await pushWith(page, "Edit, add and delete", { direct: true });
    await expect(dialog).toContainText("Pushed to main.");
    await expect(
      dialog.getByRole("link", { name: "View commit" }),
    ).toHaveAttribute(
      "href",
      /^https:\/\/github\.com\/o\/n\/commit\/[0-9a-f]{40}$/,
    );
    await expect(
      dialog.getByRole("link", { name: "View commit" }),
    ).toHaveAttribute("rel", /noopener/);

    // GitHub: one commit on the imported commit, with the new tree
    const head = repo.remote.headOf("main") as string;
    expect(head).not.toBe(repo.sha);
    expect(repo.remote.parentsOf(head)).toEqual([repo.sha]);
    // the prefilled description follows the subject after a blank line
    expect(repo.remote.messageOf(head)).toBe(
      "Edit, add and delete\n\nAdded: added.md, bin/run.sh\nModified: main.nf\nDeleted: docs/usage.md\nLayout: canvas positions",
    );
    const tree = repo.remote.treeOf(head);
    const before = repo.remote.treeOf(repo.sha);
    expect(tree.has("docs/usage.md")).toBe(false);
    expect(tree.has("work/stale.txt")).toBe(true);
    expect(tree.has("data/s1.txt")).toBe(true);
    expect(tree.get("bin/hello.sh")?.mode).toBe("100755");
    expect(tree.get("bin/run.sh")?.mode).toBe("100755");
    expect(tree.get("added.md")?.mode).toBe("100644");
    expect(repo.remote.blobText(tree.get("main.nf")?.sha ?? "")).toBe(
      "// pushed\n",
    );
    expect(tree.get("crlf.txt")).toEqual(before.get("crlf.txt"));
    expect(tree.get("notes.txt")).toEqual(before.get("notes.txt"));
    const patch = log.writes.find((w) => w.method === "PATCH");
    expect(patch?.path).toBe("/repos/o/n/git/refs/heads/main");
    expect(patch?.body).toEqual({ sha: head, force: false });

    // here: the source and the baseline are the commit, and nothing is left to push
    const after = await stored(page);
    expect(after.projects[0]?.source).toEqual({
      kind: "github",
      repo: PUSH_REPO,
      ref: "main",
      sha: head,
      pushed: true,
    });
    const mine = after.baselines.filter((b) => b.projectId === id);
    expect(mine.find((b) => b.path === "main.nf")?.sha).toBe(
      tree.get("main.nf")?.sha,
    );
    expect(mine.some((b) => b.path === "docs/usage.md")).toBe(false);
    expect(mine.find((b) => b.path === "bin/run.sh")?.mode).toBe("100755");
    expect(after.projects[0]?.source?.pushed).toBe(true);
    const now = await changesOf(page, id);
    expect(now.kind === "ok" && now.count).toBe(0);
    expect(now.kind === "ok" && now.changes).toEqual({
      added: [],
      modified: [],
      deleted: [],
      managed: [],
    });

    // after another edit the dialog defaults to the branch nf-builder pushed to
    await dialog
      .getByRole("button", { name: "Close", exact: true })
      .last()
      .click();
    await editAgain(page, id);
    const again = await openPushDialog(page);
    await expect(directOption(page)).toBeChecked();
    await expect(newBranchOption(page)).not.toBeChecked();
    await pushWith(page, "Second commit");
    await expect(again).toContainText("Pushed to main.");
    expect(repo.remote.parentsOf(repo.remote.headOf("main") as string)).toEqual(
      [head],
    );
  });

  test("F-409 step 1 IO-17 UX-63: the first push goes to a new nf-builder/<date>-<n> branch and offers Start a pull request; the next push defaults to that branch and fast-forwards it, with no second new branch; a description follows the subject after a blank line", async ({
    page,
  }) => {
    const day = new Date(2026, 11, 16, 12, 0, 0);
    await page.clock.setFixedTime(day);
    const repo = pushRepo();
    const log = await mockGithub(page, [repo], {}, { tokens: tokens() });
    const id = await openLinkedProject(page);
    await editProject(page, id);
    const dialog = await openPushDialog(page);
    const name = `nf-builder/${localDate(day)}-1`;
    await expect(newBranchOption(page)).toBeChecked();
    await expect(dialog.getByLabel("Branch name")).toHaveValue(name);
    await pushWith(page, "Try it", {
      description: "Why: a longer explanation.\nSecond line.",
    });
    await expect(dialog).toContainText(`Pushed to the new branch ${name}.`);
    await expect(
      dialog.getByRole("link", { name: "Start a pull request" }),
    ).toHaveAttribute(
      "href",
      `https://github.com/o/n/compare/main...${name}?expand=1`,
    );
    expect(repo.remote.headOf("main")).toBe(repo.sha);
    const first = repo.remote.headOf(name) as string;
    expect(repo.remote.messageOf(first)).toBe(
      "Try it\n\nWhy: a longer explanation.\nSecond line.",
    );
    expect((await stored(page)).projects[0]?.source).toEqual({
      kind: "github",
      repo: PUSH_REPO,
      ref: name,
      sha: first,
      pushed: true,
    });

    await dialog
      .getByRole("button", { name: "Close", exact: true })
      .last()
      .click();
    await editAgain(page, id);
    const again = await openPushDialog(page);
    await expect(directOption(page, name)).toBeChecked();
    await pushWith(page, "More");
    await expect(again).toContainText(`Pushed to ${name}.`);
    const second = repo.remote.headOf(name) as string;
    expect(repo.remote.parentsOf(second)).toEqual([first]);
    expect(repo.remote.messageOf(second)).toBe("More");
    expect(repo.remote.headOf("main")).toBe(repo.sha);
    const patches = log.writes.filter((w) => w.method === "PATCH");
    expect(patches.map((w) => w.path)).toEqual([
      `/repos/o/n/git/refs/heads/${name}`,
    ]);
    expect(
      log.writes.filter(
        (w) => w.method === "POST" && w.path.endsWith("/git/refs"),
      ),
    ).toHaveLength(1);
  });

  test("F-409 step 2 IO-17 UX-63: with the branch moved, the dialog says so, disables the branch and prefills the next free name; the user names their own branch, pushes, and gets the comparison link", async ({
    page,
  }) => {
    const day = new Date(2026, 11, 16, 12, 0, 0);
    await page.clock.setFixedTime(day);
    const repo = pushRepo();
    repo.remote.addBranch(`nf-builder/${localDate(day)}-1`);
    const log = await mockGithub(page, [repo], {}, { tokens: tokens() });
    const id = await openLinkedProject(page);
    await editProject(page, id);
    const moved = repo.remote.moveBranch("main");
    const dialog = await openPushDialog(page);
    await expect(dialog).toContainText(
      "main has changed on GitHub since this project was imported or last pushed, so it can't be updated without a merge. Push to a new branch and open a pull request instead.",
    );
    await expect(directOption(page)).toBeDisabled();
    await expect(newBranchOption(page)).toBeChecked();
    const field = dialog.getByLabel("Branch name");
    await expect(field).toHaveValue(`nf-builder/${localDate(day)}-2`);
    // nothing is pushed until the user clicks
    expect(log.writes).toEqual([]);

    await field.fill("feature/my-edits");
    await pushWith(page, "To my branch");
    await expect(dialog).toContainText(
      "Pushed to the new branch feature/my-edits.",
    );
    await expect(
      dialog.getByRole("link", { name: "Start a pull request" }),
    ).toHaveAttribute(
      "href",
      "https://github.com/o/n/compare/main...feature/my-edits?expand=1",
    );
    const refs = log.writes.filter(
      (w) => w.method === "POST" && w.path.endsWith("/git/refs"),
    );
    expect(refs.map((w) => (w.body as { ref: string }).ref)).toEqual([
      "refs/heads/feature/my-edits",
    ]);
    expect(repo.remote.headOf("main")).toBe(moved);
    const head = repo.remote.headOf("feature/my-edits") as string;
    expect(repo.remote.parentsOf(head)).toEqual([repo.sha]);
    const source = (await stored(page)).projects[0]?.source;
    expect(source).toEqual({
      kind: "github",
      repo: PUSH_REPO,
      ref: "feature/my-edits",
      sha: head,
      pushed: true,
    });
  });

  test("F-409 IO-17 UX-63: with the branch unchanged, the new-branch default pushes only the new ref and leaves the branch alone", async ({
    page,
  }) => {
    const day = new Date(2026, 11, 16, 12, 0, 0);
    await page.clock.setFixedTime(day);
    const repo = pushRepo();
    const log = await mockGithub(page, [repo], {}, { tokens: tokens() });
    const id = await openLinkedProject(page);
    await editProject(page, id);
    const dialog = await openPushDialog(page);
    await expect(directOption(page)).toBeEnabled();
    await expect(newBranchOption(page)).toBeChecked();
    const name = `nf-builder/${localDate(day)}-1`;
    await expect(dialog.getByLabel("Branch name")).toHaveValue(name);
    await pushWith(page, "Side branch");
    await expect(dialog).toContainText(`Pushed to the new branch ${name}.`);
    expect(repo.remote.headOf("main")).toBe(repo.sha);
    expect(repo.remote.headOf(name)).not.toBe(repo.sha);
    expect(log.writes.some((w) => w.method === "PATCH")).toBe(false);
    expect(
      log.writes.filter(
        (w) => w.method === "POST" && w.path.endsWith("/git/refs"),
      ),
    ).toHaveLength(1);
  });

  test("F-409 step 3 IO-18 QA-33: a 401 on blobs, a 403 on trees and a network failure on commits each show their message, leave the project, its files and baseline unchanged, and never show the token", async ({
    page,
  }) => {
    const seen: string[] = [];
    page.on("request", (r) => seen.push(r.url()));
    page.on("console", (m) => seen.push(m.text()));
    page.on("pageerror", (e) => seen.push(e.message));
    const repo = pushRepo();
    const failed = { blobs: false, trees: false, commits: false };
    const json = (status: number, message: string): Reply => ({
      status,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message }),
    });
    await mockGithub(
      page,
      [repo],
      {
        api(key, method) {
          if (method !== "POST") return undefined;
          if (key.endsWith("/git/blobs") && !failed.blobs) {
            failed.blobs = true;
            return json(401, "Bad credentials");
          }
          if (key.endsWith("/git/trees") && !failed.trees) {
            failed.trees = true;
            return json(
              403,
              "Resource not accessible by personal access token",
            );
          }
          if (key.endsWith("/git/commits") && !failed.commits) {
            failed.commits = true;
            return { status: 0, abort: true };
          }
          return undefined;
        },
      },
      { tokens: tokens() },
    );
    const id = await openLinkedProject(page);
    await editProject(page, id);
    const dialog = await openPushDialog(page);
    const snapshot = await stored(page);
    await directOption(page).check();
    const alert = dialog.getByRole("alert");
    const push = dialog.getByRole("button", { name: "Commit and push" });

    await push.click();
    await expect(alert).toContainText("GitHub didn't accept the token");
    await expect(alert).toContainText("Nothing was pushed.");
    await push.click();
    await expect(alert).toContainText("The token can't write to o/n");
    await push.click();
    await expect(alert).toContainText("Couldn't reach GitHub");
    await expect(alert.getByRole("button", { name: "Retry" })).toBeVisible();

    expect(await stored(page)).toEqual(snapshot);
    expect(repo.remote.headOf("main")).toBe(repo.sha);
    // Retry runs the whole push again and now works
    await alert.getByRole("button", { name: "Retry" }).click();
    await expect(dialog).toContainText("Pushed to main.");
    for (const text of seen) expect(text).not.toContain(FAKE_TOKEN);
    await expect(pushDialog(page)).not.toContainText(FAKE_TOKEN);
  });

  test("F-409 QA-30: a push logs no CSP violation and no console error", async ({
    page,
  }) => {
    const watch = await watchForCspViolations(page);
    const repo = pushRepo();
    await mockGithub(page, [repo], {}, { tokens: tokens() });
    const id = await openLinkedProject(page);
    await editProject(page, id);
    const dialog = await openPushDialog(page);
    await pushWith(page, "Quiet", { direct: true });
    await expect(dialog).toContainText("Pushed to main.");
    expect(await watch.violations()).toEqual([]);
    expect(watch.consoleErrors).toEqual([]);
  });
});
