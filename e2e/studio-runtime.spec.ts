// F-412 (IO-19, IO-15, ADR 0114, ADR 0115): the app reads /nf-builder-runtime.json at start-up. A Studio's file names a
// same-origin GitHub proxy; the tests serve that file and the proxy with Playwright routes (the image is checked by CI).
import { expect, type Page, test } from "@playwright/test";
import { watchForCspViolations } from "./csp.ts";
import {
  accountButton,
  accountDialog,
  FAKE_LOGIN,
  FAKE_TOKEN,
  privateRepo,
  signInToGithub,
  tokens,
} from "./github-account.ts";
import { importFromGithub, reportDialog } from "./github-import.ts";
import { mockGithub } from "./github-mock.ts";
import { appStarted } from "./projects.ts";
import { PREVIEW_ORIGIN } from "./urls.ts";

const RUNTIME = "**/nf-builder-runtime.json";
const serve = (page: Page, runtime: unknown) =>
  page.route(RUNTIME, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "cache-control": "no-store" },
      body: JSON.stringify(runtime),
    }),
  );

const GITHUB_HOSTS =
  /^https:\/\/(api\.github\.com|raw\.githubusercontent\.com)\//;

/** A stand-in for the image's proxy: answers /github/api/** from the private demo repository and logs what it saw. */
async function proxyStub(page: Page) {
  const repo = privateRepo();
  const seen: { path: string; authorization: string | null }[] = [];
  const raw: string[] = [];
  await page.route(`${PREVIEW_ORIGIN}/github/**`, async (route) => {
    const url = new URL(route.request().url());
    const authorization = await route.request().headerValue("authorization");
    if (url.pathname.startsWith("/github/raw/")) {
      raw.push(url.pathname);
      return route.fulfill({ status: 404, body: "no raw in Studio mode" });
    }
    seen.push({ path: `${url.pathname}${url.search}`, authorization });
    const json = (body: unknown) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    const m =
      /^\/github\/api\/repos\/[^/]+\/[^/]+\/(commits|git\/trees|git\/blobs)\/(.+)$/.exec(
        url.pathname,
      );
    if (!m) return route.fulfill({ status: 404, body: "{}" });
    const id = decodeURIComponent(m[2] ?? "");
    if (m[1] === "commits")
      return route.fulfill({ status: 200, body: repo.sha });
    if (m[1] === "git/trees") return json(repo.tree);
    const bytes = repo.blob?.(id) ?? null;
    return bytes === null
      ? route.fulfill({ status: 404, body: "{}" })
      : route.fulfill({
          status: 200,
          contentType: "application/octet-stream",
          body: bytes,
        });
  });
  return { seen, raw };
}

/** Fails the test on a request to either GitHub host. */
const forbidGithubHosts = (page: Page): string[] => {
  const hits: string[] = [];
  page.on("request", (request) => {
    if (GITHUB_HOSTS.test(request.url())) hits.push(request.url());
  });
  return hits;
};

test.describe("F-412", () => {
  test.beforeEach(({ browserName: _b }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "routed GitHub, Chromium");
  });

  test("F-412 step 2 IO-19 IO-15: with a runtime file naming a proxy, import requests go to the page origin's /github/api with no Authorization header, none go to api.github.com or raw.githubusercontent.com, and the account dialog says Using this Studio's GitHub token with no token field", async ({
    page,
  }) => {
    const watch = await watchForCspViolations(page);
    await serve(page, { github: { proxy: "/github/", token: true } });
    const github = forbidGithubHosts(page);
    const proxy = await proxyStub(page);
    await page.goto("./");
    await appStarted(page);
    await expect(accountButton(page)).toHaveAccessibleName(
      "Connected via Studio: GitHub account (using this Studio's token). Opens the GitHub account dialog.",
    );
    await expect(accountButton(page)).toHaveText("Connected via Studio");
    await accountButton(page).click();
    const dialog = accountDialog(page);
    await expect(dialog).toContainText("Using this Studio's GitHub token.");
    await expect(dialog.locator("input")).toHaveCount(0);
    await dialog.locator(".btn-primary", { hasText: "Close" }).click();
    await dialog.waitFor({ state: "hidden" });
    const importDialog = await importFromGithub(page, "ewels/private-demo", "");
    await importDialog.waitFor({ state: "hidden" });
    await expect(reportDialog(page)).toBeVisible({ timeout: 30_000 });
    expect(proxy.seen.length).toBeGreaterThan(3);
    expect(proxy.seen.map((s) => s.authorization)).toEqual(
      proxy.seen.map(() => null),
    );
    expect(
      proxy.seen.filter((s) => s.path.includes("/git/blobs/")),
    ).toHaveLength(3);
    expect(proxy.raw).toEqual([]);
    expect(github).toEqual([]);
    expect(await watch.violations()).toEqual([]);
    expect(watch.consoleErrors).toEqual([]);
  });

  test("F-412 step 2 IO-19: with token false the app behaves as on Pages (direct to GitHub, a pasted token works) and the dialog says how to add a GITHUB_TOKEN secret", async ({
    page,
  }) => {
    const watch = await watchForCspViolations(page);
    await serve(page, { github: { proxy: "/github/", token: false } });
    const proxy = await proxyStub(page);
    const log = await mockGithub(
      page,
      [privateRepo()],
      {},
      { tokens: tokens() },
    );
    await page.goto("./");
    await appStarted(page);
    await accountButton(page).click();
    const dialog = accountDialog(page);
    await expect(dialog.getByLabel("Personal access token")).toBeVisible();
    await expect(dialog).toContainText(
      "Add a GITHUB_TOKEN user secret to this Studio to use your GitHub account without pasting a token.",
    );
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await signInToGithub(page, FAKE_TOKEN);
    await expect(accountButton(page)).toHaveAccessibleName(
      `GitHub account (signed in as ${FAKE_LOGIN}). Opens the GitHub account dialog.`,
    );
    expect(log.authorized.length).toBeGreaterThan(0);
    expect(proxy.seen).toEqual([]);
    expect(await watch.violations()).toEqual([]);
    expect(watch.consoleErrors).toEqual([]);
  });

  test("F-412 step 2 IO-19: with the default runtime file {} the app calls api.github.com, the dialog takes a token and shows no Studio hint, as on Pages", async ({
    page,
  }) => {
    const watch = await watchForCspViolations(page);
    const proxy = await proxyStub(page);
    const log = await mockGithub(
      page,
      [privateRepo()],
      {},
      { tokens: tokens() },
    );
    await page.goto("./");
    await appStarted(page);
    const served = await page.request.get("nf-builder-runtime.json");
    expect(served.status()).toBe(200);
    expect(await served.json()).toEqual({});
    await accountButton(page).click();
    const dialog = accountDialog(page);
    await expect(dialog.getByLabel("Personal access token")).toBeVisible();
    await expect(dialog).not.toContainText("GITHUB_TOKEN");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await signInToGithub(page, FAKE_TOKEN);
    expect(log.api).toContain("/user");
    expect(proxy.seen).toEqual([]);
    expect(await watch.violations()).toEqual([]);
    expect(watch.consoleErrors).toEqual([]);
  });
});
