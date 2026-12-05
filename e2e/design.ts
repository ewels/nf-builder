// Helpers for the shell and canvas design tests (F-708, ADR 0098, ADR 0101). Colours come from tokens (e2e/tokens.ts).
import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page } from "@playwright/test";
import { tokenColour } from "./tokens.ts";

export const SCHEMES = ["light", "dark"] as const;
export type Scheme = (typeof SCHEMES)[number];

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

/** Colour-contrast violations under `include` (the whole page by default). */
export async function contrastViolations(
  page: Page,
  include?: string,
): Promise<{ id: string; nodes: string[] }[]> {
  const builder = new AxeBuilder({ page }).withRules(["color-contrast"]);
  if (include) builder.include(include);
  return (await builder.analyze()).violations.map((v) => ({
    id: v.id,
    nodes: v.nodes.map((n) => `${n.target.join(" ")} ${n.failureSummary}`),
  }));
}
