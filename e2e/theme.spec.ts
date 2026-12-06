import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { canvasReady, NODE, node, openFixture, selectNode } from "./canvas.ts";
import { editor, openCodeFixture, radio } from "./code-view.ts";
import { watchForCspViolations } from "./csp.ts";
import { appStarted } from "./projects.ts";
import {
  bodyBackground,
  chooseTheme,
  computed,
  dataTheme,
  expectThemeChoice,
  storedTheme,
} from "./theme.ts";
import { tokenColour } from "./tokens.ts";
import { E2E_BASE_PATH } from "./urls.ts";

test("F-706 step 1 UX-01: the theme follows the system, the control overrides it and is remembered, and System clears it", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("./");
  // the header's layout changes once the app has started, which would close an open menu
  await appStarted(page);
  await expectThemeChoice(page, "System");
  expect(await dataTheme(page)).toBeNull();
  expect(await storedTheme(page)).toBeNull();
  const dark = await tokenColour(page, "--bg");
  expect(await bodyBackground(page)).toBe(dark);

  // the system changes while the page is open
  await page.emulateMedia({ colorScheme: "light" });
  const light = await tokenColour(page, "--bg");
  expect(light).not.toBe(dark);
  await expect.poll(() => bodyBackground(page)).toBe(light);

  // Dark wins over a light system, and survives a reload
  await chooseTheme(page, "Dark");
  expect(await dataTheme(page)).toBe("dark");
  expect(await storedTheme(page)).toBe("dark");
  expect(await bodyBackground(page)).toBe(dark);
  await page.reload();
  await appStarted(page);
  await expectThemeChoice(page, "Dark");
  expect(await dataTheme(page)).toBe("dark");
  expect(await bodyBackground(page)).toBe(dark);

  // Light wins over a dark system
  await page.emulateMedia({ colorScheme: "dark" });
  await chooseTheme(page, "Light");
  expect(await dataTheme(page)).toBe("light");
  expect(await storedTheme(page)).toBe("light");
  expect(await bodyBackground(page)).toBe(light);

  // System forgets the choice again
  await chooseTheme(page, "System");
  expect(await dataTheme(page)).toBeNull();
  expect(await storedTheme(page)).toBeNull();
  expect(await bodyBackground(page)).toBe(dark);
});

test("F-706 step 2 QA-30 IO-41: Inter and JetBrains Mono load from the site's own origin, with no CSP violation and the policy meta still first", async ({
  page,
}) => {
  const watch = await watchForCspViolations(page);
  const fonts: string[] = [];
  page.on("request", (request) => {
    if (request.resourceType() === "font") fonts.push(request.url());
  });
  await page.goto("./");
  await openFixture(page);
  await canvasReady(page);
  const origin = new URL(page.url()).origin;
  await expect
    .poll(() =>
      page.evaluate(async () => {
        await document.fonts.ready;
        return [...document.fonts]
          .filter((face) => face.status === "loaded")
          .map((face) => face.family.replaceAll('"', ""))
          .sort();
      }),
    )
    .toEqual(["Inter", "JetBrains Mono"]);
  expect(fonts.length).toBeGreaterThanOrEqual(2);
  for (const url of fonts)
    expect(url).toMatch(
      new RegExp(`^${origin}${E2E_BASE_PATH}assets/[^/]+\\.woff2$`),
    );
  expect(await watch.violations()).toEqual([]);
  expect(
    await page.evaluate(() =>
      document.head.firstElementChild?.getAttribute("http-equiv"),
    ),
  ).toBe("Content-Security-Policy");
});

test("F-706 step 4 UX-27 QA-30: the code editor and the canvas follow the theme without a reload", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("./");
  await openCodeFixture(page);
  await canvasReady(page);
  await radio(page, "Split").click();
  await expect(editor(page)).toBeVisible();
  await page.evaluate(() => {
    (window as unknown as { __noReload: boolean }).__noReload = true;
  });
  const keyword = page
    .locator(".monaco-editor .view-line span[class^='mtk']")
    .filter({ hasText: /^process$/ })
    .first();
  const look = async () => ({
    background: await computed(
      page.locator(".monaco-editor .monaco-editor-background").first(),
      "background-color",
    ),
    keyword: await computed(keyword, "color"),
    canvas: await computed(
      page.locator(".react-flow__background").first(),
      "background-color",
    ),
  });
  const expected = async (scheme: "light" | "dark") => {
    await page.emulateMedia({ colorScheme: scheme });
    return {
      background: await tokenColour(page, "--code-bg"),
      keyword: await tokenColour(page, "--code-keyword"),
      canvas: await tokenColour(page, "--canvas-bg"),
    };
  };
  const isDarkEditor = async (dark: boolean) => {
    await expect(editor(page).first()).toHaveClass(
      dark ? /\bvs-dark\b/ : /\bvs\b/,
    );
    // React Flow's own colour mode follows too (forceColorMode)
    await expect(page.locator(".react-flow").first()).toHaveClass(
      dark ? /\bdark\b/ : /\blight\b/,
    );
  };

  // light: the default of a light system
  const light = await expected("light");
  await isDarkEditor(false);
  await expect.poll(look).toEqual(light);

  // Dark, chosen in the header, whatever the system says
  await chooseTheme(page, "Dark");
  const dark = await expected("dark");
  expect(dark.background).not.toBe(light.background);
  await isDarkEditor(true);
  await expect.poll(look).toEqual(dark);

  // System follows the emulated system again, both ways
  await chooseTheme(page, "System");
  await page.emulateMedia({ colorScheme: "light" });
  await isDarkEditor(false);
  await expect.poll(look).toEqual(light);
  await page.emulateMedia({ colorScheme: "dark" });
  await isDarkEditor(true);
  await expect.poll(look).toEqual(dark);

  expect(
    await page.evaluate(
      () => (window as unknown as { __noReload?: boolean }).__noReload,
    ),
  ).toBe(true);
});

for (const scheme of ["light", "dark"] as const) {
  test(`F-706 step 3 QA-13: no colour-contrast violation on the welcome screen or the builder with a node selected, ${scheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const contrast = async () =>
      (
        await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze()
      ).violations.map((v) => ({
        id: v.id,
        nodes: v.nodes.map((n) => `${n.target.join(" ")} ${n.failureSummary}`),
      }));
    await page.goto("./");
    await expect(page.locator(".welcome")).toBeVisible();
    expect(await contrast()).toEqual([]);
    await openFixture(page);
    await canvasReady(page);
    await selectNode(page, NODE.greeted);
    await expect(node(page, NODE.greeted)).toHaveClass(/\bselected\b/);
    expect(await contrast()).toEqual([]);
  });
}
