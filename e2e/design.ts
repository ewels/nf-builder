// Helpers for the shell and canvas design tests (F-708, ADR 0098, ADR 0101). Colours come from tokens (e2e/tokens.ts).
import { join } from "node:path";
import {
  type Browser,
  expect,
  type Locator,
  type Page,
  type TestInfo,
} from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { expectBaseline } from "./canvas.ts";
import { showFiles, treeRow } from "./files.ts";
import { openStoredFixture } from "./history.ts";
import { tokenColour } from "./tokens.ts";

export const SCHEMES = ["light", "dark"] as const;
export type Scheme = (typeof SCHEMES)[number];

/** Whether nothing covers the element or cuts it off: its middle and both ends are the topmost thing there. */
export const uncovered = (locator: Locator): Promise<boolean> =>
  locator.evaluate((el) => {
    (el as HTMLElement).style.pointerEvents = "auto";
    const r = el.getBoundingClientRect();
    return [r.left + 2, r.left + r.width / 2, r.right - 2].every((x) =>
      el.contains(document.elementFromPoint(x, r.top + r.height / 2)),
    );
  });

/** A computed style property of the element (or its pseudo-element). */
export const style = (
  locator: Locator,
  property: string,
  pseudo?: string,
): Promise<string> =>
  locator.evaluate(
    (el, [p, ps]) =>
      getComputedStyle(el, ps ?? null).getPropertyValue(p as string),
    [property, pseudo] as const,
  );

/** The box-shadow a token resolves to, as the browser computes it. */
export function tokenShadow(page: Page, name: string): Promise<string> {
  return page.evaluate((token) => {
    const probe = document.createElement("span");
    probe.style.boxShadow = `var(${token})`;
    document.body.append(probe);
    const shadow = getComputedStyle(probe).boxShadow;
    probe.remove();
    return shadow;
  }, name);
}

/** The height of an element in CSS px. */
export async function heightOf(locator: Locator): Promise<number> {
  const box = await locator.boundingBox();
  if (box === null) throw new Error("element has no box");
  return Math.round(box.height);
}

/** Asserts a computed colour property follows a token. */
export async function expectColour(
  locator: Locator,
  property: string,
  expected: string,
): Promise<void> {
  await expect(locator).toHaveCSS(property, expected);
}

/** Controls and labels whose text is clipped (F-709): their accessible names, empty when nothing overflows. */
export function overflowingText(scope: Locator): Promise<string[]> {
  return scope.evaluate((root) => {
    const sel =
      'button, [role="combobox"], [role="tab"], [role="radio"], .badge, .chip, label';
    return [...root.querySelectorAll<HTMLElement>(sel)]
      .filter((el) => el.scrollWidth > el.clientWidth + 1)
      .map((el) => el.getAttribute("aria-label") ?? el.textContent ?? "");
  });
}

/** The shared dialog look (F-709): 10 px radius, the top elevation, a raised footer with the primary action last. */
export async function expectDialogLook(
  dialog: Locator,
  page: Page,
): Promise<void> {
  await expect(dialog).toHaveCSS("border-radius", "10px");
  await expect(dialog).toHaveCSS(
    "box-shadow",
    await tokenShadow(page, "--shadow-4"),
  );
  const footer = dialog.locator(".dialog-buttons");
  await expect(footer).toHaveCSS(
    "background-color",
    await tokenColour(page, "--surface-2"),
  );
  await expect(footer.getByRole("button").last()).toHaveClass(
    /\bbtn-(primary|danger)\b/,
  );
}

/** A page in its own browser context, so no project from an earlier step is open. */
export async function freshPage(
  browser: Browser,
  testInfo: TestInfo,
  scheme: Scheme,
  viewport?: { width: number; height: number },
): Promise<Page> {
  const context = await browser.newContext({
    baseURL: testInfo.project.use.baseURL,
    colorScheme: scheme,
    ...(viewport ? { viewport } : {}),
  });
  return context.newPage();
}

export const SCHEMA_START = join(REPO_ROOT, "tools/oracle/cases/f602-start");

/** Opens the params schema of f602-start in its form and waits past the lazy chunk's Suspense fallback. */
export async function openSchemaForm(
  page: Page,
  name: string,
): Promise<Locator> {
  await openStoredFixture(page, name, SCHEMA_START);
  await showFiles(page);
  await treeRow(page, "nextflow_schema.json").click();
  const schema = page.locator('[data-schema-state="ready"]');
  await expect(schema).toBeVisible();
  await expect(schema.getByText("Loading the form…")).toHaveCount(0);
  // a collapsed form is group heads, rows and Add buttons: no input, so wait for the first row
  await expect(schema.locator("[data-param]").first()).toBeVisible();
  return schema;
}

/**
 * Collects every baseline mismatch of a test, so one CI run yields every -actual.png (ADR 0021): `baseline` records a
 * failure instead of throwing, and `assertNone` fails the test once with all of them.
 */
export function baselineCollector(): {
  baseline: (...args: Parameters<typeof expectBaseline>) => Promise<void>;
  assertNone(): void;
} {
  const failures: string[] = [];
  return {
    async baseline(...args) {
      try {
        await expectBaseline(...args);
      } catch (error) {
        failures.push(String(error));
      }
    },
    assertNone() {
      expect(failures, failures.join("\n")).toEqual([]);
    },
  };
}

/** Grants persistence, so the storage notice (which headless Chromium otherwise always raises) isn't in a screenshot. */
export async function grantPersistence(page: Page): Promise<void> {
  await page.addInitScript(() => {
    for (const key of ["persisted", "persist"])
      Object.defineProperty(navigator.storage, key, {
        value: () => Promise.resolve(true),
        configurable: true,
      });
  });
}
