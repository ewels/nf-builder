// F-714 end-to-end checks of the welcome page and the empty, loading and error states (ADR 0108). Chromium only.
import { expect, type Locator, type Page, test } from "@playwright/test";
import { contrastViolations, expectNoAxeViolations } from "./a11y.ts";
import { seedV1Database } from "./binary.ts";
import { VISUAL_TAG } from "./browsers.ts";
import {
  canvasReady,
  expectBaseline,
  layoutSettled,
  node,
  openProject,
} from "./canvas.ts";
import { freshPage, SCHEMES, type Scheme, style } from "./design.ts";
import { reviewGithub } from "./github-import.ts";
import { mockGithub, reportRepo } from "./github-mock.ts";
import { paletteItem } from "./palette-add.ts";
import {
  appStarted,
  confirmDelete,
  createProjectInUi,
  deleteDialog,
  expectNoProject,
  openProjectFromSwitcher,
  readFile,
  reopenAfterReload,
  saveState,
  stubStorage,
  switcher,
} from "./projects.ts";
import { templateFilesOnDisk } from "./templates.ts";
import { tokenColour } from "./tokens.ts";

test.describe.configure({ mode: "parallel" });

test("F-714 step 4 UX-30: a project with only README.md shows the Nothing selected empty state and its hint in Details", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.goto("./");
  await appStarted(page);
  await openProject(page, [{ path: "README.md", text: "# Docs\n" }]);
  const details = page.getByRole("complementary", { name: "Details" });
  const empty = details.locator(".state-empty");
  await expect(empty).toBeVisible();
  await expect(empty.locator(".state-title")).toHaveText("Nothing selected");
  await expect(empty.locator(".state-text")).toHaveText(
    "Select a node or an edge to see its details. Press Tab to move through nodes.",
  );
  await expect(empty.locator(".state-tile svg")).toHaveAttribute("width", "20");
});

/**
 * Holds the reply to the palette request on the next loads, so the palette keeps its "Loading components…" state after a
 * project opens (the start itself, which opens nothing, no longer shows it, ADR 0112). The engine worker speaks Comlink:
 * a call is `{id, path: ["palette"]}` and its reply carries the same id. Returns a function that releases the reply.
 */
async function holdPalette(page: Page): Promise<() => Promise<void>> {
  await page.addInitScript(() => {
    const ids = new Set<string>();
    const pending: (() => void)[] = [];
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (
      this: Worker,
      message: unknown,
      ...rest: never[]
    ) {
      const call = message as { id?: string; path?: string[] } | null;
      if (call?.path?.[0] === "palette" && call.id !== undefined)
        ids.add(call.id);
      return (post as (...a: unknown[]) => void).call(this, message, ...rest);
    } as typeof Worker.prototype.postMessage;
    const add = Worker.prototype.addEventListener;
    Worker.prototype.addEventListener = function (
      this: Worker,
      type: string,
      listener: EventListenerOrEventListenerObject,
      ...rest: never[]
    ) {
      if (type !== "message" || typeof listener !== "function")
        return (add as (...a: unknown[]) => void).call(
          this,
          type,
          listener,
          ...rest,
        );
      const wrapped = (event: MessageEvent) => {
        const id = (event.data as { id?: string } | null)?.id;
        if (id !== undefined && ids.has(id))
          pending.push(() => listener.call(this, event));
        else listener.call(this, event);
      };
      return (add as (...a: unknown[]) => void).call(
        this,
        type,
        wrapped,
        ...rest,
      );
    } as typeof Worker.prototype.addEventListener;
    (window as unknown as { __releasePalette: () => void }).__releasePalette =
      () => {
        for (const run of pending.splice(0)) run();
      };
  });
  return () =>
    page.evaluate(() =>
      (
        window as unknown as { __releasePalette: () => void }
      ).__releasePalette(),
    );
}

