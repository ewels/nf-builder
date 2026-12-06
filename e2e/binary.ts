// Helpers for the binary-file end-to-end tests (F-407, ADR 0089).
import type { Page, TestInfo } from "@playwright/test";
import { PREVIEW_URL } from "./urls.ts";
import { writeZip } from "./zips.ts";

/** A 1 by 1 PNG, with bytes (a NUL, 0xff) that are not valid UTF-8 text. */
export const PNG_BYTES = new Uint8Array(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
    "base64",
  ),
);

/** Writes `project/main.nf` and `project/assets/logo.png` to a zip in the test's output folder; returns its path. */
export function zipWithPng(testInfo: TestInfo, name = "with-png.zip"): string {
  const out = testInfo.outputPath(name);
  writeZip(
    {
      "project/main.nf": "workflow {\n}\n",
      "project/assets/logo.png": PNG_BYTES,
    },
    out,
  );
  return out;
}

export interface SeedProject {
  readonly id: string;
  readonly name: string;
  readonly files: Record<string, string>;
  /** Epoch milliseconds the project was last opened; default 1000 plus its index. */
  readonly openedAt?: number;
}

/**
 * Writes a schema v1 `nf-builder` database with the raw IndexedDB API, before the app has opened one. The page is a
 * document of the same origin that doesn't start the app, so the database doesn't exist yet.
 */
export async function seedV1Database(
  page: Page,
  projects: readonly SeedProject[],
): Promise<void> {
  await page.goto(`${PREVIEW_URL}version.json`);
  await page.evaluate(
    (seed) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("nf-builder", 1);
        open.onupgradeneeded = () => {
          open.result.createObjectStore("projects", { keyPath: "id" });
          open.result.createObjectStore("files", {
            keyPath: ["projectId", "path"],
          });
        };
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction(["projects", "files"], "readwrite");
          seed.forEach((p, i) => {
            tx.objectStore("projects").put({
              id: p.id,
              name: p.name,
              languageVersion: "26.10",
              createdAt: 1000 + i,
              updatedAt: 1000 + i,
              openedAt: p.openedAt ?? 1000 + i,
            });
            for (const [path, text] of Object.entries(p.files))
              tx.objectStore("files").put({ projectId: p.id, path, text });
          });
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    projects,
  );
}

/** Opens the database at `version` and reports the error name, or "opened" with its version. */
export const tryOpenAt = (page: Page, version: number): Promise<string> =>
  page.evaluate(
    (v) =>
      new Promise<string>((resolve) => {
        const open = indexedDB.open("nf-builder", v);
        open.onerror = () => resolve(open.error?.name ?? "error");
        open.onsuccess = () => {
          const found = open.result.version;
          open.result.close();
          resolve(`opened ${found}`);
        };
      }),
    version,
  );
