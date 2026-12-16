import { expect, type Page, test } from "@playwright/test";
import { exportAll } from "./backup.ts";
import { watchForCspViolations } from "./csp.ts";
import { exportZip } from "./export.ts";
import {
  accountButton,
  accountDialog,
  FAKE_LOGIN,
  FAKE_TOKEN,
  openAccountDialog,
  privateRepo,
  REVOKED_TOKEN,
  signInToGithub,
  tokens,
} from "./github-account.ts";
import {
  importFromGithub,
  reportDialog,
  reviewGithub,
  startImport,
} from "./github-import.ts";
import { blobSha, mockGithub, reportRepo } from "./github-mock.ts";
import { appStarted, readStoredDatabase } from "./projects.ts";
import { PREVIEW_ORIGIN } from "./urls.ts";

interface StoredProject {
  id: string;
  source?: unknown;
}
interface StoredFile {
  projectId: string;
  path: string;
  text?: string;
  bytes?: Uint8Array;
}

async function stored(page: Page) {
  const db = await readStoredDatabase(page);
  return {
    db,
    projects: (db.stores.projects?.records ?? []) as StoredProject[],
    files: (db.stores.files?.records ?? []) as StoredFile[],
    settings: db.stores.settings?.records ?? [],
  };
}

const openApp = async (page: Page) => {
  await page.goto("./");
  await appStarted(page);
};

const SIGNED_OUT =
  "Connect GitHub: GitHub account (signed out). Opens the GitHub account dialog.";
const signedInAs = `GitHub account (signed in as ${FAKE_LOGIN}). Opens the GitHub account dialog.`;

/** True when some entry of the zip, decoded as text, holds `needle`. */
const zipHolds = (files: Record<string, Uint8Array>, needle: string): boolean =>
  Object.values(files).some((bytes) =>
    Buffer.from(bytes).toString("latin1").includes(needle),
  );

