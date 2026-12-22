// The shared GitHub account, for the F-402 end-to-end tests: its button and dialog, signing in, and a private
// repository for the mocked GitHub.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { type MockRepo, repoFromFiles } from "./github-mock.ts";
import { railGithub } from "./rail.ts";

/**
 * Fake tokens. They are neither real nor shaped like one (no `ghp_` or `github_pat_` prefix), so GitHub's secret scanning
 * has nothing to flag in the repository.
 */
export const FAKE_TOKEN = "f402-e2e-fake-token";
export const REVOKED_TOKEN = "f402-e2e-revoked-token";
export const FAKE_LOGIN = "octo-tester";

/** What the mock's `tokens` option says: one valid token. */
export const tokens = (): Record<string, string> => ({
  [FAKE_TOKEN]: FAKE_LOGIN,
});

/** The welcome header's GitHub control; with a project open it is the rail's item (`railGithub`). */
export const accountButton = (page: Page): Locator =>
  page
    .getByRole("banner")
    .getByRole("button", { name: /Opens the GitHub account dialog\.$/ });

export const accountDialog = (page: Page): Locator =>
  page.getByRole("dialog", { name: "GitHub account" });

/**
 * Opens the account dialog the way a person does: from the welcome header's account button, or, with a project open, from the
 * rail's GitHub item, which for a GitHub-linked project is Commit and push (F-410, F-719) and its GitHub account entry.
 */
export async function openAccountDialog(page: Page): Promise<void> {
  const welcome = accountButton(page);
  if ((await welcome.count()) > 0) {
    await welcome.click();
    return;
  }
  const item = railGithub(page);
  const push = (await item.getAttribute("data-action")) === "push";
  await item.click();
  if (push)
    await page
      .getByRole("dialog", { name: "Commit and push" })
      .getByRole("button", { name: "GitHub account…" })
      .click();
}

/** Opens the account dialog, signs in and closes the dialog; waits for the signed-in view first. */
export async function signInToGithub(
  page: Page,
  token: string,
  options: { remember?: boolean } = {},
): Promise<void> {
  await openAccountDialog(page);
  const dialog = accountDialog(page);
  await dialog.getByLabel("Personal access token").fill(token);
  if (options.remember === true)
    await dialog.getByLabel("Remember on this device").check();
  await dialog.getByRole("button", { name: "Sign in", exact: true }).click();
  await dialog.getByText("Signed in as").waitFor();
  await dialog.locator(".btn-primary", { hasText: "Close" }).click();
  await dialog.waitFor({ state: "hidden" });
}

const read = (...parts: string[]): Buffer =>
  readFileSync(join(REPO_ROOT, ...parts));

/** A private repository built from committed files (the s1 oracle case), as `reportRepo` is, so no new Nextflow is written. */
export function privateRepo(): MockRepo {
  const s1 = "tools/oracle/cases/s1-legacy-calls-typed-module";
  return {
    ...repoFromFiles("ewels/private-demo", "b".repeat(40), [
      { path: "main.nf", bytes: read(s1, "main.nf") },
      {
        path: "modules/local/typed_count/main.nf",
        bytes: read(s1, "modules/local/typed_count/main.nf"),
      },
      { path: "assets/logo.png", bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47]) },
    ]),
    private: true,
  };
}