for (const scheme of SCHEMES) {
  test(`F-714 step 4 booting in ${scheme}: the welcome chrome shows with the centre saying Starting…, and no builder shell`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    // the palette is built in the engine worker, so holding the worker script holds the palette and the start
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/engine.worker*", async (route) => {
      await held;
      await route.continue();
    });
    await page.goto("./");
    // before start settles the page is the welcome chrome with a Starting… centre, not the builder shell (ADR 0112)
    const starting = page.locator("main.welcome .state-loading");
    await expect(starting).toBeVisible();
    await expect(starting).toHaveAttribute("role", "status");
    await expect(starting).toContainText("Starting…");
    await expect(starting.locator(".spinner")).toHaveCSS(
      "animation-name",
      "none",
    );
    expect(await style(starting, "flex-direction")).toBe("column");
    await expect(page.locator(".palette")).toHaveCount(0);
    release();
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await createProjectInUi(page, "booted");
    await expect(page.locator(".palette .state-loading")).toHaveCount(0);
    // with the palette request held after a project opens, the palette says Loading components…
    const releasePalette = await holdPalette(page);
    await page.reload();
    await reopenAfterReload(page, "booted");
    const palette = page.locator(".palette .state-loading");
    await expect(palette).toBeVisible();
    await expect(palette).toHaveAttribute("role", "status");
    await expect(palette).toContainText("Loading components…");
    await expect(palette.locator(".spinner")).toHaveCSS(
      "animation-name",
      "none",
    );
    expect(await style(palette, "flex-direction")).toBe("column");
    await releasePalette();
    await expect(page.locator(".palette .state-loading")).toHaveCount(0);
  });
}

for (const scheme of SCHEMES) {
  test(`F-714 step 1 UX-01 UX-60 QA-10 in ${scheme}: with no project the page is the slim header, the welcome and the status bar`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await page.emulateMedia({ colorScheme: scheme });
    await stubStorage(page, {
      fraction: 0,
      persisted: true,
      usage: 2_100_000,
      quota: 10e9,
    });
    await page.goto("./");
    await appStarted(page);
    const colour = (name: string) => tokenColour(page, name);
    await expect(
      page.getByRole("complementary", { name: "Components and files" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("complementary", { name: "Details" }),
    ).toHaveCount(0);
    const banner = page.getByRole("banner");
    await expect(banner.getByRole("heading", { level: 1 })).toHaveText(
      "nf-builder",
    );
    await expect(banner).toContainText("No project open");
    // ADR 0123: New project… only; importing is the dialog's Import route and the welcome page's Import card
    await expect(
      banner.getByRole("button", { name: "New project…", exact: true }),
    ).toHaveClass(/btn-ghost/);
    await expect(
      banner.getByRole("button", { name: "Import", exact: true }),
    ).toHaveCount(0);
    await expect(banner.getByRole("button", { name: /Theme/ })).toBeVisible();
    await expect(banner.locator(".project-switcher-button")).toHaveCount(0);
    await expect(
      banner.getByRole("button", { name: "Export .zip" }),
    ).toHaveCount(0);
    await expect(banner.getByLabel("Nextflow version")).toHaveCount(0);

    await expect(page.locator("main.welcome")).toBeVisible();
    const heading = page.locator("main.welcome").getByRole("heading", {
      level: 2,
      name: "Welcome to nf-builder",
    });
    await expect(heading).toHaveCSS("font-size", "28px");
    await expect(
      page.locator("main.welcome").locator('svg[role="img"]'),
    ).toHaveAttribute("width", "44");
    for (const name of ["New project", "From template", "Import"]) {
      const card = page.locator("main.welcome .welcome-card").filter({
        has: page.getByRole("button", { name, exact: true }),
      });
      await expect(card).toHaveCSS(
        "border-top-color",
        await colour("--border"),
      );
      const icon = card.locator("svg");
      await expect(icon).toHaveAttribute("width", "20");
      expect(await style(card.locator(".welcome-card-icon"), "color")).toBe(
        await colour("--accent"),
      );
    }
    await expect(page.locator("main.welcome")).toContainText(
      "Your projects never leave this browser unless you export them. Clearing site data deletes them.",
    );
    const bar = page.getByRole("contentinfo");
    await expect(bar).toContainText("Nextflow 26.10");
    await expect(bar).toContainText("Storage: 2.1 MB of 10 GB used");
    await expect(bar).not.toContainText("No problems");
  });
}

test("F-714 step 3 UX-03 IO-03: the status bar reads Nextflow 26.10 and the storage used", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await stubStorage(page, {
    fraction: 0,
    persisted: true,
    usage: 2_100_000,
    quota: 10e9,
  });
  await page.goto("./");
  await appStarted(page);
  const items = page.getByRole("contentinfo").locator(".status-item");
  await expect(items).toHaveText([
    "Nextflow 26.10",
    "Storage: 2.1 MB of 10 GB used",
  ]);
});

