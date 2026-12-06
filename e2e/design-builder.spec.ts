// F-713 end-to-end checks of the builder shell, canvas and details pane redesign (ADR 0103). Values come from tokens.
import { expect, type Page, test } from "@playwright/test";
import {
  canvasReady,
  layoutSettled,
  NODE,
  node,
  openFixture,
  selectNode,
} from "./canvas.ts";
import { SCHEMES, type Scheme } from "./design.ts";
import { createProjectInUi } from "./projects.ts";
import { chooseTheme, dataTheme } from "./theme.ts";
import { tokenColour } from "./tokens.ts";

async function openThemed(page: Page, scheme: Scheme): Promise<void> {
  await page.emulateMedia({ colorScheme: scheme });
  await page.goto("./");
  await openFixture(page);
  await canvasReady(page);
  await layoutSettled(page);
}

for (const scheme of SCHEMES)
  test(`F-713 step 4 ADR-0103 UX-21: the minimap is 150 by 96 with kind fills and a selection fill, and the attribution sits clear of it in ${scheme}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await openThemed(page, scheme);
    const map = page.locator(".react-flow__minimap");
    const box = await map.boundingBox();
    expect(Math.round(box?.width ?? 0)).toBe(150);
    expect(Math.round(box?.height ?? 0)).toBe(96);
    const process = page
      .locator(".react-flow__minimap-node.kind-process")
      .first();
    await expect(process).toHaveCSS(
      "fill",
      await tokenColour(page, "--kind-process-bg"),
    );
    await selectNode(page, NODE.greeted);
    await expect(
      page.locator(".react-flow__minimap-node.is-selected"),
    ).toHaveCount(1);
    await expect(
      page.locator(".react-flow__minimap-node.is-selected"),
    ).toHaveCSS("fill", await tokenColour(page, "--selection"));
    await expect(map.locator(".react-flow__minimap-mask")).toHaveCSS(
      "stroke",
      await tokenColour(page, "--accent"),
    );
    const attribution = await page
      .locator(".react-flow__attribution")
      .boundingBox();
    expect(attribution).not.toBeNull();
    expect(attribution?.y ?? 0).toBeGreaterThanOrEqual(
      (box?.y ?? 0) + (box?.height ?? 0),
    );
    // the node is still there to select
    await expect(node(page, NODE.greeted)).toBeVisible();
  });

for (const scheme of SCHEMES)
  test(`F-713 step 4 UX-70 QA-12: the node menu has icons, separators between groups, keys and a danger Delete in ${scheme}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await openThemed(page, scheme);
    await selectNode(page, NODE.wc);
    await node(page, NODE.wc).focus();
    await page.keyboard.press("Shift+F10");
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    const items = menu.getByRole("menuitem");
    for (const item of await items.all())
      await expect(item.locator("svg")).toBeVisible();
    await expect(menu.getByRole("separator")).toHaveCount(2);
    const keys = await menu.locator("kbd").allTextContents();
    expect(keys).toContain("Enter");
    expect(keys.some((k) => /^(Ctrl|⌘) C$/.test(k))).toBe(true);
    expect(keys).toContain("L");
    const remove = items.filter({ hasText: "Delete" });
    await expect(remove).toHaveClass(/is-danger/);
    await expect(remove).toHaveCSS(
      "color",
      await tokenColour(page, "--danger-text"),
    );
    await page.keyboard.press("Escape");
  });

