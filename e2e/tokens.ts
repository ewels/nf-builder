// Reads a design token (F-706, ADR 0098) as the browser resolves it to a colour, e.g. "rgb(180, 35, 24)", so
// assertions follow the token instead of repeating its value.
import type { Page } from "@playwright/test";

export async function tokenColour(page: Page, name: string): Promise<string> {
  return page.evaluate((token) => {
    const probe = document.createElement("span");
    probe.style.color = `var(${token})`;
    document.body.append(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  }, name);
}
