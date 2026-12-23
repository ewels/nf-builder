import {
  expect,
  type FrameLocator,
  type Locator,
  type Page,
} from "@playwright/test";
import type { EngineHook } from "./engine.ts";

/** The subset of the workspace API the tests call, on `window.nfBuilderEngine` (F-202). */
export type WorkspaceHook = Pick<EngineHook, "writeFiles" | "apply"> & {
  readFile(path: string): Promise<string | null>;
};

declare global {
  interface Window {
    __persistCalls?: number;
    __usageFraction?: number;
    __saveLog?: { text: string; at: number; undoX?: number }[];
  }
}

/** The current text of `path` in the open project, from the engine. */
export const readFile = (page: Page, path: string): Promise<string | null> =>
  page.evaluate(
    (p) =>
      (
        window as unknown as { nfBuilderEngine: WorkspaceHook }
      ).nfBuilderEngine.readFile(p),
    path,
  );

/** Writes files through the engine, as an edit outside the UI would; `null` text deletes. */
export const writeFiles = (
  page: Page,
  files: Parameters<WorkspaceHook["writeFiles"]>[0],
): Promise<unknown> =>
  page.evaluate(
    (f) =>
      (
        window as unknown as { nfBuilderEngine: WorkspaceHook }
      ).nfBuilderEngine.writeFiles(f),
    files,
  );

/** The header button that opens the project panel. */
export const switcher = (root: Page | FrameLocator): Locator =>
  root.getByRole("banner").locator(".project-switcher-button");

/**
 * Waits until the app has started: the welcome page (no project) or the builder header's enabled project button.
 * Works on both layouts (F-714).
 */
export async function appStarted(root: Page | FrameLocator): Promise<void> {
  await root
    .locator(
      ".welcome:not(.is-starting), .project-switcher-button:not(:disabled)",
    )
    .first()
    .waitFor();
}

/** The "New project…" button of the welcome header (F-714); the builder header has none, it is in the switcher (F-719). */
export const headerNewProject = (root: Page | FrameLocator): Locator =>
  root.getByRole("banner").getByRole("button", { name: "New project…" });

/**
 * Opens the New project dialog the way a person does on whichever header is showing: through the project panel when
 * there is a switcher (focus returns to it, QA-10), else the welcome header's button (F-714).
 */
export async function clickNewProject(
  root: Page | FrameLocator,
): Promise<void> {
  await appStarted(root);
  if ((await switcher(root).count()) === 0) {
    await headerNewProject(root).click();
    return;
  }
  await switcher(root).click();
  await root
    .locator(".project-panel")
    .getByRole("button", { name: "New project…" })
    .click();
}

/** Opens the switcher panel's Open project fly-out (UX-01, ADR 0126); the panel is open already or opened here. */
export async function openProjectsFlyout(
  root: Page | FrameLocator,
): Promise<Locator> {
  const panel = root.locator(".project-panel");
  if (!(await panel.isVisible())) await switcher(root).click();
  await panel.getByRole("button", { name: "Open project" }).click();
  return panel.locator(".project-submenu");
}

/** Switches to a stored project through the switcher panel's Open project fly-out. */
export async function openProjectFromSwitcher(
  root: Page | FrameLocator,
  name: string,
): Promise<void> {
  const flyout = await openProjectsFlyout(root);
  await flyout.getByRole("button", { name, exact: true }).click();
}

/** No project is open: the slim header says so and has no project switcher (F-714). */
export async function expectNoProject(
  root: Page | FrameLocator,
): Promise<void> {
  await expect(root.getByRole("banner")).toContainText("No project open");
  await expect(switcher(root)).toHaveCount(0);
}

/** The save-state text in the header. */
export const saveState = (page: Page): Locator =>
  page.getByRole("banner").locator(".save-state");

/** Creates and opens a project through New project… and the New project dialog, by Start blank (F-203). */
export async function createProjectInUi(
  page: Page | FrameLocator,
  name: string,
): Promise<void> {
  await clickNewProject(page);
  const dialog = page.getByRole("dialog", { name: "New project" });
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByRole("radio", { name: "Start blank" }).check();
  // exactly the blank template's files (F-606)
  await dialog
    .getByRole("checkbox", { name: "Publish docs to GitHub Pages" })
    .uncheck();
  await dialog.getByRole("checkbox", { name: "Generate metro map" }).uncheck();
  await dialog.getByRole("button", { name: "Create project" }).click();
  await dialog.waitFor({ state: "hidden" });
  await page
    .getByRole("banner")
    .getByRole("button", { name, exact: true })
    .waitFor();
}

