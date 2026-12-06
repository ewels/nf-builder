// F-714 end-to-end checks of the welcome page and the empty, loading and error states (ADR 0108). Chromium only.
import { expect, test } from "@playwright/test";
import { contrastViolations } from "./a11y.ts";
import { canvasReady, layoutSettled, node, openProject } from "./canvas.ts";
import { SCHEMES, style } from "./design.ts";
import { reviewGithub } from "./github-import.ts";
import { mockGithub, reportRepo } from "./github-mock.ts";
import { paletteItem } from "./palette-add.ts";
import {
  appStarted,
  createProjectInUi,
  expectNoProject,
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

for (const scheme of SCHEMES) {
  test(`F-714 step 4 booting in ${scheme}: the palette shows the spinner and Loading components…, and the centre says Starting…`, async ({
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
    const palette = page.locator(".palette .state-loading");
    await expect(palette).toBeVisible();
    await expect(palette).toHaveAttribute("role", "status");
    await expect(palette).toContainText("Loading components…");
    await expect(palette.locator(".spinner")).toHaveCSS(
      "animation-name",
      "none",
    );
    expect(await style(palette, "flex-direction")).toBe("column");
    await expect(page.locator(".canvas-area .state-loading")).toContainText(
      "Starting…",
    );
    release();
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await appStarted(page);
    await createProjectInUi(page, "booted");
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
    for (const name of ["New project…", "Import"]) {
      const button = banner.getByRole("button", { name, exact: true });
      await expect(button).toHaveClass(/btn-ghost/);
    }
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

test("F-714 step 2 UX-60 IO-01 IO-04 UX-20: Close project and closing the only tab show the welcome with the project list, Back up all projects and Restore backup", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await page.goto("./");
  await appStarted(page);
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
    await appStarted(page);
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
  await appStarted(page);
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
  await appStarted(page);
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
