// A repository with a fake remote behind it, and the GitHub page's locators, for the F-408, F-409 and F-722 end-to-end tests.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Locator, type Page } from "@playwright/test";
import {
  createFakeRemote,
  type FakeFile,
  type FakeRemote,
} from "../packages/sources/test/fixtures/github/fake-remote.ts";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { canvasReady } from "./canvas.ts";
import { importFromGithub, reportDialog } from "./github-import.ts";
import { type MockRepo, repoFromFiles } from "./github-mock.ts";
import { openPage, railGithub } from "./rail.ts";

const read = (...parts: string[]): Buffer =>
  readFileSync(join(REPO_ROOT, ...parts));

export const PUSH_REPO = "o/n";

/**
 * `o/n` with a fake git remote: the s1 oracle case (a typed module and a legacy entry workflow, committed files, so no new Nextflow
 * is written), an executable shell script (generated, not Nextflow), a text file with a BOM and CRLF, a page of notes, a file
 * that isn't UTF-8 (kept as bytes), and files the import leaves out (`work/` and `data/`), with any `extra` files. The default
 * branch is `main`.
 */
export function pushRepo(
  extra: Record<string, FakeFile> = {},
): MockRepo & { readonly remote: FakeRemote } {
  const s1 = "tools/oracle/cases/s1-legacy-calls-typed-module";
  const files: Record<string, FakeFile> = {
    "main.nf": { bytes: read(s1, "main.nf") },
    "modules/local/typed_count/main.nf": {
      bytes: read(s1, "modules/local/typed_count/main.nf"),
    },
    "bin/hello.sh": {
      bytes: Buffer.from("#!/bin/sh\necho hello\n"),
      mode: "100755",
    },
    "crlf.txt": {
      bytes: Buffer.from([0xef, 0xbb, 0xbf, 0x61, 0x0d, 0x0a, 0x62]),
    },
    "docs/usage.md": { bytes: Buffer.from("# Usage\n\nRun it.\n") },
    "notes.txt": { bytes: Buffer.from([0x63, 0xe9, 0x0a]) },
    "work/stale.txt": { bytes: Buffer.from("stale\n") },
    "data/s1.txt": { bytes: read(s1, "data/s1.txt") },
    ...extra,
  };
  const remote = createFakeRemote({ repo: PUSH_REPO, files });
  const made = repoFromFiles(
    PUSH_REPO,
    remote.initialCommit,
    Object.entries(files).map(([path, f]) => ({
      path,
      bytes: Buffer.from(f.bytes ?? new Uint8Array()),
      mode: f.mode,
    })),
  );
  return {
    ...made,
    refs: { ...made.refs, main: made.sha },
    blob: (sha) => {
      const bytes = remote.blobBytes(sha);
      return bytes === null ? null : Buffer.from(bytes);
    },
    remote,
  };
}

/** Imports the repository through the dialog and closes the report: its project is open on Workflow. */
export async function importLinked(page: Page): Promise<void> {
  const dialog = await importFromGithub(page, PUSH_REPO, "");
  await dialog.waitFor({ state: "hidden" });
  const report = reportDialog(page);
  await expect(report).toBeVisible({ timeout: 30_000 });
  await report.getByRole("button", { name: "Done" }).click();
  await canvasReady(page);
}

/** The rail's GitHub item (F-410, F-719): it opens the GitHub page; its name is "GitHub, <state>". */
export const githubControl = (page: Page): Locator => railGithub(page);

export const githubPage = (page: Page): Locator =>
  page.getByRole("main", { name: "GitHub" });

export const pushButton = (page: Page): Locator =>
  githubPage(page).getByRole("button", {
    name: /^Commit and push \d+ files?$/,
  });

/** Waits until a linked project's GitHub page has read the changes and checked the branch. */
export async function githubPageReady(page: Page): Promise<void> {
  const main = githubPage(page);
  await expect(main.locator(".github-commit")).toBeVisible();
  await expect(main.getByText("Checking the changes…")).toHaveCount(0);
}

/** Opens a linked project's GitHub page from the rail and waits for the check to end. From the page itself, leaves it first. */
export async function openGithubPage(page: Page): Promise<Locator> {
  const main = githubPage(page);
  if ((await main.count()) > 0) await openPage(page, "Workflow");
  await githubControl(page).click();
  await githubPageReady(page);
  return main;
}

/** The "Commit directly to <branch>" radio. */
export const directOption = (page: Page, branch = "main"): Locator =>
  githubPage(page).getByRole("radio", {
    name: `Commit directly to ${branch}`,
    exact: true,
  });

/** The "Create a new branch" radio. */
export const newBranchOption = (page: Page): Locator =>
  githubPage(page).getByRole("radio", {
    name: "Create a new branch",
    exact: true,
  });

/**
 * Sets the commit message (and the extended description when given) and presses Commit and push. The page starts on the new-branch
 * option for a project nf-builder hasn't pushed; `direct` picks "Commit directly to main" first.
 */
export async function pushWith(
  page: Page,
  message: string,
  o: { direct?: boolean; description?: string } = {},
): Promise<void> {
  const main = githubPage(page);
  if (o.direct) await directOption(page).check();
  await main.getByLabel("Commit message").fill(message);
  if (o.description !== undefined)
    await main.getByLabel("Extended description").fill(o.description);
  await pushButton(page).click();
}

/** Closes the result of a push. */
export const closeResult = (page: Page): Promise<void> =>
  githubPage(page).getByRole("button", { name: "Close", exact: true }).click();