test("F-714 UX-60 IO-01 ADR-0112: a reload shows the welcome with nothing open, the most recently opened project first; its Open brings the project back with its edits", async ({
  page,
}) => {
  await page.goto("./");
  await createProjectInUi(page, "Older");
  await canvasReady(page);
  await createProjectInUi(page, "Newer");
  await canvasReady(page);
  // open the older one: it is now the most recently opened, and it gets an edit
  await openProjectFromSwitcher(page, "Older");
  await expect(switcher(page)).toHaveText(/Older/);
  await canvasReady(page);
  await page.evaluate(async () => {
    const engine = (
      window as unknown as {
        nfBuilderEngine: {
          writeFiles(files: { path: string; text: string }[]): Promise<unknown>;
        };
      }
    ).nfBuilderEngine;
    await engine.writeFiles([{ path: "README.md", text: "kept\n" }]);
  });
  await expect(saveState(page)).toHaveText("Saved in this browser");
  await page.reload();
  await appStarted(page);
  const welcome = page.locator("main.welcome");
  await expect(welcome).toBeVisible();
  await expectNoProject(page);
  await expect(
    welcome.locator(".welcome-projects li .welcome-project-name"),
  ).toHaveText(["Older", "Newer"]);
  await welcome
    .locator(".welcome-projects li")
    .first()
    .getByRole("button", { name: "Open Older" })
    .click();
  await expect(switcher(page)).toHaveText(/Older/);
  await expect.poll(() => readFile(page, "README.md")).toBe("kept\n");
});

test("F-714 UX-60 ADR 0126: the welcome card's bin shows its tooltip at once, Cancel in the Delete dialog keeps the project and Delete project removes the row", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.goto("./");
  await createProjectInUi(page, "Keep me");
  await canvasReady(page);
  await createProjectInUi(page, "Bin me");
  await canvasReady(page);
  await switcher(page).click();
  await page
    .locator(".project-panel")
    .getByRole("button", { name: "Close project" })
    .click();
  const welcome = page.locator("main.welcome");
  await expect(welcome).toBeVisible();
  const rows = welcome.locator(".welcome-projects li");
  await expect(rows).toHaveCount(2);
  const bin = welcome.getByRole("button", { name: "Delete Bin me" });
  await bin.hover();
  await expect(page.getByRole("tooltip")).toHaveText("Delete project", {
    timeout: 300,
  });
  await bin.click();
  const dialog = deleteDialog(page);
  await expect(dialog).toContainText("Delete Bin me?");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(rows).toHaveCount(2);
  await expect(bin).toBeFocused();
  await bin.click();
  await confirmDelete(dialog);
  await expect(dialog).toBeHidden();
  await expect(page.locator("#welcome-title")).toBeFocused();
  await expect(rows).toHaveCount(1);
  await expect(rows.locator(".welcome-project-name")).toHaveText(["Keep me"]);
});

