// Helpers for the shell and canvas design tests (F-708, ADR 0098, ADR 0101). Colours come from tokens (e2e/tokens.ts).
import { expect, type Locator, type Page } from "@playwright/test";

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
