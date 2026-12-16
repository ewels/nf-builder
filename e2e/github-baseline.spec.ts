import { expect, type Page, test } from "@playwright/test";
import { clearStorage, exportAll, restoreBackup } from "./backup.ts";
import { canvasReady } from "./canvas.ts";
import { appendToLine } from "./code-view.ts";
import { createInFiles, deleteRow, expandPath, showFiles } from "./files.ts";
import { importFromGithub, reportDialog } from "./github-import.ts";
import { mockGithub } from "./github-mock.ts";
import { PUSH_REPO, pushRepo } from "./github-push.ts";
import { appStarted, readStoredDatabase } from "./projects.ts";

interface Baseline {
  projectId: string;
  path: string;
  sha: string;
  mode: string;
}
interface ChangeLists {
  added: string[];
  modified: string[];
  deleted: string[];
  managed: { path: string; change: string }[];
}
type Changes =
  | { kind: "ok"; changes: ChangeLists; count: number }
  | { kind: "no-baseline" | "not-linked" };

async function stored(page: Page) {
  const db = await readStoredDatabase(page);
  return {
    projects: (db.stores.projects?.records ?? []) as { id: string }[],
    files: (db.stores.files?.records ?? []) as {
      projectId: string;
      path: string;
    }[],
    baselines: (db.stores.baselines?.records ?? []) as Baseline[],
  };
}

/** The workspace's changes of a stored project, through the engine hook. */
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

const lists = (c: Changes): Omit<ChangeLists, "managed"> => {
  if (c.kind !== "ok") throw new Error(`no changes: ${c.kind}`);
  const { added, modified, deleted } = c.changes;
  return { added, modified, deleted };
};

async function importPushRepo(page: Page) {
  const repo = pushRepo();
  await mockGithub(page, [repo]);
  await page.goto("./");
  await appStarted(page);
  const dialog = await importFromGithub(page, PUSH_REPO, "");
  await dialog.waitFor({ state: "hidden" });
  const report = reportDialog(page);
  await expect(report).toBeVisible({ timeout: 30_000 });
  await report.getByRole("button", { name: "Done" }).click();
  await canvasReady(page);
  return repo;
}

test.describe("F-408", () => {
  test.beforeEach(({ browserName: _b }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "mocked GitHub, Chromium");
  });

  test("F-408 step 1 IO-16 IO-13: importing pushRepo stores a baseline whose SHA and mode equal the tree listing's for every imported file, none for skipped files, and changes is empty", async ({
    page,
  }) => {
    const repo = await importPushRepo(page);
    const { projects, files, baselines } = await stored(page);
    const id = projects[0]?.id as string;
    const listing = (
      repo.tree as {
        tree: { path: string; type: string; sha: string; mode: string }[];
      }
    ).tree.filter((e) => e.type === "blob");
    const imported = files
      .filter((f) => f.projectId === id && !f.path.startsWith(".nf-builder/"))
      .map((f) => f.path)
      .sort();
    expect(imported).toEqual([
      "bin/hello.sh",
      "crlf.txt",
      "docs/usage.md",
      "main.nf",
      "modules/local/typed_count/main.nf",
      "notes.txt",
    ]);
    const mine = baselines.filter((b) => b.projectId === id);
    expect(mine.map((b) => b.path).sort()).toEqual(imported);
    for (const b of mine) {
      const entry = listing.find((e) => e.path === b.path);
      expect({ sha: b.sha, mode: b.mode }, b.path).toEqual({
        sha: entry?.sha,
        mode: entry?.mode,
      });
    }
    expect(mine.find((b) => b.path === "bin/hello.sh")?.mode).toBe("100755");
    expect(mine.some((b) => b.path.startsWith("work/"))).toBe(false);
    expect(mine.some((b) => b.path.startsWith("data/"))).toBe(false);
    // opening the project wrote the layout sidecar, which is managed and not counted
    const changes = await changesOf(page, id);
    expect(lists(changes)).toEqual({ added: [], modified: [], deleted: [] });
    expect(changes.kind === "ok" && changes.count).toBe(0);
  });

  test("F-408 step 2 IO-16: editing main.nf in the Code view, adding a file and deleting docs/usage.md from the Files view lists exactly those three; work/stale.txt is not listed", async ({
    page,
  }) => {
    await importPushRepo(page);
    const id = ((await stored(page)).projects[0] as { id: string }).id;
    await page.getByRole("radio", { name: "Code" }).click();
    await expect(page.locator(".monaco-editor")).toBeVisible();
    await appendToLine(page, 1, " (edited)");
    await showFiles(page);
    await createInFiles(page, "file", "added.md");
    await expandPath(page, "docs/usage.md");
    await deleteRow(page, "docs/usage.md", "key");
    await expect
      .poll(async () => lists(await changesOf(page, id)), { timeout: 15_000 })
      .toEqual({
        added: ["added.md"],
        modified: ["main.nf"],
        deleted: ["docs/usage.md"],
      });
    const all = JSON.stringify(lists(await changesOf(page, id)));
    expect(all).not.toContain("work/stale.txt");
    expect(all).not.toContain("data/s1.txt");
  });

  test("F-408 step 3 IO-04: export all, clear storage, restore: the restored project has the same baseline records (by path) and the same changes", async ({
    page,
  }) => {
    await importPushRepo(page);
    const before = await stored(page);
    const id = (before.projects[0] as { id: string }).id;
    await page.evaluate(async () =>
      (
        window as unknown as {
          nfBuilderEngine: {
            writeFiles(
              f: { path: string; text: string | null }[],
            ): Promise<unknown>;
          };
        }
      ).nfBuilderEngine.writeFiles([
        { path: "main.nf", text: "// changed\n" },
        { path: "added.md", text: "new\n" },
        { path: "docs/usage.md", text: null },
      ]),
    );
    await expect
      .poll(async () => lists(await changesOf(page, id)).deleted, {
        timeout: 15_000,
      })
      .toEqual(["docs/usage.md"]);
    const expected = lists(await changesOf(page, id));
    expect(expected.added).toEqual(["added.md"]);
    const backup = await exportAll(page);
    await clearStorage(page);
    await restoreBackup(page, backup.path, 1);
    const after = await stored(page);
    const restored = (after.projects[0] as { id: string }).id;
    const strip = (rows: Baseline[], pid: string) =>
      rows
        .filter((b) => b.projectId === pid)
        .map(({ path, sha, mode }) => ({ path, sha, mode }))
        .sort((a, b) => (a.path < b.path ? -1 : 1));
    expect(strip(after.baselines, restored)).toEqual(
      strip(before.baselines, id),
    );
    expect(strip(after.baselines, restored)).not.toEqual([]);
    // a deletion not yet pushed survives the restore (its baseline entry is kept)
    expect(strip(after.baselines, restored).map((b) => b.path)).toContain(
      "docs/usage.md",
    );
    expect(lists(await changesOf(page, restored))).toEqual(expected);
    expect(lists(await changesOf(page, restored)).deleted).toEqual([
      "docs/usage.md",
    ]);
  });
});