test("F-714 UX-60: a click anywhere on a welcome card row opens its project; the bin only asks to delete", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.goto("./");
  await createProjectInUi(page, "Older");
  await canvasReady(page);
  await createProjectInUi(page, "Newer");
  await canvasReady(page);
  const welcome = page.locator("main.welcome");
  const close = async () => {
    await switcher(page).click();
    await page
      .locator(".project-panel")
      .getByRole("button", { name: "Close project" })
      .click();
    await expect(welcome).toBeVisible();
    await expectNoProject(page);
  };
  await close();
  const rows = welcome.locator(".welcome-projects li");
  const older = rows.filter({ hasText: "Older" });
  const boxOf = async (locator: Locator) => {
    const box = await locator.boundingBox();
    if (box === null) throw new Error("no box");
    return box;
  };

  // real mouse clicks: the Open button's overlay covers the text, which fails locator.click's hit-target check
  const name = await boxOf(older.locator(".welcome-project-name"));
  await page.mouse.click(name.x + 10, name.y + name.height / 2);
  await expect(switcher(page)).toHaveText(/Older/);
  await canvasReady(page);
  await close();

  // the row's left padding, level with the "Opened…" line
  const row = await boxOf(older);
  const hint = await boxOf(older.locator(".hint"));
  await page.mouse.click(row.x + 4, hint.y + hint.height / 2);
  await expect(switcher(page)).toHaveText(/Older/);
  await canvasReady(page);
  await close();

  // the second row's bin tooltip reaches over the first row, and stays on top of it
  await expect(rows).toHaveCount(2);
  const bin = rows.nth(1).getByRole("button", { name: /^Delete / });
  await bin.hover();
  const tooltip = page.getByRole("tooltip");
  await expect(tooltip).toHaveText("Delete project");
  const tip = await boxOf(tooltip);
  const first = await boxOf(rows.first());
  expect(tip.y).toBeLessThan(first.y + first.height);
  expect(
    await tooltip.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return [box.left + 2, box.left + box.width / 2, box.right - 2].every(
        (x) => document.elementFromPoint(x, box.top + 2) === el,
      );
    }),
  ).toBe(true);

  await bin.click();
  const dialog = deleteDialog(page);
  await expect(dialog).toContainText("Delete Newer?");
  await expectNoProject(page);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(welcome).toBeVisible();
  await expectNoProject(page);
  await expect(rows).toHaveCount(2);
});

test("F-714 step 2 UX-60 IO-01 IO-04 UX-20: Close project and closing the only tab show the welcome with the project list, Back up all projects and Restore backup", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.goto("./");
  await createProjectInUi(page, "First");
  await canvasReady(page);
  await createProjectInUi(page, "Second");
  await canvasReady(page);
  await switcher(page).click();
  await page
    .locator(".project-panel")
    .getByRole("button", { name: "Close project" })
    .click();
  const welcome = page.locator("main.welcome");
  await expect(welcome).toBeVisible();
  await expectNoProject(page);
  const files = templateFilesOnDisk("blank").length;
  const rows = welcome.locator(".welcome-projects li");
  await expect(rows).toHaveCount(2);
  await expect(rows.locator(".welcome-project-name")).toHaveText([
    "Second",
    "First",
  ]);
  await expect(rows.locator(".hint")).toHaveText([
    `Opened just now · ${files} files`,
    `Opened just now · ${files} files`,
  ]);
  await expect(welcome.locator(".welcome-projects-head .hint")).toHaveText("2");
  await expect(
    welcome.getByRole("heading", { level: 2, name: "Welcome to nf-builder" }),
  ).toBeFocused();

  // Open goes back to the builder
  await welcome.getByRole("button", { name: "Open First" }).click();
  await expect(switcher(page)).toHaveText(/First/);
  await canvasReady(page);

  // closing the only tab closes the project and shows the welcome, focused on its heading
  const tabs = page
    .getByRole("tablist", { name: "Open workflows and files" })
    .getByRole("tab");
  await expect(tabs).toHaveCount(1);
  await tabs.first().locator(".workflow-tab-close").click();
  await expect(welcome).toBeVisible();
  await expectNoProject(page);
  await expect(
    welcome.getByRole("heading", { level: 2, name: "Welcome to nf-builder" }),
  ).toBeFocused();

  await welcome.getByRole("button", { name: "Back up all projects" }).click();
  const backup = page.getByRole("dialog", { name: "Export all projects" });
  await expect(backup).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(backup).toBeHidden();
  await welcome.getByRole("button", { name: "Restore backup" }).click();
  const restore = page.getByRole("dialog", { name: "New project" });
  await expect(
    restore.getByRole("radio", { name: "Restore backup" }),
  ).toBeChecked();
});

