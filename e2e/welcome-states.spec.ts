// F-714 end-to-end checks of the welcome page and the empty, loading and error states (ADR 0108). Chromium only.
import { expect, test } from "@playwright/test";
import { openProject } from "./canvas.ts";
import { SCHEMES, style } from "./design.ts";
import { appStarted, createProjectInUi } from "./projects.ts";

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
