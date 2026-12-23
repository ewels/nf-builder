// A repository with a fake remote behind it, and the push dialog's locators, for the F-408 and F-409 end-to-end tests.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";
import {
  createFakeRemote,
  type FakeFile,
  type FakeRemote,
} from "../packages/sources/test/fixtures/github/fake-remote.ts";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { type MockRepo, repoFromFiles } from "./github-mock.ts";
import { rail } from "./rail.ts";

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

/** The rail's GitHub item of a GitHub-linked project (F-410, F-719): it opens Commit and push; its name is "GitHub, <state>". */
export const githubControl = (page: Page): Locator =>
  rail(page).locator('[data-action="push"]');

/** The Changes tab (F-411) and the panel it fills. */
export const changesTab = (page: Page): Locator =>
  page.getByRole("tab", { name: "Changes" });
export const changesPanel = (page: Page): Locator =>
  page.locator("#canvas-panel");

export const pushDialog = (page: Page): Locator =>
  page.getByRole("dialog", { name: "Commit and push" });

/** Opens the Commit and push dialog from the rail and waits for the changes to load. */
export async function openPushDialog(page: Page): Promise<Locator> {
  await githubControl(page).click();
  const dialog = pushDialog(page);
  await dialog.waitFor();
  await dialog
    .getByRole("button", { name: "Commit and push" })
    .or(dialog.getByRole("button", { name: "Sign in to GitHub…" }))
    .waitFor();
  return dialog;
}

/** The "Commit directly to the <branch> branch" radio. */
export const directOption = (page: Page, branch = "main"): Locator =>
  pushDialog(page).getByRole("radio", {
    name: `Commit directly to the ${branch} branch`,
  });

/** The "Create a new branch for this commit and start a pull request" radio. */
export const newBranchOption = (page: Page): Locator =>
  pushDialog(page).getByRole("radio", {
    name: "Create a new branch for this commit and start a pull request",
  });

/**
 * Sets the commit message (and the extended description when given) and presses Commit and push. The dialog starts on the new-branch
 * option for a project nf-builder hasn't pushed; `direct` picks "Commit directly to the main branch" first.
 */
export async function pushWith(
  page: Page,
  message: string,
  o: { direct?: boolean; description?: string } = {},
): Promise<void> {
  const dialog = pushDialog(page);
  if (o.direct) await directOption(page).check();
  await dialog.getByLabel("Commit message").fill(message);
  if (o.description !== undefined)
    await dialog.getByLabel("Extended description").fill(o.description);
  await dialog.getByRole("button", { name: "Commit and push" }).click();
}