for (const scheme of SCHEMES) {
  test(`F-714 step 4 UX-21 UX-70 in ${scheme}: a blank workflow shows the empty state clear of the params node, Search components focuses the palette search, and adding a process clears it`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("./");
    await createProjectInUi(page, "empty-workflow");
    await canvasReady(page);
    await layoutSettled(page);
    const empty = page.locator(".canvas-empty");
    await expect(empty).toBeVisible();
    await expect(empty.locator(".state-title")).toHaveText(
      "This workflow is empty",
    );
    await expect(empty.locator(".state-text")).toHaveText(
      "Drag a process from the palette, or press / to search components and modules.",
    );
    const params = await node(page, "main.nf#/:params").boundingBox();
    const tile = await empty.locator(".state").boundingBox();
    if (params === null || tile === null) throw new Error("no boxes");
    const overlap =
      params.x < tile.x + tile.width &&
      tile.x < params.x + params.width &&
      params.y < tile.y + tile.height &&
      tile.y < params.y + params.height;
    expect(overlap).toBe(false);
    expect(await contrastViolations(page, ".canvas-empty")).toEqual([]);
    await empty.getByRole("button", { name: "Search components" }).click();
    await expect(
      page.getByRole("searchbox", { name: "Search components" }),
    ).toBeFocused();
    const item = paletteItem(page, "Process");
    await item.focus();
    await page.keyboard.press("Enter");
    await expect(node(page, "main.nf#/NEW_PROCESS@1")).toBeVisible();
    await expect(page.locator(".canvas-empty")).toHaveCount(0);
  });
}

test("F-714 step 4 UX-14: the registry line shows the fixture's counts, and a query with no match shows the search empty state with its title and hint", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.goto("./");
  await createProjectInUi(page, "registry-states");
  const registry = page.getByRole("region", { name: "Registry", exact: true });
  // the registry fixture snapshot: three modules and two plugins
  await expect(registry.locator(".registry-source")).toHaveText(
    /^Type to search 3 modules and 2 plugins\. Snapshot from \d{1,2} \w{3} \d{4}\.$/,
  );
  await page
    .getByRole("searchbox", { name: "Search components" })
    .fill("fastqx");
  const empty = registry.getByRole("status");
  await expect(empty).toBeVisible();
  await expect(empty.locator(".state-tile svg")).toHaveAttribute("width", "20");
  await expect(empty.locator(".state-title")).toHaveText(
    "No modules or plugins match “fastqx”",
  );
  await expect(empty.locator(".state-text")).toHaveText(
    "Check the spelling, or search by tool name.",
  );
});

test("F-714 step 4 UX-61 IO-14: a missing repository shows the danger note with Change repository and Open on GitHub; a missing ref keeps Change branch or tag", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  const repo = reportRepo();
  await mockGithub(page, [repo], {
    api: (path) =>
      path.includes("/missing-demo/")
        ? {
            status: 404,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ message: "Not Found" }),
          }
        : undefined,
  });
  await page.goto("./");
  const dialog = await reviewGithub(page, "ewels/missing-demo", "");
  const note = dialog.locator(".dialog-note");
  await expect(dialog.getByRole("alert")).toContainText("ewels/missing-demo");
  await expect(note).toHaveClass(/is-danger/);
  await expect(note.locator(".dialog-note-title")).toHaveText(
    "Repository not found",
  );
  await expect(note.locator("svg")).toBeVisible();
  await expect(
    dialog.getByRole("link", { name: "Open on GitHub" }),
  ).toHaveAttribute("href", "https://github.com/ewels/missing-demo");
  await dialog.getByRole("button", { name: "Change repository" }).click();
  const field = dialog.getByLabel("Repository", { exact: true });
  await expect(field).toBeFocused();
  expect(
    await field.evaluate(
      (el: HTMLInputElement) =>
        el.selectionStart === 0 && el.selectionEnd === el.value.length,
    ),
  ).toBe(true);
  await expect(
    dialog.getByRole("button", { name: "Change branch or tag" }),
  ).toHaveCount(0);

  // a repository that exists with a ref it lacks
  await field.fill(repo.repo);
  await dialog.getByLabel("Branch, tag or commit").fill("no-such-branch");
  await dialog.getByRole("button", { name: "Review" }).click();
  await expect(note.locator(".dialog-note-title")).toHaveText(
    "Branch, tag or commit not found",
  );
  await dialog.getByRole("button", { name: "Change branch or tag" }).click();
  await expect(dialog.getByLabel("Branch, tag or commit")).toBeFocused();
});