for (const scheme of SCHEMES)
  test(`F-713 step 2 UX-01 QA-10: the header follows the design, the theme menu sets the theme, and the storage banner sits outside the banner role in ${scheme}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await page.emulateMedia({ colorScheme: scheme });
    // headless Chromium may grant persistence: refuse it, as a browser with no storage grant does
    await page.addInitScript(() => {
      for (const key of ["persisted", "persist"])
        Object.defineProperty(navigator.storage, key, {
          value: () => Promise.resolve(false),
          configurable: true,
        });
    });
    await page.goto("./");
    await createProjectInUi(page, "Header");
    await canvasReady(page);
    const header = page.getByRole("banner");
    const order = await header.evaluate((el) =>
      [
        ...el.querySelectorAll(
          "button:not(.project-panel *), .header-divider, .save-state, h1",
        ),
      ]
        .map((e) =>
          e.classList.contains("header-divider")
            ? "|"
            : e.classList.contains("save-state")
              ? "saved"
              : (e.getAttribute("aria-label") ?? e.textContent?.trim()),
        )
        .filter((t) => t !== "" && t !== undefined),
    );
    const names = order.map((t) => t?.replace(/\s+/g, " "));
    const at = (n: string) => names.findIndex((t) => t?.startsWith(n));
    expect(at("nf-builder")).toBeLessThan(at("|"));
    expect(at("saved")).toBeLessThan(at("Undo"));
    expect(at("Undo")).toBeLessThan(at("Redo"));
    expect(at("Redo")).toBeLessThan(at("New project"));
    expect(at("New project")).toBeLessThan(at("Import"));
    expect(at("Import")).toBeLessThan(at("Export"));
    expect(at("Export")).toBeLessThan(names.lastIndexOf("|"));
    expect(names.indexOf("|")).not.toBe(names.lastIndexOf("|"));
    expect(at("Theme")).toBe(names.length - 1);
    await expect(
      header.getByRole("button", { name: "New project…" }),
    ).toHaveClass(/\bbtn-ghost\b/);
    await expect(header.getByRole("button", { name: "Import" })).toHaveClass(
      /\bbtn-ghost\b/,
    );
    const exportButton = header.getByRole("button", { name: "Export .zip" });
    await expect(exportButton).toHaveClass(/\bbtn-primary\b/);
    await expect(exportButton.locator("svg")).toBeVisible();

    await expect(header.locator(".save-state")).toHaveText(
      "Saved in this browser",
    );
    await chooseTheme(page, "Dark");
    expect(await dataTheme(page)).toBe("dark");

    // headless Chromium refuses persistence, so the banner is there; it is not part of the banner landmark
    const banner = page.locator(".storage-banner");
    await expect(banner).toBeVisible();
    await expect(banner).toContainText(
      "This browser may clear these projects when it needs space.",
    );
    expect(await header.locator(".storage-banner").count()).toBe(0);
    await banner.getByRole("button", { name: "Back up all projects" }).click();
    await expect(
      page.getByRole("dialog", { name: "Export all projects" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await banner.getByRole("button", { name: "Hide storage notice" }).click();
    await expect(banner).toHaveCount(0);
  });

for (const scheme of SCHEMES)
  test(`F-713 step 3 UX-10 UX-11 QA-12: the palette search has an icon and a / key, items carry a letter on the kind's tint, and the switch spans the column in ${scheme}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await openThemed(page, scheme);
    const palette = page.getByRole("tabpanel", { name: "Components" });
    const search = palette.getByRole("searchbox", {
      name: "Search components",
    });
    await expect(search).toHaveAttribute("placeholder", "Search components");
    await expect(palette.locator(".palette-search svg")).toBeVisible();
    await expect(palette.locator(".palette-search kbd")).toHaveText("/");
    await page.locator(".react-flow__pane").focus();
    await page.keyboard.press("/");
    await expect(search).toBeFocused();
    await search.fill("");

    // Processes, Workflows and Params & outputs start open
    for (const [name, open] of [
      ["Processes", true],
      ["Workflows", true],
      ["Params & outputs", true],
      ["Channel factories", false],
      ["Operators", false],
    ] as const)
      await expect(
        palette.getByRole("button", { name, exact: true }),
      ).toHaveAttribute("aria-expanded", String(open));

    // the letter of a process, on its tint
    const badge = palette
      .locator(".palette-item .kind-badge.k-process")
      .first();
    await expect(badge).toHaveText("P");
    await expect(badge).toHaveCSS(
      "background-color",
      await tokenColour(page, "--kind-process-bg"),
    );
    await expect(badge).toHaveCSS(
      "color",
      await tokenColour(page, "--kind-process-fg"),
    );
    await expect(
      palette.locator(".palette-item .kind-badge.k-workflow").first(),
    ).toHaveText("W");

    // the Components and Files switch takes the column's width, and the collapse button stays at the right end
    const column = await page.locator("#column-left").boundingBox();
    const tabs = await page.locator(".left-tabs").boundingBox();
    const toggle = await page.locator("#column-left-toggle").boundingBox();
    expect(Math.round(column?.width ?? 0)).toBe(264);
    expect((tabs?.width ?? 0) + (toggle?.width ?? 0)).toBeGreaterThan(
      (column?.width ?? 0) - 40,
    );
    expect((toggle?.x ?? 0) + (toggle?.width ?? 0)).toBeGreaterThan(
      (tabs?.x ?? 0) + (tabs?.width ?? 0),
    );
  });