/**
 * Writes `before` to README.md, then applies a replace command to `after`, as the Code view will. Returns the page's
 * `performance.now()` taken just before the command.
 */
export function editReadme(
  page: Page,
  before: string,
  after: string,
): Promise<number> {
  return page.evaluate(
    async ({ before, after }) => {
      const engine = (window as unknown as { nfBuilderEngine: WorkspaceHook })
        .nfBuilderEngine;
      const written = await engine.writeFiles([
        { path: "README.md", text: before },
      ]);
      const t0 = performance.now();
      const applied = await engine.apply(
        { kind: "replaceFileText", path: "README.md", text: after },
        written.revision ?? 0,
      );
      if (!applied.ok) throw new Error("the edit was refused");
      return t0;
    },
    { before, after },
  );
}

/** Logs every change of the save-state text with the page's `performance.now()` and Undo's x, in `window.__saveLog`. */
export async function recordSaveStates(page: Page): Promise<void> {
  await page.evaluate(() => {
    const target = document.querySelector(".save-state");
    if (!target) throw new Error("no save state in the header");
    window.__saveLog = [];
    const log = () => {
      const text = target.textContent ?? "";
      const last = window.__saveLog?.at(-1);
      if (last?.text !== text)
        window.__saveLog?.push({
          text,
          at: performance.now(),
          undoX: document
            .querySelector('[aria-label="Undo"]')
            ?.getBoundingClientRect().x,
        });
    };
    log();
    new MutationObserver(log).observe(target, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
}

/** Overrides the storage estimate and persistence calls before the page loads; `__persistCalls` counts `persist()`. */
export async function stubStorage(
  page: Page,
  options: {
    fraction: number;
    persisted: boolean;
    /** Fixed usage and quota in bytes, for text that shows them (F-714); `fraction` still moves the default. */
    usage?: number;
    quota?: number;
  },
): Promise<void> {
  await page.addInitScript((o) => {
    window.__persistCalls = 0;
    window.__usageFraction = o.fraction;
    const stub = {
      estimate: async () => ({
        usage: o.usage ?? (window.__usageFraction ?? 0) * 1_000_000_000,
        quota: o.quota ?? 1_000_000_000,
      }),
      persisted: async () => o.persisted,
      persist: async () => {
        window.__persistCalls = (window.__persistCalls ?? 0) + 1;
        return true;
      },
    };
    for (const [key, value] of Object.entries(stub))
      Object.defineProperty(navigator.storage, key, {
        value,
        configurable: true,
      });
  }, options);
}

interface StoredDatabase {
  version: number;
  stores: Record<string, { keyPath: unknown; records: unknown[] }>;
}

/** Reads every record of the `nf-builder` database with the raw IndexedDB API, then closes it. */
export function readStoredDatabase(page: Page): Promise<StoredDatabase> {
  return page.evaluate(
    () =>
      new Promise<StoredDatabase>((resolve, reject) => {
        const open = indexedDB.open("nf-builder");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const names = [...db.objectStoreNames];
          const tx = db.transaction(names, "readonly");
          const stores: StoredDatabase["stores"] = {};
          let pending = names.length;
          for (const name of names) {
            const store = tx.objectStore(name);
            const all = store.getAll();
            all.onsuccess = () => {
              stores[name] = { keyPath: store.keyPath, records: all.result };
              if (--pending === 0) {
                const version = db.version;
                db.close();
                resolve({ version, stores });
              }
            };
            all.onerror = () => reject(all.error);
          }
        };
      }),
  );
}

/** The Delete project dialog, whatever project it names (its title is "Delete <name>?", F-712). */
export const deleteDialog = (root: Page | FrameLocator): Locator =>
  root.getByRole("dialog", { name: /^Delete .+\?$/ });

/** Presses Delete project in the Delete dialog (F-712, UX-01, ADR 0126: no name to type). */
export async function confirmDelete(dialog: Locator): Promise<void> {
  await dialog.getByRole("button", { name: "Delete project" }).click();
}

/**
 * After a reload or a fresh load the app shows the welcome and opens nothing (ADR 0112, UX-60): waits for the welcome
 * and opens the project named `name`, or the first row (the most recently opened) without one.
 */
export async function reopenAfterReload(
  root: Page | FrameLocator,
  name?: string,
): Promise<void> {
  const welcome = root.locator("main.welcome");
  await expect(welcome).toBeVisible();
  const open =
    name === undefined
      ? welcome
          .locator(".welcome-projects li")
          .first()
          .getByRole("button", { name: /^Open / })
      : welcome.getByRole("button", { name: `Open ${name}`, exact: true });
  await open.click();
}