const FIXED_NOW = new Date("2026-11-22T05:00:00Z");
const DAY = 86_400_000;

/** Three stored projects, last opened 3 hours, 1 day and 4 days before FIXED_NOW. */
async function seedThree(page: Page): Promise<void> {
  const at = FIXED_NOW.getTime();
  const files = (n: number) =>
    Object.fromEntries(
      Array.from({ length: n }, (_, i) => [`f${i}.txt`, `${i}\n`]),
    );
  await seedV1Database(page, [
    {
      id: "p1",
      name: "rnaseq-lite",
      files: { "main.nf": "workflow {\n}\n", ...files(11) },
      openedAt: at - DAY,
    },
    {
      id: "p2",
      name: "hello-world",
      files: { "main.nf": "workflow {\n}\n", ...files(2) },
      openedAt: at - 4 * DAY,
    },
    {
      id: "p3",
      name: "samplesheet-qc",
      files: { "main.nf": "workflow {\n}\n", ...files(5) },
      openedAt: at - 3 * 3_600_000,
    },
  ]);
}

async function fixedStorage(page: Page): Promise<void> {
  await page.clock.setFixedTime(FIXED_NOW);
  await stubStorage(page, {
    fraction: 0,
    persisted: true,
    usage: 2_100_000,
    quota: 10e9,
  });
}

type Screen = (page: Page) => Promise<void>;

const welcomeEmpty: Screen = async (page) => {
  await page.goto("./");
  await appStarted(page);
  await expect(page.locator("main.welcome")).toBeVisible();
};

const welcomeProjects: Screen = async (page) => {
  await seedThree(page);
  await page.goto("./");
  await appStarted(page);
  // a fresh load shows the welcome with the stored projects (ADR 0112)
  await expect(page.locator(".welcome-projects li")).toHaveCount(3);
};

const blankCanvas: Screen = async (page) => {
  await page.goto("./");
  await createProjectInUi(page, "empty-states");
  await canvasReady(page);
  await expect(page.locator(".canvas-empty")).toBeVisible();
  // the header shows Saving… until the project is stored: wait so a full-page shot is the same every time
  await expect(saveState(page)).toHaveText("Saved in this browser");
};

const registryNoResults: Screen = async (page) => {
  await page.goto("./");
  await createProjectInUi(page, "no-results");
  await page
    .getByRole("searchbox", { name: "Search components" })
    .fill("fastqx");
  await expect(
    page
      .getByRole("region", { name: "Registry", exact: true })
      .getByRole("status"),
  ).toBeVisible();
};

const importError: Screen = async (page) => {
  await mockGithub(page, [reportRepo()], {
    api: (path) =>
      path.includes("/missing-demo/")
        ? {
            status: 404,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ message: "Not Found" }),
          }
        : undefined,
  });
  await page.goto("./");
  const dialog = await reviewGithub(page, "ewels/missing-demo", "");
  await expect(dialog.locator(".dialog-note")).toBeVisible();
};