test.describe("F-402", () => {
  test.beforeEach(({ browserName: _b }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "mocked GitHub, Chromium");
  });

  test("F-402 step 1 IO-10 IO-15 ADR-0009: signed in with a fine-grained token, a private repository imports through the blobs API", async ({
    page,
  }) => {
    const repo = privateRepo();
    const log = await mockGithub(page, [repo], {}, { tokens: tokens() });
    await openApp(page);
    await signInToGithub(page, FAKE_TOKEN);
    await expect(accountButton(page)).toHaveAccessibleName(signedInAs);
    const dialog = await importFromGithub(page, "ewels/private-demo", "");
    await dialog.waitFor({ state: "hidden" });
    await expect(reportDialog(page)).toBeVisible({ timeout: 30_000 });
    // every API request carries the token, and none goes to raw
    expect(log.api.length).toBeGreaterThan(3);
    expect(log.authorized).toHaveLength(log.api.length);
    expect(new Set(log.authorized)).toEqual(new Set([`Bearer ${FAKE_TOKEN}`]));
    expect(log.raw).toEqual([]);
    expect(log.rawWithAuthorization).toBe(0);
    expect(log.unexpected).toEqual([]);
    const blobs = log.api.filter((k) => k.includes("/git/blobs/"));
    expect(blobs).toHaveLength(3);
    // the stored files match the tree by git blob SHA
    const { projects, files } = await stored(page);
    expect(projects).toHaveLength(1);
    expect(projects[0]?.source).toEqual({
      kind: "github",
      repo: "ewels/private-demo",
      ref: null,
      sha: repo.sha,
    });
    const entries = (
      repo.tree as { tree: { path: string; type: string; sha: string }[] }
    ).tree.filter((e) => e.type === "blob");
    const mine = files.filter(
      (f) =>
        f.projectId === projects[0]?.id && !f.path.startsWith(".nf-builder/"),
    );
    expect(mine).toHaveLength(entries.length);
    for (const e of entries) {
      const f = mine.find((x) => x.path === e.path);
      const bytes =
        f?.bytes === undefined
          ? Buffer.from(f?.text ?? "", "utf8")
          : Buffer.from(f.bytes);
      expect(blobSha(bytes), e.path).toBe(e.sha);
    }
    expect(JSON.stringify(projects)).not.toContain(FAKE_TOKEN);
  });

  test("F-402 IO-10 UX-63: signed out, the private repository is not found and the note offers Sign in to GitHub…; signing in from the import dialog, then Review, imports it", async ({
    page,
  }) => {
    const log = await mockGithub(
      page,
      [privateRepo()],
      {},
      { tokens: tokens() },
    );
    await openApp(page);
    const dialog = await reviewGithub(page, "ewels/private-demo", "");
    await expect(dialog.getByRole("alert")).toContainText(
      "wasn't found on GitHub. Check the name, or sign in if it's private.",
    );
    const signIn = dialog
      .locator(".import-error-actions")
      .getByRole("button", { name: "Sign in to GitHub…" });
    await signIn.click();
    await expect(accountDialog(page)).toBeVisible();
    // cancelling gives focus back to the button that opened the dialog
    await accountDialog(page).getByRole("button", { name: "Cancel" }).click();
    await expect(signIn).toBeFocused();
    await signIn.click();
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
    await expect(
      dialog.getByText("Signed in to GitHub as octo-tester."),
    ).toBeVisible();
    // the listing made as someone else is dropped: Review lists again
    await dialog.getByRole("button", { name: "Review" }).click();
    await dialog
      .getByRole("heading", { name: "Review", exact: true })
      .waitFor({ timeout: 30_000 });
    await startImport(dialog);
    await dialog.waitFor({ state: "hidden" });
    await expect(reportDialog(page)).toBeVisible({ timeout: 30_000 });
    expect((await stored(page)).projects).toHaveLength(1);
    expect(log.raw).toEqual([]);
  });

  test("F-402 IO-10 ADR-0009: signed out, a public import sends no Authorization header and reads contents from raw", async ({
    page,
  }) => {
    const log = await mockGithub(
      page,
      [reportRepo()],
      {},
      { tokens: tokens() },
    );
    await openApp(page);
    const dialog = await importFromGithub(page, "ewels/report-demo", "");
    await dialog.waitFor({ state: "hidden" });
    await expect(reportDialog(page)).toBeVisible({ timeout: 30_000 });
    expect(log.authorized).toEqual([]);
    expect(log.rawWithAuthorization).toBe(0);
    expect(log.raw.length).toBeGreaterThan(0);
    expect(log.api.some((k) => k.includes("/git/blobs/"))).toBe(false);
  });

  test("F-402 step 2 IO-15: after a reload the token is gone unless Remember on this device was ticked", async ({
    page,
  }) => {
    const log = await mockGithub(
      page,
      [privateRepo()],
      {},
      { tokens: tokens() },
    );
    await openApp(page);
    await signInToGithub(page, FAKE_TOKEN);
    await expect(accountButton(page)).toHaveAccessibleName(signedInAs);
    await page.reload();
    await appStarted(page);
    await expect(accountButton(page)).toHaveAccessibleName(SIGNED_OUT);
    expect((await stored(page)).settings).toEqual([]);
    // remembered: still signed in after a reload, with no request to GitHub at start
    await signInToGithub(page, FAKE_TOKEN, { remember: true });
    await page.reload();
    await appStarted(page);
    await expect(accountButton(page)).toHaveAccessibleName(signedInAs);
    const before = log.api.length;
    expect(log.api.filter((k) => k === "/user")).toHaveLength(2);
    const dialog = await reviewGithub(page, "ewels/private-demo", "");
    await expect(
      dialog.getByRole("heading", { name: "Review", exact: true }),
    ).toBeVisible();
    expect(log.api.slice(before).includes("/user")).toBe(false);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    // signing out forgets it for good
    await accountButton(page).click();
    await accountDialog(page).getByRole("button", { name: "Sign out" }).click();
    await accountDialog(page).getByLabel("Personal access token").waitFor();
    await accountDialog(page).getByRole("button", { name: "Cancel" }).click();
    await page.reload();
    await appStarted(page);
    await expect(accountButton(page)).toHaveAccessibleName(SIGNED_OUT);
    expect((await stored(page)).settings).toEqual([]);
  });

  test("F-402 step 3 QA-33 IO-04 IO-20: the token never appears in the project export, the backup, console output, error messages or request URLs", async ({
    page,
  }) => {
    const valid = tokens();
    const log = await mockGithub(page, [privateRepo()], {}, { tokens: valid });
    const console: string[] = [];
    page.on("console", (m) => {
      console.push(m.text());
    });
    page.on("pageerror", (e) => {
      console.push(`${e.message}\n${e.stack ?? ""}`);
    });
    const urls: string[] = [];
    page.on("request", (r) => {
      urls.push(r.url());
    });
    await openApp(page);
    // a refused token first: its message
    const texts: string[] = [];
    await accountButton(page).click();
    const account = accountDialog(page);
    await account.getByLabel("Personal access token").fill(REVOKED_TOKEN);
    await account.getByRole("button", { name: "Sign in", exact: true }).click();
    const refused = account.getByRole("alert");
    await refused.waitFor();
    texts.push((await refused.textContent()) ?? "");
    await account.getByRole("button", { name: "Cancel" }).click();
    // held in memory only: the stored database holds no token
    await signInToGithub(page, FAKE_TOKEN);
    const dialog = await importFromGithub(page, "ewels/private-demo", "");
    await dialog.waitFor({ state: "hidden" });
    await expect(reportDialog(page)).toBeVisible({ timeout: 30_000 });
    await reportDialog(page).getByRole("button", { name: "Done" }).click();
    expect(JSON.stringify((await stored(page)).db)).not.toContain(FAKE_TOKEN);
    // remembered: the one place it may be is the settings store, and no export holds it
    await openAccountDialog(page);
    await accountDialog(page).getByRole("button", { name: "Sign out" }).click();
    await accountDialog(page).getByRole("button", { name: "Cancel" }).click();
    await signInToGithub(page, FAKE_TOKEN, { remember: true });
    expect((await stored(page)).settings).toHaveLength(1);
    const project = await exportZip(page);
    expect(zipHolds(project.files, FAKE_TOKEN)).toBe(false);
    const backup = await exportAll(page);
    expect(zipHolds(backup.files, FAKE_TOKEN)).toBe(false);
    // a token revoked since: the next Review says so
    delete valid[FAKE_TOKEN];
    const second = await reviewGithub(page, "ewels/private-demo", "");
    const alert = second.getByRole("alert");
    await expect(alert).toContainText("invalid, expired or revoked");
    texts.push((await alert.textContent()) ?? "");
    await second.getByRole("button", { name: "Cancel" }).click();
    for (const t of texts) {
      expect(t).not.toContain(FAKE_TOKEN);
      expect(t).not.toContain(REVOKED_TOKEN);
    }
    for (const token of [FAKE_TOKEN, REVOKED_TOKEN]) {
      expect(console.join("\n")).not.toContain(token);
      expect(urls.filter((u) => u.includes(token))).toEqual([]);
    }
    expect(log.rawWithAuthorization).toBe(0);
    const web = await page.evaluate(() => ({
      local: JSON.stringify({ ...localStorage }),
      session: JSON.stringify({ ...sessionStorage }),
      cookie: document.cookie,
    }));
    expect(JSON.stringify(web)).not.toContain(FAKE_TOKEN);
    expect(urls.some((u) => u.startsWith(PREVIEW_ORIGIN))).toBe(true);
  });

  test("F-402 QA-30: signing in and a private import log no CSP violation and no console error", async ({
    page,
  }) => {
    await mockGithub(page, [privateRepo()], {}, { tokens: tokens() });
    const watch = await watchForCspViolations(page);
    await openApp(page);
    await signInToGithub(page, FAKE_TOKEN);
    const dialog = await importFromGithub(page, "ewels/private-demo", "");
    await dialog.waitFor({ state: "hidden" });
    await expect(reportDialog(page)).toBeVisible({ timeout: 30_000 });
    expect(await watch.violations()).toEqual([]);
    expect(watch.consoleErrors).toEqual([]);
  });

  test("F-402 step 1 (live): a private repository imports with a fine-grained token", async ({
    page,
  }) => {
    test.skip(
      process.env.F402_LIVE !== "1",
      "needs F402_LIVE=1, F402_REPO and F402_TOKEN",
    );
    const repo = process.env.F402_REPO ?? "";
    const token = process.env.F402_TOKEN ?? "";
    expect(repo).not.toBe("");
    expect(token).not.toBe("");
    test.setTimeout(180_000);
    await openApp(page);
    await accountButton(page).click();
    const dialog = accountDialog(page);
    await dialog.getByLabel("Personal access token").fill(token);
    await dialog.getByRole("button", { name: "Sign in", exact: true }).click();
    await dialog.getByText("Signed in as").waitFor({ timeout: 30_000 });
    await dialog.locator(".btn-primary", { hasText: "Close" }).click();
    const imported = await importFromGithub(page, repo, "");
    await imported.waitFor({ state: "hidden", timeout: 120_000 });
    await expect(reportDialog(page)).toBeVisible();
    expect((await stored(page)).projects).toHaveLength(1);
  });
});