const AXE_SCREENS: readonly [string, Screen][] = [
  ["the empty welcome", welcomeEmpty],
  ["the welcome with projects", welcomeProjects],
  ["the blank canvas with the empty state", blankCanvas],
  ["the registry no-results state", registryNoResults],
  ["the import error", importError],
];

for (const scheme of SCHEMES) {
  for (const [name, open] of AXE_SCREENS) {
    test(`F-714 step 5 QA-10 QA-14: no axe violations on ${name} in ${scheme}`, async ({
      page,
    }, testInfo) => {
      test.skip(testInfo.project.name !== "chromium", "one browser is enough");
      await page.emulateMedia({ colorScheme: scheme });
      await fixedStorage(page);
      await open(page);
      await expect(page.getByText("Loading the form…")).toHaveCount(0);
      await expectNoAxeViolations(page, `${name} in ${scheme}`);
    });
  }
}

test(
  "F-714 step 5 @visual: the welcome and the states in light and dark",
  { tag: VISUAL_TAG },
  async ({ browser }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    // Collect every mismatch so one CI run yields every -actual.png (ADR 0021).
    const failures: string[] = [];
    const baseline = async (
      ...args: Parameters<typeof expectBaseline>
    ): Promise<void> => {
      try {
        await expectBaseline(...args);
      } catch (error) {
        failures.push(String(error));
      }
    };
    const settle = async (page: Page): Promise<void> => {
      await page.evaluate(() => (document.activeElement as HTMLElement).blur());
      await expect(page.getByRole("tooltip")).toHaveCount(0);
      await expect(page.getByText("Loading the form…")).toHaveCount(0);
    };
    const fresh = async (scheme: Scheme): Promise<Page> => {
      const page = await freshPage(browser, testInfo, scheme);
      await fixedStorage(page);
      return page;
    };
    for (const scheme of SCHEMES) {
      let page = await fresh(scheme);
      await welcomeEmpty(page);
      await settle(page);
      await baseline(page, testInfo, `welcome-${scheme}.png`);

      page = await fresh(scheme);
      await welcomeProjects(page);
      await settle(page);
      await baseline(page, testInfo, `welcome-projects-${scheme}.png`);

      page = await fresh(scheme);
      await blankCanvas(page);
      await settle(page);
      await baseline(page, testInfo, `state-empty-workflow-${scheme}.png`);

      page = await fresh(scheme);
      await page.goto("./");
      await appStarted(page);
      await openProject(page, [{ path: "README.md", text: "# Docs\n" }]);
      const details = page.getByRole("complementary", { name: "Details" });
      await expect(details.locator(".state-empty")).toBeVisible();
      await settle(page);
      await baseline(page, testInfo, `state-nothing-selected-${scheme}.png`, {
        target: details,
      });

      page = await fresh(scheme);
      await page.goto("./");
      await createProjectInUi(page, "registry-prompt");
      const registry = page.locator(".palette-registry");
      await expect(registry.locator(".registry-source")).toBeVisible();
      await settle(page);
      await baseline(page, testInfo, `state-registry-prompt-${scheme}.png`, {
        target: registry,
      });

      page = await fresh(scheme);
      await registryNoResults(page);
      await settle(page);
      await baseline(page, testInfo, `state-no-results-${scheme}.png`, {
        target: page.locator(".palette-registry"),
      });

      page = await fresh(scheme);
      await page.goto("./");
      await createProjectInUi(page, "booting");
      await appStarted(page);
      const releasePalette = await holdPalette(page);
      await page.reload();
      await reopenAfterReload(page, "booting");
      await expect(page.locator(".palette .state-loading")).toBeVisible();
      await settle(page);
      await baseline(page, testInfo, `state-booting-${scheme}.png`, {
        target: page.locator(".palette"),
      });
      await releasePalette();

      page = await fresh(scheme);
      await importError(page);
      await settle(page);
      await baseline(page, testInfo, `state-import-error-${scheme}.png`, {
        target: page.getByRole("dialog", { name: "New project" }),
      });
    }
    expect(failures, failures.join("\n")).toEqual([]);
  },
);
